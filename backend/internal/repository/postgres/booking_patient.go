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
var ErrCheckInProfileConflict = errors.New("NIK di tiket terkait dengan identitas lain di Master Pasien. Periksa NIK, nama, dan tanggal lahir sesuai KTP pasien")
var ErrBookingDuplicate = errors.New("pasien sudah memiliki booking untuk jadwal dokter ini")

// The caller must lock the destination schedule before checking for another booking.
func ensureUniqueBooking(ctx context.Context, tx pgx.Tx, scheduleID int64, ownerID, patientID *int64) error {
	var exists bool
	err := tx.QueryRow(ctx, `SELECT EXISTS (
		SELECT 1 FROM bookings
		WHERE schedule_id = $1 AND NOT is_deleted AND booking_status <> 'CANCELLED'
		  AND (booked_by_patient_user_id = $2 OR patient_id = $3)
	)`, scheduleID, ownerID, patientID).Scan(&exists)
	if err != nil {
		return err
	}
	if exists {
		return ErrBookingDuplicate
	}
	return nil
}

// The booking form identifies a doctor, date and session. A fallback slot in that
// same session must not turn a repeated submission into another active booking.
func ensureUniqueSessionBooking(ctx context.Context, tx pgx.Tx, doctorID int64, visitDate, start, end string, ownerID, patientID *int64) error {
	var exists bool
	err := tx.QueryRow(ctx, `SELECT EXISTS (
		SELECT 1 FROM bookings b JOIN schedules s ON s.id = b.schedule_id
		WHERE s.doctor_id = $1 AND s.practice_date = $2::date AND s.start_time >= $3::time AND s.start_time < $4::time
		  AND NOT b.is_deleted AND b.booking_status <> 'CANCELLED'
		  AND (b.booked_by_patient_user_id = $5 OR b.patient_id = $6)
	)`, doctorID, visitDate, start, end, ownerID, patientID).Scan(&exists)
	if err == nil && exists {
		return ErrBookingDuplicate
	}
	return err
}

const masterMatchesBookingProfile = `(p.nik = u.patient_nik
	AND p.date_of_birth IS NOT DISTINCT FROM u.patient_birth_date
	AND LOWER(BTRIM(p.full_name)) = LOWER(BTRIM(u.full_name)))`

type patientIdentityMismatch struct {
	fields []string
}

func (e *patientIdentityMismatch) Error() string { return errPatientIdentityMismatch.Error() }
func (e *patientIdentityMismatch) Unwrap() error { return errPatientIdentityMismatch }

func (r *QueueRepository) FindCheckInMasterPatient(ctx context.Context, bookingUID string, officer *domain.AuthenticatedUser) (*CheckInPatientDTO, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	counter, err := assignedOfficerCounter(ctx, tx, officer)
	if err != nil {
		return nil, err
	}
	var patient CheckInPatientDTO
	var matchesProfile bool
	err = tx.QueryRow(ctx, openDesksCTE+`
		SELECT p.full_name, p.nik, TO_CHAR(p.date_of_birth, 'YYYY-MM-DD'), p.gender, p.phone, p.address,
		       `+masterMatchesBookingProfile+`
		FROM bookings b
		JOIN queues q ON q.booking_id = b.id AND NOT q.is_deleted
		JOIN users u ON u.id = b.booked_by_patient_user_id AND u.role = 'USER' AND NOT u.is_deleted
		JOIN patients p ON p.nik = u.patient_nik AND NOT p.is_deleted
		CROSS JOIN open_desks
		WHERE b.uid = $1 AND NOT b.is_deleted AND b.patient_id IS NULL
		  AND b.booking_status IN ('BOOKED', 'CONFIRMED')
		  AND ($2 = '' OR (`+effectiveWaitingCounter+`) IN ('', $2))`, bookingUID, counter).Scan(
		&patient.FullName, &patient.NIK, &patient.BirthDate, &patient.Gender, &patient.Phone, &patient.Address, &matchesProfile,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if !matchesProfile {
		return nil, ErrCheckInProfileConflict
	}
	return &patient, nil
}

func verifyCheckInMasterPatient(ctx context.Context, tx pgx.Tx, bookingID, patientID int64) error {
	var conflict bool
	err := tx.QueryRow(ctx, `SELECT EXISTS (
		SELECT 1 FROM bookings b
		JOIN users u ON u.id = b.booked_by_patient_user_id AND u.role = 'USER'
		JOIN patients p ON p.id = $2 AND NOT p.is_deleted
		WHERE b.id = $1 AND u.patient_nik <> '' AND NOT `+masterMatchesBookingProfile+`
	)`, bookingID, patientID).Scan(&conflict)
	if err != nil {
		return err
	}
	if conflict {
		return ErrCheckInProfileConflict
	}
	return nil
}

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
	if !domain.ValidPatientBirthIdentity(identity.NIK, identity.BirthDate) || identity.Phone == "" ||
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
		if details.RecordNo == "" {
			details.RecordNo = "RM-" + uuid.NewString()[:12]
		}
		err = tx.QueryRow(ctx, `
			INSERT INTO patients (uid, category_id, nik, full_name, medical_record_no, address, gender, date_of_birth, phone)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8::date, $9)
			ON CONFLICT (nik) DO NOTHING RETURNING id`, uuid.NewString(), categoryID, details.NIK, details.Name,
			details.RecordNo, details.Address, details.Gender, details.BirthDate, details.Phone).Scan(&details.ID)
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
		if patient.Phone != details.Phone {
			fields = append(fields, "nomor telepon")
		}
		if len(fields) > 0 {
			return bookingPatient{}, &patientIdentityMismatch{fields: fields}
		}
	}
	return patient, err
}
