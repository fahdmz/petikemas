package main

import (
	"context"
	"log"
	"time"

	"github.com/jackc/pgx/v5"
)

func (s *server) deploymentsIDs(ctx context.Context, query string) ([]string, error) {
	rows, err := s.db.Query(ctx, query)

	if err != nil {
		return nil, err
	}

	return pgx.CollectRows(rows, pgx.RowTo[string])
}

func (s *server) recoverDeployments(ctx context.Context) {
	ids, err := s.deploymentsIDs(ctx,
		"SELECT id FROM deployments WHERE status = 'creating'")

	if err != nil {
		log.Println("find interrupted deployments:", err)
		return
	}

	for _, id := range ids {
		err = removeContainer(ctx, "petikemas-"+id)
		if err != nil {
			log.Println("remove interrupted container:", err)
			continue
		}
		err = s.refundDeployment(ctx, id)
		if err != nil {
			log.Println("refund interrupted deployment:", id, err)
			continue
		}
		log.Println("refunded interrupted deployment:", id)
	}
}

func (s *server) expireDeployments(ctx context.Context) {
	ids, err := s.deploymentsIDs(ctx,
		"SELECT id FROM deployments WHERE status = 'running' AND expires_at <= now()")
	if err != nil {
		log.Println("find expired deployments:", err)
		return
	}

	for _, id := range ids {
		err = removeContainer(ctx, "petikemas-"+id)
		if err != nil {
			log.Println("remove expired container:", err)
			continue
		}

		_, err = s.db.Exec(ctx,
			"UPDATE deployments SET status = 'deleted' WHERE id = $1", id)
		if err != nil {
			log.Println("mark deployment expired:", id, err)
			continue
		}
		log.Println("expired deployment:", id)
	}
}

func (s *server) runExpiry(ctx context.Context) {
	for {
		s.expireDeployments(ctx)
		time.Sleep(time.Minute)
	}
}
