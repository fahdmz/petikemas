package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"io"
	"log"
	"net/http"
	"strconv"
	"strings"
	"time"
)

func (s *server) sumopodWebhook(w http.ResponseWriter, r *http.Request) {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 1<<20))
	if err != nil {
		http.Error(w, "cannot read body", http.StatusBadRequest)
		return
	}
	if !validSignature(s.webhookSecret, r.Header, body) {
		http.Error(w, "invalid signature", http.StatusUnauthorized)
		return
	}
	log.Println("webhook:", string(body))
	w.Write([]byte("ok\n"))
}

func validSignature(secret []byte, header http.Header, body []byte) bool {
	id := header.Get("svix-id")
	timestamp := header.Get("svix-timestamp")

	seconds, err := strconv.ParseInt(timestamp, 10, 64)
	if err != nil {
		return false
	}

	age := time.Since(time.Unix(seconds, 0))
	if age > 5*time.Minute || age < -5*time.Minute {
		return false
	}

	mac := hmac.New(sha256.New, secret)
	mac.Write([]byte(id + "." + timestamp + ","))
	mac.Write(body)
	expected := mac.Sum(nil)

	for _, entry := range strings.Fields(header.Get("svix-signature")) {
		encoded, found := strings.CutPrefix(entry, "v1,")
		if !found {
			continue
		}

		given, err := base64.StdEncoding.DecodeString(encoded)
		if err == nil && hmac.Equal(given, expected) {
			return true
		}
	}
	return false
}
