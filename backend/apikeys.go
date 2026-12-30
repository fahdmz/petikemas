package main

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

type apiKey struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	Hint      string    `json:"hint"`
	CreatedAt time.Time `json:"created_at"`
}

func hashAPIKey(key string) []byte {
	sum := sha256.Sum256([]byte(key))
	return sum[:]
}

func (s *server) createAPIKey(w http.ResponseWriter, r *http.Request, userID string) {
	var input struct {
		Name string `json:"name"`
	}
	err := json.NewDecoder(r.Body).Decode(&input)

	if err != nil {
		http.Error(w, "invalid JSON", http.StatusBadRequest)
		return
	}

	input.Name = strings.TrimSpace(input.Name)
	if len(input.Name) < 1 || len(input.Name) > 50 {
		http.Error(w, "name must be 1 to 50 bytes", http.StatusBadRequest)
		return
	}

	key := "ptk_" + rand.Text()

	var id string

	err = s.db.QueryRow(r.Context(),
		`INSERT INTO api_keys (user_id, name, hint, key_hash)
		VALUES ($1, $2, $3, $4) RETURNING id`, userID, input.Name, key[len(key)-4:], hashAPIKey(key)).Scan(&id)

	if err != nil {
		log.Println("insert api key:", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(map[string]string{"id": id, "key": key})

}

func (s *server) listAPIKeys(w http.ResponseWriter, r *http.Request, userID string) {
	rows, err := s.db.Query(r.Context(),
		`SELECT id, name, hint, created_at FROM api_keys
		WHERE user_id = $1 AND revoked_at is NULL 
		ORDER BY created_at DESC`, userID)

	if err != nil {
		log.Println("list api keys:", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	keys, err := pgx.CollectRows(rows, pgx.RowToStructByPos[apiKey])

	if err != nil {
		log.Println("read api keys:", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(keys)
}

func (s *server) revokeAPIKey(w http.ResponseWriter, r *http.Request, userID string) {
	result, err := s.db.Exec(r.Context(),
		`UPDATE api_keys SET revoked_at = now()
		WHERE id::text = $1 AND user_id = $2 AND revoked_at IS NULL`, r.PathValue("id"), userID)

	if err != nil {
		log.Println("revoke api key:", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}

	if result.RowsAffected() == 0 {
		http.Error(w, "api key not found", http.StatusNotFound)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

func (s *server) requireAPIKey(next func(w http.ResponseWriter, r *http.Request, userID string)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		key, found := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		if !found {
			http.Error(w, "missing api key", http.StatusUnauthorized)
			return
		}

		var userID string
		err := s.db.QueryRow(r.Context(),
			"SELECT user_id FROM api_keys WHERE key_hash = $1 AND revoked_at IS NULL",
			hashAPIKey(key)).Scan(&userID)
		if errors.Is(err, pgx.ErrNoRows) {
			http.Error(w, "invalid api key", http.StatusUnauthorized)
			return
		}
		if err != nil {
			log.Println("find api key:", err)
			http.Error(w, "internal error", http.StatusInternalServerError)
			return
		}

		next(w, r, userID)
	}
}
