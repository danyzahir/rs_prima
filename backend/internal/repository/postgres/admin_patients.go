package postgres

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
)

// AdminPatientDTO matches frontend MasterPatientRecord.
type AdminPatientDTO struct {
	ID              string `json:"id"`
	MedicalRecordNo string `json:"medicalRecordNo"`
	FullName        string `json:"fullName"`
	NIK             string `json:"nik"`
	Category        string `json:"category"`
	Gender          string `json:"gender"`
	BirthDate       string `json:"birthDate"`
	Phone           string `json:"phone"`
	Address         string `json:"address"`
}

func (r *AdminRepository) ListPatients(ctx context.Context) ([]AdminPatientDTO, error) {
	const query = `
		SELECT p.uid, p.medical_record_no, p.full_name, p.nik, pc.code, p.gender,
		       TO_CHAR(p.date_of_birth, 'YYYY-MM-DD'), p.phone, p.address
		FROM patients p
		JOIN patient_categories pc ON pc.id = p.category_id
		WHERE p.is_deleted = FALSE
		ORDER BY p.id DESC`
	rows, err := r.pool.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	res := make([]AdminPatientDTO, 0)
	for rows.Next() {
		var item AdminPatientDTO
		if err := rows.Scan(&item.ID, &item.MedicalRecordNo, &item.FullName, &item.NIK, &item.Category, &item.Gender, &item.BirthDate, &item.Phone, &item.Address); err != nil {
			return nil, err
		}
		res = append(res, item)
	}
	return res, rows.Err()
}

func (r *AdminRepository) CreatePatient(ctx context.Context, req AdminPatientDTO) (*AdminPatientDTO, error) {
	catID, err := r.getCategoryID(ctx, req.Category)
	if err != nil {
		return nil, err
	}
	uid := uuid.NewString()
	gender := normalizeGender(req.Gender)
	dob, err := parsePatientBirthDate(req.BirthDate)
	if err != nil {
		return nil, err
	}

	const query = `
		INSERT INTO patients (uid, category_id, nik, full_name, address, gender, date_of_birth, phone)
		VALUES ($1, $2, $3, $4, $5, $6, $7::date, $8)
		RETURNING medical_record_no`
	if err := r.pool.QueryRow(ctx, query, uid, catID, strings.TrimSpace(req.NIK), strings.TrimSpace(req.FullName),
		strings.TrimSpace(req.Address), gender, dob, strings.TrimSpace(req.Phone)).Scan(&req.MedicalRecordNo); err != nil {
		return nil, err
	}
	req.ID = uid
	req.Gender = gender
	req.BirthDate = dob
	return &req, nil
}

func (r *AdminRepository) UpdatePatient(ctx context.Context, uid string, req AdminPatientDTO) (*AdminPatientDTO, error) {
	catID, err := r.getCategoryID(ctx, req.Category)
	if err != nil {
		return nil, err
	}
	gender := normalizeGender(req.Gender)
	dob, err := parsePatientBirthDate(req.BirthDate)
	if err != nil {
		return nil, err
	}
	const query = `
		UPDATE patients
		SET category_id = $1, nik = $2, full_name = $3, address = $4, gender = $5, date_of_birth = $6::date, phone = $7, updated_at = NOW()
		WHERE uid = $8 AND is_deleted = FALSE
		RETURNING medical_record_no`
	if err := r.pool.QueryRow(ctx, query, catID, strings.TrimSpace(req.NIK), strings.TrimSpace(req.FullName),
		strings.TrimSpace(req.Address), gender, dob, strings.TrimSpace(req.Phone), uid).Scan(&req.MedicalRecordNo); err != nil {
		return nil, err
	}
	req.ID = uid
	req.Gender = gender
	req.BirthDate = dob
	return &req, nil
}

func (r *AdminRepository) getCategoryID(ctx context.Context, code string) (int64, error) {
	clean := "UMUM"
	if strings.EqualFold(strings.TrimSpace(code), "VIP") {
		clean = "VIP"
	}
	var id int64
	err := r.pool.QueryRow(ctx, `SELECT id FROM patient_categories WHERE code = $1 AND is_deleted = FALSE LIMIT 1`, clean).Scan(&id)
	return id, err
}

func normalizeGender(raw string) string {
	upper := strings.ToUpper(strings.TrimSpace(raw))
	if strings.HasPrefix(upper, "P") {
		return "P"
	}
	return "L"
}

func parsePatientBirthDate(raw string) (string, error) {
	clean := strings.TrimSpace(raw)
	for _, layout := range []string{time.DateOnly, "02/01/2006"} {
		date, err := time.Parse(layout, clean)
		if err == nil && date.Year() > 0 && date.Format(time.DateOnly) <= time.Now().In(wib).Format(time.DateOnly) {
			return date.Format(time.DateOnly), nil
		}
	}
	return "", errors.New("tanggal lahir tidak valid atau melebihi tanggal hari ini")
}
