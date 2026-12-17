package domain

import (
	"errors"
	"strings"
	"time"
)

var (
	ErrInvalidPatientIdentity = errors.New("NIK atau tanggal lahir pasien tidak valid")
	ErrInvalidPatientGender   = errors.New("pilih jenis kelamin pasien")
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

func ValidOptionalPatientPhone(phone string) bool {
	return phone == "" || (len(phone) >= 10 && len(phone) <= 13 &&
		strings.HasPrefix(phone, "08") && strings.Trim(phone, "0123456789") == "")
}
