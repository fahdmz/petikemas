package main

import (
	"context"
	"log"
	"net/http"
	"os"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"
)

type server struct {
	db  *pgxpool.Pool
	rdb *redis.Client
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

	mux := http.NewServeMux()
	s := &server{db: db, rdb: rdb}
	mux.HandleFunc("GET /healthz", s.healthz)
	mux.HandleFunc("POST /register", s.register)
	mux.HandleFunc("POST /login", s.login)
	mux.HandleFunc("GET /me", s.requireUser(s.me))
	mux.HandleFunc("POST /logout", s.logout)

	log.Println("listening on 127.0.0.1:8080")
	err = http.ListenAndServe("127.0.0.1:8080", mux)
	log.Fatal(err)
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
