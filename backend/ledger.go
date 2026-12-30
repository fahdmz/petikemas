package main

import (
	"encoding/json"
	"log"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"
)

type ledgerEntry struct {
	Kind      string    `json:"kind"`
	Amount    int64     `json:"amount"`
	CreatedAt time.Time `json:"created_at"`
	Detail    string    `json:"detail"`
	Tokens    int64     `json:"tokens"`
}

func (s *server) listLedger(w http.ResponseWriter, r *http.Request, userID string) {
	rows, err := s.db.Query(r.Context(),
		`SELECT CASE WHEN l.ai_usage_id IS NULL THEN l.kind ELSE 'ai' END,
		        SUM(l.amount)::bigint,
		        MIN(l.created_at),
		        COALESCE(MAX(d.app), MAX(u.model), ''),
		        COALESCE(MAX(u.input_tokens + u.output_tokens), 0)
		 FROM ledger_entries l
		 LEFT JOIN deployments d ON d.id = l.deployment_id
		 LEFT JOIN ai_usage u ON u.id = l.ai_usage_id
		 WHERE l.user_id = $1
		 GROUP BY COALESCE(l.ai_usage_id, l.id), 1
		 HAVING SUM(l.amount) <> 0
		 ORDER BY MIN(l.created_at) DESC
		 LIMIT 100`, userID)
	if err != nil {
		log.Println("list ledger:", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	entries, err := pgx.CollectRows(rows, pgx.RowToStructByPos[ledgerEntry])
	if err != nil {
		log.Println("read ledger:", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(entries)
}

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
