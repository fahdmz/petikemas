package main

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"math/big"
	"net/http"
	"net/mail"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/redis/go-redis/v9"
	"golang.org/x/crypto/bcrypt"
)

const (
	codeDuration     = 10 * time.Minute
	codeWait         = time.Minute
	maxCodeAttempts  = 5
	maxCodesPerHour  = 5
	maxLoginAttempts = 5
	loginWindow      = 15 * time.Minute
)

type pendingSignup struct {
	Email        string `json:"email"`
	PasswordHash string `json:"password_hash"`
	Code         string `json:"code"`
}

func signupKey(id string) string {
	return "signup:" + id
}

func (s *server) countAttempt(ctx context.Context, key string, window time.Duration) (int64, error) {
	count, err := s.rdb.Incr(ctx, key).Result()
	if err != nil {
		return 0, err
	}
	return count, s.rdb.ExpireNX(ctx, key, window).Err()
}

func newCode() (string, error) {
	n, err := rand.Int(rand.Reader, big.NewInt(1_000_000))
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%06d", n), nil
}

func (s *server) register(w http.ResponseWriter, r *http.Request) {
	var input credentials
	err := json.NewDecoder(r.Body).Decode(&input)
	if err != nil {
		http.Error(w, "invalid JSON", http.StatusBadRequest)
		return
	}
	input.Email = strings.TrimSpace(input.Email)
	addr, err := mail.ParseAddress(input.Email)
	if err != nil || addr.Address != input.Email || strings.ContainsAny(input.Email, "\r\n<>") {
		http.Error(w, "invalid email", http.StatusBadRequest)
		return
	}
	if len(input.Password) < 8 || len(input.Password) > 72 {
		http.Error(w, "password must be 8 to 72 bytes", http.StatusBadRequest)
		return
	}

	var exists bool
	err = s.db.QueryRow(r.Context(),
		"SELECT EXISTS (SELECT 1 FROM users WHERE lower(email) = lower($1))", input.Email).Scan(&exists)
	if err != nil {
		log.Println("check email:", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	if exists {
		http.Error(w, "email already registered", http.StatusConflict)
		return
	}

	email := strings.ToLower(input.Email)
	waitKey := "signup-wait:" + email
	_, err = s.rdb.SetArgs(r.Context(), waitKey, 1, redis.SetArgs{Mode: "NX", TTL: codeWait}).Result()
	if errors.Is(err, redis.Nil) {
		http.Error(w, "wait before asking for another code", http.StatusTooManyRequests)
		return
	}
	if err != nil {
		log.Println("limit codes:", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	sent, err := s.countAttempt(r.Context(), "signup-count:"+email, time.Hour)
	if err != nil {
		log.Println("count codes:", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	if sent > maxCodesPerHour {
		http.Error(w, "too many codes, try again later", http.StatusTooManyRequests)
		return
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(input.Password), bcrypt.DefaultCost)
	if err != nil {
		log.Println("hash password:", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	code, err := newCode()
	if err != nil {
		log.Println("create code:", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	pending, err := json.Marshal(pendingSignup{Email: input.Email, PasswordHash: string(hash), Code: code})
	if err != nil {
		log.Println("encode signup:", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	id := rand.Text()
	err = s.rdb.Set(r.Context(), signupKey(id), pending, codeDuration).Err()
	if err != nil {
		log.Println("save signup:", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}

	err = s.sendCode(input.Email, code)
	if err != nil {
		log.Println("send code:", err)
		s.rdb.Del(context.WithoutCancel(r.Context()), signupKey(id), waitKey)
		http.Error(w, "email service unavailable", http.StatusBadGateway)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusAccepted)
	json.NewEncoder(w).Encode(map[string]string{"signup_id": id})
}

func (s *server) verifySignup(w http.ResponseWriter, r *http.Request) {
	var input struct {
		SignupID string `json:"signup_id"`
		Code     string `json:"code"`
	}
	err := json.NewDecoder(r.Body).Decode(&input)
	if err != nil {
		http.Error(w, "invalid JSON", http.StatusBadRequest)
		return
	}

	data, err := s.rdb.Get(r.Context(), signupKey(input.SignupID)).Bytes()
	if errors.Is(err, redis.Nil) {
		http.Error(w, "code expired", http.StatusGone)
		return
	}
	if err != nil {
		log.Println("read signup:", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	var pending pendingSignup
	err = json.Unmarshal(data, &pending)
	if err != nil {
		log.Println("decode signup:", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}

	attempts, err := s.countAttempt(r.Context(), "signup-attempts:"+input.SignupID, codeDuration)
	if err != nil {
		log.Println("count code attempts:", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	if attempts > maxCodeAttempts {
		s.rdb.Del(r.Context(), signupKey(input.SignupID))
		http.Error(w, "code expired", http.StatusGone)
		return
	}
	if subtle.ConstantTimeCompare([]byte(input.Code), []byte(pending.Code)) != 1 {
		http.Error(w, "wrong code", http.StatusBadRequest)
		return
	}

	var userID string
	err = s.db.QueryRow(r.Context(),
		"INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id",
		pending.Email, pending.PasswordHash).Scan(&userID)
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
	s.rdb.Del(r.Context(), signupKey(input.SignupID))

	err = s.startSession(w, r, userID)
	if err != nil {
		log.Println("save session:", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusCreated)
	w.Write([]byte("registered\n"))
}
