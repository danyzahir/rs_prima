package postgres

import (
	"context"
	"errors"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"rs-prima-backend/internal/domain"
)

type userRepository struct {
	pool *pgxpool.Pool
}

// NewUserRepository creates a PostgreSQL implementation of domain.UserRepository.
func NewUserRepository(pool *pgxpool.Pool) domain.UserRepository {
	return &userRepository{pool: pool}
}

func (r *userRepository) FindByIdentifier(ctx context.Context, identifier string) (*domain.User, error) {
	clean := strings.ToLower(strings.TrimSpace(identifier))
	const query = `
		SELECT u.id, u.uid, u.username, u.email, u.password, u.full_name, u.role, u.polyclinic_id, COALESCE(p.name, ''), u.is_active, u.is_deleted, u.created_at, u.updated_at
		FROM users u
		LEFT JOIN polyclinics p ON p.id = u.polyclinic_id AND p.is_deleted = FALSE
		WHERE u.is_deleted = FALSE
		  AND (LOWER(u.username) = $1 OR LOWER(COALESCE(u.email, '')) = $1)
		LIMIT 1`

	var u domain.User
	var role string
	err := r.pool.QueryRow(ctx, query, clean).Scan(
		&u.ID,
		&u.UID,
		&u.Username,
		&u.Email,
		&u.Password,
		&u.FullName,
		&role,
		&u.PolyclinicID,
		&u.PolyclinicName,
		&u.IsActive,
		&u.IsDeleted,
		&u.CreatedAt,
		&u.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}

	u.Role = domain.UserRole(role)
	return &u, nil
}

func (r *userRepository) FindByUID(ctx context.Context, uid string) (*domain.User, error) {
	const query = `
		SELECT u.id, u.uid, u.username, u.email, u.password, u.full_name, u.role, u.polyclinic_id, COALESCE(p.name, ''), u.is_active, u.is_deleted, u.created_at, u.updated_at
		FROM users u
		LEFT JOIN polyclinics p ON p.id = u.polyclinic_id AND p.is_deleted = FALSE
		WHERE u.uid = $1 AND u.is_deleted = FALSE
		LIMIT 1`

	var u domain.User
	var role string
	err := r.pool.QueryRow(ctx, query, uid).Scan(
		&u.ID,
		&u.UID,
		&u.Username,
		&u.Email,
		&u.Password,
		&u.FullName,
		&role,
		&u.PolyclinicID,
		&u.PolyclinicName,
		&u.IsActive,
		&u.IsDeleted,
		&u.CreatedAt,
		&u.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}

	u.Role = domain.UserRole(role)
	return &u, nil
}

func (r *userRepository) Create(ctx context.Context, user *domain.User) error {
	const query = `
		INSERT INTO users (uid, username, email, password, full_name, role, is_active, is_deleted, created_at, updated_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
		RETURNING id`

	err := r.pool.QueryRow(
		ctx,
		query,
		user.UID,
		user.Username,
		user.Email,
		user.Password,
		user.FullName,
		string(user.Role),
		user.IsActive,
		user.IsDeleted,
		user.CreatedAt,
		user.UpdatedAt,
	).Scan(&user.ID)

	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return domain.ErrAccountExists
		}
		return err
	}

	return nil
}
