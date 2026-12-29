package main

import (
	"context"
	"errors"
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
