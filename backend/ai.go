package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"time"
)

const groqChatURL = "https://api.groq.com/openai/v1/chat/completions"

var groqClient = &http.Client{Timeout: 60 * time.Second}

type tokenUsage struct {
	Input  int64 `json:"prompt_tokens"`
	Output int64 `json:"completion_tokens"`
}

func (s *server) askModel(ctx context.Context, model string, messages json.RawMessage) ([]byte, tokenUsage, error) {
	var result struct {
		Usage tokenUsage `json:"usage"`
	}

	body, err := json.Marshal(map[string]any{
		"model":                 model,
		"messages":              messages,
		"max_completion_tokens": maxOutputTokens,
	})
	if err != nil {
		return nil, result.Usage, err
	}

	req, err := http.NewRequestWithContext(ctx, "POST", groqChatURL, bytes.NewReader(body))
	if err != nil {
		return nil, result.Usage, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+s.groqKey)

	resp, err := groqClient.Do(req)
	if err != nil {
		return nil, result.Usage, err
	}
	defer resp.Body.Close()

	reply, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, result.Usage, err
	}
	if resp.StatusCode != http.StatusOK {
		return nil, result.Usage, fmt.Errorf("groq replied %d: %s", resp.StatusCode, reply)
	}

	err = json.Unmarshal(reply, &result)
	if err != nil {
		return nil, result.Usage, err
	}
	if result.Usage.Input == 0 {
		return nil, result.Usage, errors.New("groq reply has no token usage")
	}
	return reply, result.Usage, nil
}

func (s *server) chat(w http.ResponseWriter, r *http.Request, userID string) {
	var input struct {
		Model    string          `json:"model"`
		Messages json.RawMessage `json:"messages"`
	}
	err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10)).Decode(&input)
	if err != nil || len(input.Messages) == 0 {
		http.Error(w, "invalid input", http.StatusBadRequest)
		return
	}
	model, ok := aiModels[input.Model]
	if !ok {
		http.Error(w, "unknown model", http.StatusBadRequest)
		return
	}

	ctx := context.WithoutCancel(r.Context())
	maxInputTokens := int64(len(input.Messages)) + 200
	reserved := model.cost(maxInputTokens, maxOutputTokens)

	usageID, err := s.reserveAI(ctx, userID, input.Model, reserved)
	if errors.Is(err, errInsufficientBalance) {
		http.Error(w, "insufficient balance", http.StatusPaymentRequired)
		return
	}
	if err != nil {
		log.Println("reserve ai:", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}

	reply, usage, err := s.askModel(ctx, input.Model, input.Messages)
	if err != nil {
		log.Println("ask model:", err)
		err = s.settleAI(ctx, usageID, "failed", 0, 0, 0)
		if err != nil {
			log.Println("refund ai:", usageID, err)
		}
		http.Error(w, "ai service unavailable", http.StatusBadGateway)
		return
	}

	err = s.settleAI(ctx, usageID, "done", usage.Input, usage.Output,
		model.cost(usage.Input, usage.Output))
	if err != nil {
		log.Println("settle ai:", usageID, err)
	}

	w.Header().Set("Content-Type", "application/json")
	w.Write(reply)
}

func (s *server) recoverAI(ctx context.Context) {
	ids, err := s.deploymentsIDs(ctx, "SELECT id FROM ai_usage WHERE status = 'pending'")
	if err != nil {
		log.Println("find interrupted ai requests:", err)
		return
	}
	for _, id := range ids {
		err = s.settleAI(ctx, id, "failed", 0, 0, 0)
		if err != nil {
			log.Println("refund interrupted ai request:", id, err)
			continue
		}
		log.Println("refunded interrupted ai request:", id)
	}
}
