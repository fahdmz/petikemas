package main

import (
	"context"

	"github.com/jackc/pgx/v5"
)

const maxOutputTokens = 1024

type aiModel struct {
	InputPrice  int64
	OutputPrice int64
}

var aiModels = map[string]aiModel{
	"openai/gpt-oss-20b": {InputPrice: 10, OutputPrice: 40},
}

func (m aiModel) cost(inputTokens, outputTokens int64) int64 {
	total := inputTokens*m.InputPrice + outputTokens*m.OutputPrice
	return (total + 999) / 1000
}

func lockedBalance(ctx context.Context, tx pgx.Tx, userID string) (int64, error) {
	_, err := tx.Exec(ctx, "SELECT 1 FROM users WHERE id = $1 FOR UPDATE", userID)
	if err != nil {
		return 0, err
	}

	var balance int64
	err = tx.QueryRow(ctx,
		"SELECT COALESCE(SUM(amount), 0)::bigint FROM ledger_entries WHERE user_id = $1",
		userID).Scan(&balance)
	return balance, err
}

func (s *server) reserveAI(ctx context.Context, userID, model string, amount int64) (string, error) {
	tx, err := s.db.Begin(ctx)
	if err != nil {
		return "", err
	}
	defer tx.Rollback(ctx)

	balance, err := lockedBalance(ctx, tx, userID)
	if err != nil {
		return "", err
	}
	if balance < amount {
		return "", errInsufficientBalance
	}

	var usageID string
	err = tx.QueryRow(ctx,
		"INSERT INTO ai_usage (user_id, model, reserved) VALUES ($1, $2, $3) RETURNING id",
		userID, model, amount).Scan(&usageID)
	if err != nil {
		return "", err
	}

	_, err = tx.Exec(ctx,
		`INSERT INTO ledger_entries (user_id, amount, kind, ai_usage_id)
		 VALUES ($1, $2, 'ai', $3)`, userID, -amount, usageID)
	if err != nil {
		return "", err
	}

	err = tx.Commit(ctx)
	if err != nil {
		return "", err
	}
	return usageID, nil
}

func (s *server) settleAI(ctx context.Context, usageID, status string, inputTokens, outputTokens, cost int64) error {
	tx, err := s.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var userID string
	var unused int64
	err = tx.QueryRow(ctx,
		`UPDATE ai_usage
		 SET status = $2, input_tokens = $3, output_tokens = $4, cost = LEAST(reserved, $5)
		 WHERE id = $1 AND status = 'pending'
		 RETURNING user_id, reserved - cost`,
		usageID, status, inputTokens, outputTokens, cost).Scan(&userID, &unused)
	if err != nil {
		return err
	}

	if unused > 0 {
		_, err = tx.Exec(ctx,
			`INSERT INTO ledger_entries (user_id, amount, kind, ai_usage_id)
			 VALUES ($1, $2, 'ai_refund', $3)`, userID, unused, usageID)
		if err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}
