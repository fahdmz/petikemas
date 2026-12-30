package main

import (
	"crypto/rand"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"net/mail"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/redis/go-redis/v9"
	"golang.org/x/crypto/bcrypt"
)

const sessionDuration = 24 * time.Hour

func sessionKey(token string) string {
	return "session:" + token
}

type credenetials struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

func (s *server) login(w http.ResponseWriter, r *http.Request) {
	var input credenetials
	err := json.NewDecoder(r.Body).Decode(&input)
	if err != nil {
		http.Error(w, "invalid JSON", http.StatusBadRequest)
		return
	}

	var userID, hash string
	err = s.db.QueryRow(r.Context(),
		"SELECT id, password_hash FROM users WHERE lower(email) = lower($1)",
		strings.TrimSpace(input.Email)).Scan(&userID, &hash)
	if errors.Is(err, pgx.ErrNoRows) {
		http.Error(w, "wrong email or password", http.StatusUnauthorized)
		return
	}

	if err != nil {
		log.Println("find user:", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}

	err = bcrypt.CompareHashAndPassword([]byte(hash), []byte(input.Password))
	if err != nil {
		http.Error(w, "wrong email or password", http.StatusUnauthorized)
		return
	}

	token := rand.Text()
	err = s.rdb.Set(r.Context(), sessionKey(token), userID, sessionDuration).Err()
	if err != nil {
		log.Println("save session", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}

	http.SetCookie(w, &http.Cookie{
		Name:     "session",
		Value:    token,
		Path:     "/",
		MaxAge:   int(sessionDuration.Seconds()),
		HttpOnly: true,
		SameSite: http.SameSiteLaxMode,
	})

	w.Write([]byte("logged in\n"))
}

func (s *server) requireUser(next func(w http.ResponseWriter, r *http.Request, userID string)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		cookie, err := r.Cookie("session")
		if err != nil {
			http.Error(w, "not logged in", http.StatusUnauthorized)
			return
		}

		userID, err := s.rdb.Get(r.Context(), sessionKey(cookie.Value)).Result()
		if errors.Is(err, redis.Nil) {
			http.Error(w, "not logged in", http.StatusUnauthorized)
			return
		}
		if err != nil {
			log.Println("read session:", err)
			http.Error(w, "internal error", http.StatusInternalServerError)
			return
		}
		next(w, r, userID)
	}
}

func (s *server) me(w http.ResponseWriter, r *http.Request, userID string) {
	var email string
	err := s.db.QueryRow(r.Context(),
		"SELECT email FROM users WHERE id = $1", userID).Scan(&email)
	if err != nil {
		log.Println("find current user:", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"id": userID, "email": email})
}

func (s *server) register(w http.ResponseWriter, r *http.Request) {
	var input credenetials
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
		http.Error(w, "password must be 8 to 72 bytes", http.StatusBadRequest)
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

func (s *server) logout(w http.ResponseWriter, r *http.Request) {
	cookie, err := r.Cookie("session")
	if err == nil {
		err = s.rdb.Del(r.Context(), sessionKey(cookie.Value)).Err()
		if err != nil {
			log.Println("delete session:", err)
			http.Error(w, "internal error", http.StatusInternalServerError)
			return
		}
	}

	http.SetCookie(w, &http.Cookie{
		Name:     "session",
		Path:     "/",
		MaxAge:   -1,
		HttpOnly: true,
		SameSite: http.SameSiteLaxMode,
	})

	w.Write([]byte("logged out\n"))
}
