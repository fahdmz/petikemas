package main

import (
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	minTopup = 10000
	maxTopup = 1000000
)

type topupInput struct {
	Amount int64 `json:"amount"`
}

func (s *server) createTopup(w http.ResponseWriter, r *http.Request, userID string) {
	var input topupInput
	err := json.NewDecoder(r.Body).Decode(&input)
	if err != nil {
		http.Error(w, "invalid input", http.StatusBadRequest)
		return
	}

	if input.Amount < minTopup || input.Amount > maxTopup {
		http.Error(w, "amount must be 10000 to 1000000", http.StatusBadRequest)
		return
	}

	var topupID string
	err = s.db.QueryRow(r.Context(),
		"INSERT INTO topups (user_id, amount) VALUES ($1, $2) RETURNING id", userID, input.Amount).Scan(&topupID)

	if err != nil {
		log.Println("insert topup:", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}

	link, err := s.createPayment(r.Context(), topupID, input.Amount)
	if err != nil {
		log.Println("create payment:", err)
		http.Error(w, "payment service unavailable", http.StatusBadGateway)
		return
	}

	_, err = s.db.Exec(r.Context(),
		"UPDATE topups SET payment_link_url = $1 WHERE id = $2", link, topupID)

	if err != nil {
		log.Println("save payment link:", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(map[string]string{"id": topupID, "payment_link_url": link})
}

type topup struct {
	ID             string    `json:"id"`
	Amount         int64     `json:"amount"`
	Status         string    `json:"status"`
	PaymentLinkURL string    `json:"payment_link_url"`
	CreatedAt      time.Time `json:"created_at"`
	ExpiresAt      time.Time `json:"expires_at"`
}

const selectTopups = `SELECT id, amount,
	CASE WHEN status = 'pending' AND created_at + interval '1 hour' <= now()
		THEN 'expired' ELSE status END,
	COALESCE(payment_link_url, ''), created_at, created_at + interval '1 hour'
	FROM topups `

func (s *server) listTopups(w http.ResponseWriter, r *http.Request, userID string) {
	rows, err := s.db.Query(r.Context(), selectTopups+
		`WHERE user_id = $1 AND payment_link_url IS NOT NULL
		ORDER BY created_at DESC LIMIT 20`, userID)
	if err != nil {
		log.Println("list topups:", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	topups, err := pgx.CollectRows(rows, pgx.RowToStructByPos[topup])
	if err != nil {
		log.Println("read topups:", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(topups)
}

func (s *server) getTopup(w http.ResponseWriter, r *http.Request, userID string) {
	rows, err := s.db.Query(r.Context(), selectTopups+
		"WHERE id::text = $1 AND user_id = $2", r.PathValue("id"), userID)
	if err != nil {
		log.Println("find topup:", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	found, err := pgx.CollectOneRow(rows, pgx.RowToStructByPos[topup])
	if errors.Is(err, pgx.ErrNoRows) {
		http.Error(w, "topup not found", http.StatusNotFound)
		return
	}
	if err != nil {
		log.Println("read topup:", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(found)
}
