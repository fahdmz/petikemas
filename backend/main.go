package main

import (
	"context"
	"encoding/base64"
	"log"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"
)

type server struct {
	db            *pgxpool.Pool
	rdb           *redis.Client
	sumopodKey    string
	webhookSecret []byte
	groqKey       string
	appURL        string
	smtpUser      string
	smtpPassword  string
}

func main() {
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		log.Fatal("DATABASE_URL is not set")
	}
	db, err := pgxpool.New(context.Background(), url)
	if err != nil {
		log.Fatal(err)
	}
	err = db.Ping(context.Background())
	if err != nil {
		log.Fatal(err)
	}

	log.Println("Connected to Postgres")
	redisAddr := os.Getenv("REDIS_ADDR")
	if redisAddr == "" {
		log.Fatal("REDIS_ADDR is not set")
	}

	rdb := redis.NewClient(&redis.Options{Addr: redisAddr})
	err = rdb.Ping(context.Background()).Err()
	if err != nil {
		log.Fatal(err)
	}

	log.Println("connected to Redis")

	sumopodKey := os.Getenv("SUMOPOD_API_KEY")
	if sumopodKey == "" {
		log.Fatal("SUMOPOD_API_KEY is not set")
	}

	webhookSecret, err := base64.StdEncoding.DecodeString(
		strings.TrimPrefix(os.Getenv("SUMOPOD_WEBHOOK_SECRET"), "whsec_"))
	if err != nil || len(webhookSecret) == 0 {
		log.Fatal("SUMOPOD_WEBHOOK_SECRET is missing or invalid")
	}

	groqKey := os.Getenv("GROQ_API_KEY")
	if groqKey == "" {
		log.Fatal("GROQ_API_KEY is not set")
	}

	appURL := os.Getenv("APP_URL")
	if appURL == "" {
		log.Fatal("APP_URL is not set")
	}

	smtpUser := os.Getenv("SMTP_USER")
	smtpPassword := strings.ReplaceAll(os.Getenv("SMTP_PASSWORD"), " ", "")
	if smtpUser == "" {
		log.Println("SMTP_USER is not set, sign-up codes will be printed here")
	}

	mux := http.NewServeMux()
	s := &server{db: db, rdb: rdb, sumopodKey: sumopodKey, webhookSecret: webhookSecret, groqKey: groqKey, appURL: appURL,
		smtpUser: smtpUser, smtpPassword: smtpPassword}
	s.recoverDeployments(context.Background())
	s.recoverAI(context.Background())
	go s.runExpiry(context.Background())
	mux.HandleFunc("GET /healthz", s.healthz)
	mux.HandleFunc("POST /register", s.register)
	mux.HandleFunc("POST /register/verify", s.verifySignup)
	mux.HandleFunc("POST /login", s.login)
	mux.HandleFunc("GET /me", s.requireUser(s.me))
	mux.HandleFunc("POST /logout", s.logout)
	mux.HandleFunc("POST /topups", s.requireUser(s.limitUser("topup", 20, time.Hour, s.createTopup)))
	mux.HandleFunc("POST /webhooks/sumopod", s.sumopodWebhook)
	mux.HandleFunc("GET /balance", s.requireUser(s.balance))
	mux.HandleFunc("POST /deployments", s.requireUser(s.limitUser("deploy", 20, time.Hour, s.createDeployment)))
	mux.HandleFunc("GET /deployments", s.requireUser(s.listDeployments))
	mux.HandleFunc("DELETE /deployments/{id}", s.requireUser(s.deleteDeployments))
	mux.HandleFunc("POST /api-keys", s.requireUser(s.limitUser("api-key", 20, time.Hour, s.createAPIKey)))
	mux.HandleFunc("GET /api-keys", s.requireUser(s.listAPIKeys))
	mux.HandleFunc("DELETE /api-keys/{id}", s.requireUser(s.revokeAPIKey))
	mux.HandleFunc("POST /v1/chat/completions", s.requireAPIKey(s.limitUser("ai", 10, time.Minute, s.chat)))
	mux.HandleFunc("GET /catalog", s.catalog)
	mux.HandleFunc("GET /ledger", s.requireUser(s.listLedger))
	mux.HandleFunc("GET /topups", s.requireUser(s.listTopups))
	mux.HandleFunc("GET /topups/{id}", s.requireUser(s.getTopup))

	log.Println("listening on 127.0.0.1:8080")
	httpServer := &http.Server{
		Addr:              "127.0.0.1:8080",
		Handler:           limitBody(mux),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      5 * time.Minute,
		IdleTimeout:       2 * time.Minute,
	}
	log.Fatal(httpServer.ListenAndServe())
}

func (s *server) healthz(w http.ResponseWriter, r *http.Request) {
	err := s.db.Ping(r.Context())
	if err != nil {
		log.Println("healthz:", err)
		http.Error(w, "database unavailable", http.StatusServiceUnavailable)
		return
	}
	w.Write([]byte("ok\n"))
}
