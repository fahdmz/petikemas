package main

import (
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"net/mail"
	"strings"

	"github.com/jackc/pgx/v5/pgconn"
	"golang.org/x/crypto/bcrypt"
)

type registerInput struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

func (s *server) register(w http.ResponseWriter, r *http.Request) {
	var input registerInput
	err := json.NewDecoder(r.Body).Decode(&input)
	if err != nil {
		http.Error(w, "invalid JSON", http.StatusBadRequest)
		return
	}
	input.Email = strings.TrimSpace(input.Email)
	addr, err := mail.ParseAddress(input.Email)
	if err != nil || addr.Address != input.Email {
		http.Error(w, "invalid email", http.StatusBadRequest)
		return
	}
	if len(input.Password) < 8 || len(input.Password) > 72 {
		http.Error(w, "password must be 8 or 72 bytes", http.StatusBadRequest)
		return
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(input.Password), bcrypt.DefaultCost)
	if err != nil {
		log.Println("hash password:", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	_, err = s.db.Exec(r.Context(),
		"INSERT INTO users (email, password_hash) VALUES ($1, $2)",
		input.Email, string(hash))
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			http.Error(w, "email already registered", http.StatusConflict)
			return
		}
		log.Println("insert user:", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusCreated)
	w.Write([]byte("registered\n"))
}
