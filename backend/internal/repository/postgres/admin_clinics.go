package postgres

import (
	"context"
	"strings"

	"github.com/google/uuid"
)

// AdminPolyclinicDTO matches frontend MasterPolyclinicRecord.
type AdminPolyclinicDTO struct {
	ID          int64  `json:"id"`
	Code        string `json:"code"`
	Name        string `json:"name"`
	Description string `json:"description"`
	RoomNumber  string `json:"roomNumber"`
	Floor       string `json:"floor"`
	DoctorCount int    `json:"doctorCount"`
	IsActive    bool   `json:"isActive"`
}

func (r *AdminRepository) ListPolyclinics(ctx context.Context) ([]AdminPolyclinicDTO, error) {
	const query = `
		SELECT p.id, p.code, p.name, p.description, p.room_number, p.floor, p.is_active,
		       COUNT(d.id) FILTER (WHERE d.is_deleted = FALSE)
		FROM polyclinics p
		LEFT JOIN doctors d ON d.polyclinic_id = p.id
		WHERE p.is_deleted = FALSE
		GROUP BY p.id
		ORDER BY p.id DESC`
	rows, err := r.pool.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	res := make([]AdminPolyclinicDTO, 0)
	for rows.Next() {
		var item AdminPolyclinicDTO
		if err := rows.Scan(&item.ID, &item.Code, &item.Name, &item.Description, &item.RoomNumber, &item.Floor, &item.IsActive, &item.DoctorCount); err != nil {
			return nil, err
		}
		res = append(res, item)
	}
	return res, rows.Err()
}

func (r *AdminRepository) CreatePolyclinic(ctx context.Context, req AdminPolyclinicDTO) (*AdminPolyclinicDTO, error) {
	uid := uuid.NewString()
	const query = `
		INSERT INTO polyclinics (uid, code, name, room_number, description, floor, is_active)
		VALUES ($1, $2, $3, $4, $5, normalize_polyclinic_floor($6), $7)
		RETURNING id, floor`
	if err := r.pool.QueryRow(ctx, query, uid, strings.ToUpper(strings.TrimSpace(req.Code)), strings.TrimSpace(req.Name), strings.TrimSpace(req.RoomNumber), strings.TrimSpace(req.Description), req.Floor, req.IsActive).Scan(&req.ID, &req.Floor); err != nil {
		return nil, err
	}
	return &req, nil
}

func (r *AdminRepository) UpdatePolyclinic(ctx context.Context, id int64, req AdminPolyclinicDTO) (*AdminPolyclinicDTO, error) {
	const query = `
		UPDATE polyclinics
		SET code = $1, name = $2, room_number = $3, description = $4, floor = normalize_polyclinic_floor($5), is_active = $6, updated_at = NOW()
		WHERE id = $7 AND is_deleted = FALSE
		RETURNING floor`
	if err := r.pool.QueryRow(ctx, query, strings.ToUpper(strings.TrimSpace(req.Code)), strings.TrimSpace(req.Name), strings.TrimSpace(req.RoomNumber), strings.TrimSpace(req.Description), req.Floor, req.IsActive, id).Scan(&req.Floor); err != nil {
		return nil, err
	}
	req.ID = id
	return &req, nil
}

func (r *AdminRepository) TogglePolyclinicStatus(ctx context.Context, id int64) (bool, error) {
	const query = `UPDATE polyclinics SET is_active = NOT is_active, updated_at = NOW() WHERE id = $1 AND is_deleted = FALSE RETURNING is_active`
	var active bool
	err := r.pool.QueryRow(ctx, query, id).Scan(&active)
	return active, err
}
