package main

import (
	"context"
	"crypto/rand"
	"errors"
	"os"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestChargeTwiceAtOnce(t *testing.T) {
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		t.Skip("DATABASE_URL is not set")
	}
	ctx := context.Background()
	db, err := pgxpool.New(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(db.Close)
	s := &server{db: db}

	var userID, topupID string
	err = db.QueryRow(ctx,
		"INSERT INTO users (email, password_hash) VALUES ($1, 'x') RETURNING id",
		"test-"+rand.Text()+"@mail.com").Scan(&userID)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		db.Exec(ctx, "DELETE FROM ledger_entries WHERE user_id = $1", userID)
		db.Exec(ctx, "DELETE FROM deployments WHERE user_id = $1", userID)
		db.Exec(ctx, "DELETE FROM topups WHERE user_id = $1", userID)
		db.Exec(ctx, "DELETE FROM users WHERE id = $1", userID)
	})

	err = db.QueryRow(ctx,
		"INSERT INTO topups (user_id, amount, status) VALUES ($1, 15000, 'paid') RETURNING id",
		userID).Scan(&topupID)
	if err != nil {
		t.Fatal(err)
	}
	_, err = db.Exec(ctx,
		`INSERT INTO ledger_entries (user_id, amount, kind, topup_id)
		 VALUES ($1, 15000, 'topup', $2)`, userID, topupID)
	if err != nil {
		t.Fatal(err)
	}

	results := make(chan error, 2)
	for range 2 {
		go func() {
			_, err := s.chargeDeployment(ctx, userID, "uptime-kuma", 15000)
			results <- err
		}()
	}

	succeeded, refused := 0, 0
	for range 2 {
		err := <-results
		if err == nil {
			succeeded++
		} else if errors.Is(err, errInsufficientBalance) {
			refused++
		} else {
			t.Fatal(err)
		}
	}
	if succeeded != 1 || refused != 1 {
		t.Fatalf("succeeded %d, refused %d", succeeded, refused)
	}
}
