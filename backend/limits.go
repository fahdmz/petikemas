package main

import (
	"log"
	"net/http"
	"strconv"
	"time"
)

const maxBodyBytes = 1 << 20

func limitBody(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		r.Body = http.MaxBytesReader(w, r.Body, maxBodyBytes)
		next.ServeHTTP(w, r)
	})
}

func (s *server) limitUser(name string, max int64, window time.Duration,
	next func(w http.ResponseWriter, r *http.Request, userID string)) func(w http.ResponseWriter, r *http.Request, userID string) {
	return func(w http.ResponseWriter, r *http.Request, userID string) {
		count, err := s.countAttempt(r.Context(), "limit:"+name+":"+userID, window)
		if err != nil {
			log.Println("count requests:", err)
			http.Error(w, "internal error", http.StatusInternalServerError)
			return
		}
		if count > max {
			w.Header().Set("Retry-After", strconv.Itoa(int(window.Seconds())))
			http.Error(w, "too many requests, try again later", http.StatusTooManyRequests)
			return
		}
		next(w, r, userID)
	}
}
