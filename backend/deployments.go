package main

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"time"
)

var errInsufficientBalance = errors.New("insufficient balance")

func (s *server) chargeDeployment(ctx context.Context, userID, app string, price int64) (string, error) {
	tx, err := s.db.Begin(ctx)
	if err != nil {
		return "", err
	}
	defer tx.Rollback(ctx)

	_, err = tx.Exec(ctx, "SELECT 1 FROM users WHERE id = $1 FOR UPDATE", userID)

	if err != nil {
		return "", err
	}

	var balance int64
	err = tx.QueryRow(ctx, "SELECT COALESCE(SUM(amount), 0)::bigint FROM ledger_entries WHERE user_id = $1", userID).Scan(&balance)

	if err != nil {
		return "", err
	}

	if balance < price {
		return "", errInsufficientBalance
	}

	var deploymentID string
	err = tx.QueryRow(ctx, "INSERT INTO deployments (user_id, app, price) VALUES ($1, $2, $3) RETURNING id", userID, app, price).Scan(&deploymentID)

	if err != nil {
		return "", err
	}

	_, err = tx.Exec(ctx,
		`INSERT INTO ledger_entries (user_id, amount, kind, deployment_id)
		VALUES ($1, $2, 'deploy', $3)`, userID, -price, deploymentID)

	if err != nil {
		return "", err
	}

	err = tx.Commit(ctx)

	if err != nil {
		return "", err
	}

	return deploymentID, nil
}

func (s *server) refundDeployment(ctx context.Context, deploymentID string) error {
	tx, err := s.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var userID string
	var price int64
	err = tx.QueryRow(ctx,
		`UPDATE deployments SET status = 'failed'
		WHERE id = $1 AND status = 'creating'
		RETURNING user_id, price`, deploymentID).Scan(&userID, &price)

	if err != nil {
		return err
	}

	_, err = tx.Exec(ctx,
		`INSERT INTO ledger_entries (user_id, amount, kind, deployment_id)
		VALUES ($1, $2, 'refund', $3)`, userID, price, deploymentID)
	if err != nil {
		return err
	}

	return tx.Commit(ctx)
}

func (s *server) startDeployment(ctx context.Context, deploymentID string, app appTemplate) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, 2*time.Minute)
	defer cancel()

	address, err := runContainer(ctx, "petikemas-"+deploymentID, app)
	if err != nil {
		return "", err
	}

	_, err = s.db.Exec(ctx,
		"UPDATE deployments SET status = 'running', address = $2 WHERE id = $1", deploymentID, address)

	if err != nil {
		return "", err
	}
	return address, nil
}

func (s *server) createDeployment(w http.ResponseWriter, r *http.Request, userID string) {
	var input struct {
		App string `json:"app"`
	}
	err := json.NewDecoder(r.Body).Decode(&input)
	if err != nil {
		http.Error(w, "invalid JSON", http.StatusBadRequest)
		return
	}

	app, ok := appTemplates[input.App]

	if !ok {
		http.Error(w, "unknown app", http.StatusBadRequest)
		return
	}

	ctx := context.WithoutCancel(r.Context())
	deploymentID, err := s.chargeDeployment(ctx, userID, input.App, app.Price)
	if errors.Is(err, errInsufficientBalance) {
		http.Error(w, "insufficient balance", http.StatusPaymentRequired)
		return
	}

	if err != nil {
		log.Println("charge deployment:", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}

	address, err := s.startDeployment(ctx, deploymentID, app)
	if err != nil {
		log.Println("start deployment:", err)

		err = removeContainer(ctx, "petikemas-"+deploymentID)
		if err != nil {
			log.Println("remove failed container:", err)
		}

		err = s.refundDeployment(ctx, deploymentID)

		if err != nil {
			log.Println("refund deployment:", deploymentID, err)
			http.Error(w, "internal error", http.StatusInternalServerError)
			return
		}
		http.Error(w, "deployment failed, balance refunded", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(map[string]string{"id": deploymentID, "address": address})
}
