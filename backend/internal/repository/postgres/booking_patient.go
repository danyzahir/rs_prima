package postgres

import (
	"context"
	"errors"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"rs-prima-backend/internal/domain"
)

var errPatientIdentityMismatch = errors.New("identitas pasien tidak cocok dengan rekam pasien")

type patientIdentityMismatch struct {
	fields []string
}

func (e *patientIdentityMismatch) Error() string { return errPatientIdentityMismatch.Error() }
func (e *patientIdentityMismatch) Unwrap() error { return errPatientIdentityMismatch }

func patientForOnlineBooking(ctx context.Context, tx pgx.Tx, user *domain.AuthenticatedUser, accountID, categoryID int64) (bookingPatient, error) {
	identity := domain.PatientIdentity{}
	if user.PatientIdentity != nil {
		identity = *user.PatientIdentity
	}
	var linked bookingPatient
	err := tx.QueryRow(ctx, `
		SELECT pt.id, pt.full_name, pt.medical_record_no, pt.nik, TO_CHAR(pt.date_of_birth, 'YYYY-MM-DD'), pt.gender, pt.phone, pt.address
		FROM patients pt WHERE pt.id = (
		    SELECT MIN(b.patient_id)
		    FROM bookings b JOIN patients bp ON bp.id = b.patient_id AND NOT bp.is_deleted
		    WHERE b.booked_by_patient_user_id = $1 AND NOT b.is_deleted AND b.booking_status <> 'CANCELLED'
		      AND ($2 = '' OR bp.nik = $2)
		      AND ($3 = '' OR bp.date_of_birth = NULLIF($3, '')::date)
		    HAVING COUNT(DISTINCT b.patient_id) = 1
		)`, accountID, identity.NIK, identity.BirthDate).Scan(
		&linked.ID, &linked.Name, &linked.RecordNo, &linked.NIK, &linked.BirthDate, &linked.Gender, &linked.Phone, &linked.Address,
	)
	if !errors.Is(err, pgx.ErrNoRows) {
		return linked, err
	}

	pending := bookingPatient{Name: user.FullName}
	if !domain.ValidPatientBirthIdentity(identity.NIK, identity.BirthDate) ||
		(identity.Gender != "L" && identity.Gender != "P") {
		return pending, nil
	}
	matched, err := findOrRegisterBookingPatient(ctx, tx, categoryID, bookingPatient{
		Name: user.FullName, NIK: identity.NIK, BirthDate: identity.BirthDate,
		Gender: identity.Gender, Phone: identity.Phone, Address: identity.Address,
	}, true)
	if errors.Is(err, errPatientIdentityMismatch) {
		return pending, nil
	}
	return matched, err
}

func findOrRegisterBookingPatient(ctx context.Context, tx pgx.Tx, categoryID int64, details bookingPatient, verify bool) (bookingPatient, error) {
	var patient bookingPatient
	find := func() error {
		return tx.QueryRow(ctx, `
			SELECT id, full_name, medical_record_no, nik, TO_CHAR(date_of_birth, 'YYYY-MM-DD'), gender, phone, address
			FROM patients WHERE nik = $1 AND NOT is_deleted`, details.NIK).Scan(
			&patient.ID, &patient.Name, &patient.RecordNo, &patient.NIK, &patient.BirthDate, &patient.Gender, &patient.Phone, &patient.Address,
		)
	}
	err := find()
	if errors.Is(err, pgx.ErrNoRows) {
		err = tx.QueryRow(ctx, `
			INSERT INTO patients (uid, category_id, nik, full_name, address, gender, date_of_birth, phone)
			VALUES ($1, $2, $3, $4, $5, $6, $7::date, $8)
			ON CONFLICT (nik) DO NOTHING RETURNING id, medical_record_no`, uuid.NewString(), categoryID, details.NIK, details.Name,
			details.Address, details.Gender, details.BirthDate, details.Phone).Scan(&details.ID, &details.RecordNo)
		if err == nil {
			return details, nil
		}
		if errors.Is(err, pgx.ErrNoRows) {
			err = find()
			if errors.Is(err, pgx.ErrNoRows) {
				return bookingPatient{}, errors.New("rekam pasien tidak aktif; periksa data di Master Pasien")
			}
		}
	}
	if err == nil && verify {
		var fields []string
		if patient.BirthDate != details.BirthDate {
			fields = append(fields, "tanggal lahir")
		}
		if !strings.EqualFold(patient.Name, details.Name) {
			fields = append(fields, "nama lengkap")
		}
		if patient.Phone != "" && details.Phone != "" && patient.Phone != details.Phone {
			fields = append(fields, "nomor telepon")
		}
		if len(fields) > 0 {
			return bookingPatient{}, &patientIdentityMismatch{fields: fields}
		}
	}
	return patient, err
}
