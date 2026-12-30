package main

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

type webhookEvent struct {
	EventType string `json:"event_type"`
	Data      struct {
		OrderID string `json:"order_id"`
		Amount  int64  `json:"amount"`
	} `json:"data"`
}

func (s *server) creditTopup(ctx context.Context, topupID string, paidAmount int64) error {
	tx, err := s.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var userID string
	var amount int64
	err = tx.QueryRow(ctx,
		`UPDATE topups SET status = 'paid', paid_at = now()
		WHERE id = $1 AND status <> 'paid'
		RETURNING user_id, amount`, topupID).Scan(&userID, &amount)

	if errors.Is(err, pgx.ErrNoRows) {
		log.Println("topup already paid or unknown:", topupID)
		return nil
	}
	if err != nil {
		return err
	}
	if paidAmount != amount {
		return fmt.Errorf("topup %s: paid %d, expected %d", topupID, paidAmount, amount)
	}
	_, err = tx.Exec(ctx,
		`INSERT INTO ledger_entries (user_id, amount, kind, topup_id)
		VALUES ($1, $2, 'topup', $3)`, userID, amount, topupID)
	if err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (s *server) sumopodWebhook(w http.ResponseWriter, r *http.Request) {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 1<<20))
	if err != nil {
		http.Error(w, "cannot read body", http.StatusBadRequest)
		return
	}
	if !validSignature(s.webhookSecret, r.Header, body) {
		log.Println("webhook: invalid signature")
		http.Error(w, "invalid signature", http.StatusUnauthorized)
		return
	}
	var event webhookEvent
	err = json.Unmarshal(body, &event)
	if err != nil {
		http.Error(w, "invalid JSON", http.StatusBadRequest)
		return
	}
	log.Println("webhook:", event.EventType, event.Data.OrderID)

	switch event.EventType {
	case "payment.completed":
		err = s.creditTopup(r.Context(), event.Data.OrderID, event.Data.Amount)
	case "payment.failed":
		err = s.closeTopup(r.Context(), event.Data.OrderID, "failed")
	case "payment.expired":
		err = s.closeTopup(r.Context(), event.Data.OrderID, "expired")
	}

	if err != nil {
		log.Println("handle webhook:", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	w.Write([]byte("ok\n"))
}

func validSignature(secret []byte, header http.Header, body []byte) bool {
	id := header.Get("svix-id")
	timestamp := header.Get("svix-timestamp")

	seconds, err := strconv.ParseInt(timestamp, 10, 64)
	if err != nil {
		return false
	}

	age := time.Since(time.Unix(seconds, 0))
	if age > 5*time.Minute || age < -5*time.Minute {
		return false
	}

	mac := hmac.New(sha256.New, secret)
	mac.Write([]byte(id + "." + timestamp + "."))
	mac.Write(body)
	expected := mac.Sum(nil)

	for _, entry := range strings.Fields(header.Get("svix-signature")) {
		encoded, found := strings.CutPrefix(entry, "v1,")
		if !found {
			continue
		}

		given, err := base64.StdEncoding.DecodeString(encoded)
		if err == nil && hmac.Equal(given, expected) {
			return true
		}
	}
	return false
}

func (s *server) closeTopup(ctx context.Context, topupID, status string) error {
	_, err := s.db.Exec(ctx,
		"UPDATE topups SET status = $2 WHERE id = $1 AND status = 'pending'", topupID, status)
	return err
}
