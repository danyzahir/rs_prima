package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// AdminDoctorDTO matches frontend MasterDoctorRecord.
type AdminDoctorDTO struct {
	ID             string `json:"id"`
	Initials       string `json:"initials"`
	FullName       string `json:"fullName"`
	PolyclinicName string `json:"polyclinicName"`
	RoomNumber     string `json:"roomNumber"`
	Specialization string `json:"specialization"`
	Username       string `json:"username"`
	IsActive       bool   `json:"isActive"`
}

func (r *AdminRepository) ListDoctors(ctx context.Context) ([]AdminDoctorDTO, error) {
	const query = `
		SELECT d.uid, d.initials, d.full_name, COALESCE(p.name, ''), COALESCE(p.room_number, ''), d.specialization, u.username, d.is_active
		FROM doctors d
		JOIN users u ON u.id = d.user_id
		LEFT JOIN polyclinics p ON p.id = d.polyclinic_id
		WHERE d.is_deleted = FALSE
		ORDER BY d.id DESC`
	rows, err := r.pool.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	res := make([]AdminDoctorDTO, 0)
	for rows.Next() {
		var item AdminDoctorDTO
		if err := rows.Scan(&item.ID, &item.Initials, &item.FullName, &item.PolyclinicName, &item.RoomNumber, &item.Specialization, &item.Username, &item.IsActive); err != nil {
			return nil, err
		}
		res = append(res, item)
	}
	return res, rows.Err()
}

func (r *AdminRepository) CreateDoctor(ctx context.Context, req AdminDoctorDTO) (*AdminDoctorDTO, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	username := strings.ToLower(strings.TrimPrefix(strings.TrimSpace(req.Username), "@"))
	if username == "" {
		username = "dr." + strings.ToLower(strings.TrimSpace(req.Initials))
	}

	var userID int64
	err = tx.QueryRow(ctx, `SELECT id FROM users WHERE LOWER(username) = $1 AND is_deleted = FALSE`, username).Scan(&userID)
	if errors.Is(err, pgx.ErrNoRows) {
		hashed, hashErr := r.hasher.Hash(uuid.NewString())
		if hashErr != nil {
			return nil, hashErr
		}
		err = tx.QueryRow(ctx, `
			INSERT INTO users (uid, username, password, full_name, role, is_active)
			VALUES ($1, $2, $3, $4, 'DOKTER', $5)
			RETURNING id`,
			uuid.NewString(), username, hashed, strings.TrimSpace(req.FullName), req.IsActive,
		).Scan(&userID)
	}
	if err != nil {
		return nil, err
	}

	var poliID *int64
	if strings.TrimSpace(req.PolyclinicName) != "" {
		var pid int64
		var poliActive bool
		if err := tx.QueryRow(ctx, `SELECT id, is_active FROM polyclinics WHERE LOWER(name) = LOWER($1) AND is_deleted = FALSE LIMIT 1`, strings.TrimSpace(req.PolyclinicName)).Scan(&pid, &poliActive); err != nil {
			return nil, fmt.Errorf("poliklinik tidak ditemukan")
		}
		if !poliActive {
			return nil, fmt.Errorf("poliklinik %q sedang nonaktif dan tidak dapat dipilih", req.PolyclinicName)
		}
		poliID = &pid
	}

	uid := uuid.NewString()
	initials := strings.ToUpper(strings.TrimSpace(req.Initials))
	if _, err := tx.Exec(ctx, `
		INSERT INTO doctors (uid, user_id, polyclinic_id, initials, full_name, specialization, is_active)
		VALUES ($1, $2, $3, $4, $5, $6, $7)`,
		uid, userID, poliID, initials, strings.TrimSpace(req.FullName), strings.TrimSpace(req.Specialization), req.IsActive,
	); err != nil {
		return nil, err
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}

	req.ID = uid
	req.Initials = initials
	req.Username = username
	return &req, nil
}

func (r *AdminRepository) UpdateDoctor(ctx context.Context, uid string, req AdminDoctorDTO) (*AdminDoctorDTO, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	var poliID *int64
	if strings.TrimSpace(req.PolyclinicName) != "" {
		var pid int64
		if err := tx.QueryRow(ctx, `SELECT id FROM polyclinics WHERE LOWER(name) = LOWER($1) AND is_deleted = FALSE LIMIT 1`, strings.TrimSpace(req.PolyclinicName)).Scan(&pid); err == nil {
			poliID = &pid
		}
	}
	initials := strings.ToUpper(strings.TrimSpace(req.Initials))
	const query = `
		UPDATE doctors
		SET initials = $1, full_name = $2, specialization = $3, polyclinic_id = $4, is_active = $5, updated_at = NOW()
		WHERE uid = $6 AND is_deleted = FALSE RETURNING user_id`
	var userID int64
	if err := tx.QueryRow(ctx, query, initials, strings.TrimSpace(req.FullName), strings.TrimSpace(req.Specialization), poliID, req.IsActive, uid).Scan(&userID); err != nil {
		return nil, err
	}
	username := strings.ToLower(strings.TrimPrefix(strings.TrimSpace(req.Username), "@"))
	if username != "" && (len(username) < 3 || len(username) > 50 || strings.ContainsAny(username, "@ \t\r\n")) {
		return nil, errors.New("username dokter harus 3–50 karakter tanpa spasi atau tanda @")
	}
	err = tx.QueryRow(ctx, `UPDATE users SET username = COALESCE(NULLIF($1, ''), username), updated_at = NOW()
		WHERE id = $2 AND NOT is_deleted AND ($1 IN ('', username) OR role = 'DOKTER') RETURNING username`, username, userID).Scan(&req.Username)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errors.New("username hanya bisa diubah untuk akun dokter yang masih terdaftar")
	}
	var conflict *pgconn.PgError
	if errors.As(err, &conflict) && conflict.Code == "23505" {
		return nil, errors.New("username dokter sudah digunakan")
	}
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	req.ID = uid
	req.Initials = initials
	return &req, nil
}

func (r *AdminRepository) ToggleDoctorStatus(ctx context.Context, uid string) (bool, error) {
	const query = `UPDATE doctors SET is_active = NOT is_active, updated_at = NOW() WHERE uid = $1 AND is_deleted = FALSE RETURNING is_active`
	var active bool
	err := r.pool.QueryRow(ctx, query, uid).Scan(&active)
	return active, err
}
