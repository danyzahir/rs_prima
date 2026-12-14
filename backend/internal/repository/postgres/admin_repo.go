package postgres

import (
	"github.com/jackc/pgx/v5/pgxpool"

	"rs-prima-backend/internal/domain"
)

type AdminRepository struct {
	pool   *pgxpool.Pool
	hasher domain.PasswordHasher
}

func NewAdminRepository(pool *pgxpool.Pool, hasher domain.PasswordHasher) *AdminRepository {
	return &AdminRepository{pool: pool, hasher: hasher}
}
