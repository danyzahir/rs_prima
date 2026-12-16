package handler

import (
	"rs-prima-backend/internal/repository/postgres"
)

const maxAdminBodyBytes = 64 * 1024

// AdminHandler serves CRUD endpoints for Admin master data tables.
type AdminHandler struct {
	repo *postgres.AdminRepository
}

func NewAdminHandler(repo *postgres.AdminRepository) *AdminHandler {
	return &AdminHandler{repo: repo}
}

// --- USERS ---
