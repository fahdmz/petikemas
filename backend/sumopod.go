package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

const sumopodPaymentsURL = "https://api-pay-sandbox.sumopod.com/api/v1/payments"

var sumopodClient = &http.Client{Timeout: 10 * time.Second}

func (s *server) createPayment(ctx context.Context, topupID string, amount int64) (string, error) {
	input := map[string]any{
		"order_id":                 topupID,
		"amount":                   amount,
		"currency":                 "IDR",
		"payment_method_type_code": "QRIS",
		"expires_in_hours":         1,
	}
	if strings.HasPrefix(s.appURL, "https://") {
		input["success_return_url"] = s.appURL + "/saldo?topup=" + topupID
	}

	body, err := json.Marshal(input)
	if err != nil {
		return "", err
	}

	req, err := http.NewRequestWithContext(ctx, "POST", sumopodPaymentsURL, bytes.NewReader(body))
	if err != nil {
		return "", err
	}

	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Api-Key", s.sumopodKey)

	resp, err := sumopodClient.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusCreated {
		message, _ := io.ReadAll(resp.Body)
		return "", fmt.Errorf("sumopod replied %d: %s", resp.StatusCode, message)
	}

	var payment struct {
		LinkURL string `json:"payment_link_url"`
	}

	err = json.NewDecoder(resp.Body).Decode(&payment)
	if err != nil {
		return "", err
	}
	if payment.LinkURL == "" {
		return "", fmt.Errorf("sumopod reply has no payment_link_url")
	}

	return payment.LinkURL, nil
}
