package postgres

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"

	"rs-prima-backend/internal/domain"
)

var ErrCheckInProfileConflict = errors.New("NIK di tiket terkait dengan identitas lain di Master Pasien. Periksa NIK, nama, dan tanggal lahir sesuai KTP pasien")

const masterMatchesBookingProfile = `(p.nik = u.patient_nik
	AND p.date_of_birth IS NOT DISTINCT FROM u.patient_birth_date
	AND LOWER(BTRIM(p.full_name)) = LOWER(BTRIM(u.full_name)))`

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
