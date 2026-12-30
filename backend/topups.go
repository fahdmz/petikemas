package main

import (
	"encoding/json"
	"errors"
	"log"
	"net/http"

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

func (s *server) getTopup(w http.ResponseWriter, r *http.Request, userID string) {
	var amount int64
	var status string
	err := s.db.QueryRow(r.Context(),
		`SELECT amount, status FROM topups
		WHERE id::text = $1 AND user_id = $2`, r.PathValue("id"), userID).Scan(&amount, &status)
	if errors.Is(err, pgx.ErrNoRows) {
		http.Error(w, "topup not found", http.StatusNotFound)
		return
	}
	if err != nil {
		log.Println("find topup:", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]any{"amount": amount, "status": status})
}
