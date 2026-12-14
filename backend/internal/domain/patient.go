package domain

import (
	"strings"
	"time"
)

type PatientIdentity struct {
	NIK       string `json:"nik"`
	BirthDate string `json:"birthDate"`
	Gender    string `json:"gender"`
	Phone     string `json:"phone"`
	Address   string `json:"address"`
}

func ValidPatientBirthIdentity(nik, birthDate string) bool {
	_, err := time.Parse(time.DateOnly, birthDate)
	today := time.Now().In(time.FixedZone("WIB", 7*60*60)).Format(time.DateOnly)
	return len(nik) == 16 && strings.Trim(nik, "0123456789") == "" &&
		err == nil && len(birthDate) == 10 && birthDate >= "0001-01-01" && birthDate <= today
}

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
