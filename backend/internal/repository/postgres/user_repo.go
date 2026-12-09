package postgres

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"rs-prima-backend/internal/domain"
)

type userRepository struct {
	pool *pgxpool.Pool
}

// NewUserRepository creates a PostgreSQL implementation of domain.UserRepository.
func NewUserRepository(pool *pgxpool.Pool) *userRepository {
	return &userRepository{pool: pool}
}

func (r *userRepository) FindByIdentifier(ctx context.Context, identifier string) (*domain.User, error) {
	clean := strings.ToLower(strings.TrimSpace(identifier))
	const query = `
		SELECT u.id, u.uid, u.username, u.email, u.password, u.full_name, u.role, u.polyclinic_id, COALESCE(p.name, ''), u.is_active, u.is_deleted, u.created_at, u.updated_at, u.auth_version,
		       u.patient_nik, COALESCE(TO_CHAR(u.patient_birth_date, 'YYYY-MM-DD'), ''), u.patient_gender, u.patient_phone, u.patient_address,
		       COALESCE(u.counter_number, '')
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
		&u.AuthVersion,
		&u.PatientIdentity.NIK,
		&u.PatientIdentity.BirthDate,
		&u.PatientIdentity.Gender,
		&u.PatientIdentity.Phone,
		&u.PatientIdentity.Address,
		&u.CounterNumber,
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
		SELECT u.id, u.uid, u.username, u.email, u.password, u.full_name, u.role, u.polyclinic_id, COALESCE(p.name, ''), u.is_active, u.is_deleted, u.created_at, u.updated_at, u.auth_version,
		       u.patient_nik, COALESCE(TO_CHAR(u.patient_birth_date, 'YYYY-MM-DD'), ''), u.patient_gender, u.patient_phone, u.patient_address,
		       COALESCE(u.counter_number, '')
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
		&u.AuthVersion,
		&u.PatientIdentity.NIK,
		&u.PatientIdentity.BirthDate,
		&u.PatientIdentity.Gender,
		&u.PatientIdentity.Phone,
		&u.PatientIdentity.Address,
		&u.CounterNumber,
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
		INSERT INTO users (uid, username, email, password, full_name, role, is_active, is_deleted, created_at, updated_at, patient_nik, patient_birth_date)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NULLIF($12, '')::date)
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
		user.PatientIdentity.NIK,
		user.PatientIdentity.BirthDate,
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
func (r *userRepository) IssuePasswordReset(ctx context.Context, email string, digest []byte, expires time.Time, deliver func() error) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	const query = `
		INSERT INTO password_reset_tokens (user_id, email, token_hash, created_at, expires_at)
		SELECT id, email, $2, NOW(), $3
		FROM users WHERE LOWER(email) = $1 AND is_active AND NOT is_deleted
		ON CONFLICT (user_id) DO UPDATE SET
		    email = EXCLUDED.email, token_hash = EXCLUDED.token_hash,
		    created_at = EXCLUDED.created_at, expires_at = EXCLUDED.expires_at
		WHERE password_reset_tokens.created_at <= NOW() - INTERVAL '1 minute'
		   OR password_reset_tokens.email <> EXCLUDED.email`
	result, err := tx.Exec(ctx, query, email, digest, expires)
	if err != nil || result.RowsAffected() == 0 {
		return err
	}
	// Keep the previous link valid until SMTP accepts the replacement email.
	if err := deliver(); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (r *userRepository) PasswordResetValid(ctx context.Context, digest []byte) (bool, error) {
	const query = `
		SELECT EXISTS (
		    SELECT 1 FROM password_reset_tokens t JOIN users u ON u.id = t.user_id
		    WHERE t.token_hash = $1 AND t.expires_at > NOW()
		      AND u.email = t.email AND u.is_active AND NOT u.is_deleted
		)`
	var valid bool
	err := r.pool.QueryRow(ctx, query, digest).Scan(&valid)
	return valid, err
}

func (r *userRepository) ConsumePasswordReset(ctx context.Context, digest []byte, passwordHash string) (bool, error) {
	const query = `
		WITH consumed AS (
		    DELETE FROM password_reset_tokens
		    WHERE token_hash = $1 AND expires_at > NOW()
		    RETURNING user_id, email
		)
		UPDATE users u SET password = $2, auth_version = auth_version + 1, updated_at = NOW()
		FROM consumed t WHERE u.id = t.user_id AND u.email = t.email AND u.is_active AND NOT u.is_deleted`
	result, err := r.pool.Exec(ctx, query, digest, passwordHash)
	return result.RowsAffected() == 1, err
}
