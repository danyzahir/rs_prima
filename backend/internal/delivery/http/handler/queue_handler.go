package handler

import (
	"rs-prima-backend/internal/repository/postgres"
)

// QueueHandler serves booking, check-in, and queue call endpoints.
type QueueHandler struct {
	repo *postgres.QueueRepository
}

func NewQueueHandler(repo *postgres.QueueRepository) *QueueHandler {
	return &QueueHandler{repo: repo}
}
