package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"time"
)

const groqChatURL = "https://api.groq.com/openai/v1/chat/completions"

var groqClient = &http.Client{Timeout: 60 * time.Second}

var aiModels = map[string]bool{
	"openai/gpt-oss-20b": true,
}

func (s *server) askModel(ctx context.Context, model string, messages json.RawMessage) ([]byte, error) {
	body, err := json.Marshal(map[string]any{
		"model":                 model,
		"messages":              messages,
		"max_completion_tokens": 1024,
	})
	if err != nil {
		return nil, err
	}

	req, err := http.NewRequestWithContext(ctx, "POST", groqChatURL, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+s.groqKey)

	resp, err := groqClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	reply, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("groq replied %d: %s", resp.StatusCode, reply)
	}
	return reply, nil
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
	if !aiModels[input.Model] {
		http.Error(w, "unknown model", http.StatusBadRequest)
		return
	}

	reply, err := s.askModel(r.Context(), input.Model, input.Messages)
	if err != nil {
		log.Println("ask model:", err)
		http.Error(w, "ai service unavailable", http.StatusBadGateway)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.Write(reply)
}
