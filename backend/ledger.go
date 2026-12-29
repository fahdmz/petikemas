package main

import (
	"encoding/json"
	"log"
	"net/http"
)

func (s *server) balance(w http.ResponseWriter, r *http.Request, userID string) {
	var balance int64
	err := s.db.QueryRow(r.Context(),
		"SELECT COALESCE(SUM(amount), 0)::bigint FROM ledger_entries WHERE user_id = $1", userID).Scan(&balance)

	if err != nil {
		log.Println("read balance:", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]int64{"balance": balance})
}
