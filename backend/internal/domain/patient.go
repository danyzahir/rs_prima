package domain

import (
	"time"
)

// PatientCategory maps to table `patient_categories` (Zona 1).
type PatientCategory struct {
	ID          int64     `json:"id"`
	UID         string    `json:"uid"`
	Code        string    `json:"code"`
	Name        string    `json:"name"`
	IsVIP       bool      `json:"is_vip"`
	Description *string   `json:"description,omitempty"`
	IsDeleted   bool      `json:"is_deleted"`
	CreatedAt   time.Time `json:"created_at"`
	UpdatedAt   time.Time `json:"updated_at"`
}

// Patient maps to table `patients` (Zona 2).
type Patient struct {
	ID              int64     `json:"id"`
	UID             string    `json:"uid"`
	CategoryID      int64     `json:"category_id"`
	NIK             string    `json:"nik"`
	FullName        string    `json:"full_name"`
	MedicalRecordNo string    `json:"medical_record_no"`
	Address         string    `json:"address"`
	Gender          string    `json:"gender"`
	DateOfBirth     time.Time `json:"date_of_birth"`
	Phone           string    `json:"phone"`
	IsDeleted       bool      `json:"is_deleted"`
	CreatedAt       time.Time `json:"created_at"`
	UpdatedAt       time.Time `json:"updated_at"`
}
