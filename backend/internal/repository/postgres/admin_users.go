package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"rs-prima-backend/internal/domain"
)

// AdminUserDTO matches frontend MasterUserAccountRecord.
type AdminUserDTO struct {
	ID             string          `json:"id"`
	Username       string          `json:"username"`
	Email          string          `json:"email"`
	FullName       string          `json:"fullName"`
	Subtitle       string          `json:"subtitle"`
	Role           domain.UserRole `json:"role"`
	PolyclinicID   *int64          `json:"polyclinicId,omitempty"`
	PolyclinicName string          `json:"polyclinicName,omitempty"`
	CounterNumber  string          `json:"counterNumber,omitempty"`
	IsActive       bool            `json:"isActive"`
	LastLoginLabel string          `json:"lastLoginLabel"`
	Password       string          `json:"password,omitempty"`
}

var ErrCounterOccupied = errors.New("loket ini sudah ditugaskan ke petugas aktif lain")

func counterAssignmentError(err error) error {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" && pgErr.ConstraintName == "idx_users_active_counter" {
		return ErrCounterOccupied
	}
	return err
}

func (r *AdminRepository) ListUsers(ctx context.Context) ([]AdminUserDTO, error) {
	const query = `
		SELECT u.uid, u.username, COALESCE(u.email, ''), u.full_name, u.role, u.polyclinic_id, COALESCE(p.name, ''), u.is_active, u.created_at,
		       COALESCE(u.counter_number, '')
		FROM users u
		LEFT JOIN polyclinics p ON p.id = u.polyclinic_id AND p.is_deleted = FALSE
		WHERE u.is_deleted = FALSE
		ORDER BY u.id DESC`
	rows, err := r.pool.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	res := make([]AdminUserDTO, 0)
	for rows.Next() {
		var item AdminUserDTO
		var role string
		var createdAt time.Time
		if err := rows.Scan(&item.ID, &item.Username, &item.Email, &item.FullName, &role, &item.PolyclinicID, &item.PolyclinicName, &item.IsActive, &createdAt, &item.CounterNumber); err != nil {
			return nil, err
		}
		item.Role = domain.UserRole(role)
		item.Subtitle = item.accessSubtitle()
		item.LastLoginLabel = createdAt.Local().Format("02 Jan 2006")
		res = append(res, item)
	}
	return res, rows.Err()
}

func (r *AdminRepository) CreateUser(ctx context.Context, req AdminUserDTO) (*AdminUserDTO, error) {
	username := strings.ToLower(strings.TrimPrefix(strings.TrimSpace(req.Username), "@"))
	if len(req.Password) < 8 || len(req.Password) > 72 {
		return nil, fmt.Errorf("kata sandi harus antara 8 dan 72 byte")
	}
	hashed, err := r.hasher.Hash(req.Password)
	if err != nil {
		return nil, err
	}
	uid := uuid.NewString()
	var emailPtr *string
	if e := strings.ToLower(strings.TrimSpace(req.Email)); e != "" {
		emailPtr = &e
	}
	role := req.Role
	if !role.IsValid() {
		role = domain.RoleUser
	}
	req.Role = role
	if err := req.validateCounterAssignment(); err != nil {
		return nil, err
	}
	if role == domain.RolePetugasLoket && req.CounterNumber == "" {
		req.CounterNumber = domain.CounterOne
	}
	var poliID *int64
	if role == domain.RolePerawat && req.PolyclinicID != nil && *req.PolyclinicID > 0 {
		poliID = req.PolyclinicID
	}

	const query = `
		INSERT INTO users (uid, username, email, password, full_name, role, polyclinic_id, is_active, counter_number)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NULLIF($9, ''))
		RETURNING created_at`
	var createdAt time.Time
	if err := r.pool.QueryRow(ctx, query, uid, username, emailPtr, hashed, strings.TrimSpace(req.FullName), string(role), poliID, req.IsActive, req.CounterNumber).Scan(&createdAt); err != nil {
		return nil, counterAssignmentError(err)
	}

	req.ID = uid
	req.Username = username
	req.Role = role
	req.PolyclinicID = poliID
	req.Password = ""
	req.Subtitle = req.accessSubtitle()
	req.LastLoginLabel = createdAt.Local().Format("02 Jan 2006")
	return &req, nil
}

func (r *AdminRepository) UpdateUser(ctx context.Context, uid string, req AdminUserDTO) (*AdminUserDTO, error) {
	if err := req.validateCounterAssignment(); err != nil {
		return nil, err
	}
	username := strings.ToLower(strings.TrimPrefix(strings.TrimSpace(req.Username), "@"))
	var emailPtr *string
	if e := strings.ToLower(strings.TrimSpace(req.Email)); e != "" {
		emailPtr = &e
	}
	var poliID *int64
	if req.Role == domain.RolePerawat && req.PolyclinicID != nil && *req.PolyclinicID > 0 {
		poliID = req.PolyclinicID
	}

	var passwordHash *string
	if len(req.Password) >= 8 {
		hashed, err := r.hasher.Hash(req.Password)
		if err != nil {
			return nil, err
		}
		passwordHash = &hashed
	}
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	if err := protectLastActiveAdmin(ctx, tx, uid, req.Role == domain.RoleAdmin && req.IsActive); err != nil {
		return nil, err
	}
	const query = `
		UPDATE users SET username = $1, email = $2, password = COALESCE($3, password), full_name = $4,
		    auth_version = auth_version + CASE WHEN $3 IS NULL THEN 0 ELSE 1 END,
		    role = $5::varchar, polyclinic_id = $6, is_active = $7, updated_at = NOW(),
		    counter_number = CASE WHEN $5::varchar = 'PETUGAS_LOKET' THEN COALESCE(NULLIF($8, ''), counter_number, 'Loket 1') END
		WHERE uid = $9 AND is_deleted = FALSE
		RETURNING created_at, COALESCE(counter_number, '')`
	var createdAt time.Time
	if err := tx.QueryRow(ctx, query, username, emailPtr, passwordHash, strings.TrimSpace(req.FullName),
		string(req.Role), poliID, req.IsActive, req.CounterNumber, uid).Scan(&createdAt, &req.CounterNumber); err != nil {
		return nil, counterAssignmentError(err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	req.ID = uid
	req.Username = username
	req.PolyclinicID = poliID
	req.Password = ""
	req.Subtitle = req.accessSubtitle()
	req.LastLoginLabel = createdAt.Local().Format("02 Jan 2006")
	return &req, nil
}

func (u *AdminUserDTO) validateCounterAssignment() error {
	if u.Role != domain.RolePetugasLoket {
		u.CounterNumber = ""
	} else if u.CounterNumber != "" && !domain.ValidCounterNumber(u.CounterNumber) {
		return errors.New("petugas harus ditugaskan ke Loket 1 atau Loket 2")
	}
	return nil
}

func (u AdminUserDTO) accessSubtitle() string {
	if u.Role == domain.RolePetugasLoket && u.CounterNumber != "" {
		return u.CounterNumber
	}
	if u.Role == domain.RolePerawat && u.PolyclinicName != "" {
		return "Akses Poli: " + u.PolyclinicName
	}
	return roleSubtitle(u.Role)
}

func (r *AdminRepository) UpdateOwnProfile(ctx context.Context, user *domain.AuthenticatedUser, fullName, email, password string, identity *domain.PatientIdentity) error {
	var hash *string
	if password != "" {
		value, err := r.hasher.Hash(password)
		if err != nil {
			return err
		}
		hash = &value
	}
	if identity == nil {
		return r.pool.QueryRow(ctx, `
			UPDATE users SET full_name = $1, email = NULLIF($2, ''), password = COALESCE($3, password), updated_at = NOW(),
			                 auth_version = auth_version + CASE WHEN $3 IS NULL THEN 0 ELSE 1 END
			WHERE uid = $4 AND is_active = TRUE AND is_deleted = FALSE
			RETURNING full_name, email, auth_version`, fullName, email, hash, user.UID).Scan(&user.FullName, &user.Email, &user.AuthVersion)
	}
	err := r.pool.QueryRow(ctx, `
		UPDATE users SET full_name = $1, email = NULLIF($2, ''), password = COALESCE($3, password), updated_at = NOW(),
		                 auth_version = auth_version + CASE WHEN $3 IS NULL THEN 0 ELSE 1 END,
		                 patient_nik = $5, patient_birth_date = $6::text::date, patient_gender = $7, patient_phone = $8, patient_address = $9
		WHERE uid = $4 AND is_active = TRUE AND is_deleted = FALSE
		RETURNING full_name, email, auth_version`, fullName, email, hash, user.UID,
		identity.NIK, identity.BirthDate, identity.Gender, identity.Phone, identity.Address).Scan(&user.FullName, &user.Email, &user.AuthVersion)
	if err == nil {
		user.PatientIdentity = identity
	}
	return err
}

var ErrLastActiveAdmin = errors.New("admin aktif terakhir harus tetap aktif dengan peran Admin")

func (r *AdminRepository) HasActiveAdmin(ctx context.Context) (bool, error) {
	var exists bool
	err := r.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM users WHERE role = 'ADMIN' AND is_active AND NOT is_deleted)`).Scan(&exists)
	return exists, err
}

func protectLastActiveAdmin(ctx context.Context, tx pgx.Tx, uid string, remainsAdmin bool) error {
	// Serialize status and role changes so two requests cannot remove the last two admins together.
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(237711, 1)`); err != nil {
		return err
	}
	if remainsAdmin {
		return nil
	}
	var lastAdmin bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (
		SELECT 1 FROM users u WHERE u.uid = $1 AND u.role = 'ADMIN' AND u.is_active AND NOT u.is_deleted
		AND NOT EXISTS (SELECT 1 FROM users other WHERE other.id <> u.id AND other.role = 'ADMIN'
			AND other.is_active AND NOT other.is_deleted)
	)`, uid).Scan(&lastAdmin); err != nil {
		return err
	}
	if lastAdmin {
		return ErrLastActiveAdmin
	}
	return nil
}

func (r *AdminRepository) ToggleUserStatus(ctx context.Context, uid string) (bool, string, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return false, "", err
	}
	defer tx.Rollback(ctx)
	if err := protectLastActiveAdmin(ctx, tx, uid, false); err != nil {
		return false, "", err
	}
	const query = `
		UPDATE users SET is_active = NOT is_active, updated_at = NOW(),
		    counter_number = CASE WHEN role = 'PETUGAS_LOKET' AND NOT is_active
		                          THEN COALESCE(counter_number, 'Loket 1') ELSE counter_number END
	WHERE uid = $1 AND is_deleted = FALSE RETURNING is_active, COALESCE(counter_number, '')`
	var active bool
	var counter string
	if err := tx.QueryRow(ctx, query, uid).Scan(&active, &counter); err != nil {
		return false, "", counterAssignmentError(err)
	}
	return active, counter, tx.Commit(ctx)
}

func roleSubtitle(role domain.UserRole) string {
	switch role {
	case domain.RoleAdmin:
		return "Administrator Sistem"
	case domain.RolePetugasLoket:
		return "Petugas Loket Pendaftaran"
	case domain.RolePerawat:
		return "Perawat Poliklinik"
	case domain.RoleDokter:
		return "Dokter Spesialis"
	default:
		return "Pengguna Sistem"
	}
}
