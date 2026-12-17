package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"rs-prima-backend/internal/domain"
)

type CheckInPatientDTO struct {
	domain.PatientIdentity
	FullName string `json:"fullName"`
}

var ErrAlreadyCheckedIn = errors.New("booking sudah di-check-in sebelumnya")

func (r *QueueRepository) CheckInBooking(ctx context.Context, bookingUID, counterNumber, scannedCode string, officer *domain.AuthenticatedUser, identity *CheckInPatientDTO) (*QueueRescheduleDTO, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	assigned, err := assignedOfficerCounter(ctx, tx, officer)
	if err != nil {
		return nil, err
	}
	if assigned != "" {
		if counterNumber != "" && counterNumber != assigned {
			return nil, ErrCounterAssignment
		}
		counterNumber = assigned
	}
	if err := lockBookingDoctor(ctx, tx, bookingUID, ""); err != nil {
		return nil, err
	}

	var bookingID, categoryID, quotaID, doctorID, poliID int64
	var patientID *int64
	var bookingStatus, queueStatus, existingCounter, patientType, initials, practiceStart string
	var visitDate time.Time
	var checkInOpensAt int64
	var futureDate, cutoffPassed, practiceEnded, scheduleInactive bool
	err = tx.QueryRow(ctx, openDesksCTE+`
		SELECT b.id, b.patient_id, sq.category_id, b.booking_status, q.queue_status, `+effectiveWaitingCounter+`,
		       sq.id, s.doctor_id, s.polyclinic_id, b.patient_type, d.initials, s.practice_date,
		       s.practice_date > (clock_timestamp() AT TIME ZONE 'Asia/Jakarta')::date,
		       `+checkInClosesAtJakarta+` <= (clock_timestamp() AT TIME ZONE 'Asia/Jakarta'),
		       `+checkInOpensAtMillis("b.patient_type")+`,
		       `+practiceEndsAtJakarta+` <= (clock_timestamp() AT TIME ZONE 'Asia/Jakarta'),
		       NOT (`+practiceAvailable+`), TO_CHAR(s.start_time, 'HH24:MI')
		FROM bookings b
		JOIN queues q ON q.booking_id = b.id AND q.is_deleted = FALSE
		JOIN schedule_quotas sq ON sq.id = b.quota_id
		JOIN schedules s ON s.id = b.schedule_id
		JOIN polyclinics p ON p.id = s.polyclinic_id
		JOIN doctors d ON d.id = s.doctor_id
		CROSS JOIN open_desks
		WHERE b.uid = $1 AND b.is_deleted = FALSE AND ($2 = '' OR b.booking_code = $2)
		FOR UPDATE OF b, q, s FOR SHARE OF p
	`, bookingUID, scannedCode).Scan(&bookingID, &patientID, &categoryID, &bookingStatus, &queueStatus, &existingCounter,
		&quotaID, &doctorID, &poliID, &patientType, &initials, &visitDate, &futureDate, &cutoffPassed, &checkInOpensAt, &practiceEnded, &scheduleInactive, &practiceStart)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, errors.New("data booking tidak ditemukan")
		}
		return nil, err
	}

	if bookingStatus == "CANCELLED" {
		return nil, errors.New("booking sudah dibatalkan dan tidak dapat check-in")
	}
	alreadyCheckedIn := bookingStatus == "CONFIRMED" || queueStatus != "WAITING"
	completingIdentity := bookingStatus == "CONFIRMED" && patientID == nil && identity != nil
	if completingIdentity && practiceEnded && (queueStatus == "CHECKED_IN" || queueStatus == "CALLED") {
		return nil, errors.New("sesi praktik sudah berakhir")
	}
	if alreadyCheckedIn && !completingIdentity {
		if existingCounter != "" {
			return nil, fmt.Errorf("%w di %s", ErrAlreadyCheckedIn, existingCounter)
		}
		return nil, ErrAlreadyCheckedIn
	}
	if counterNumber == "" {
		counterNumber = existingCounter
		if counterNumber == "" {
			counterNumber = domain.CounterOne
		}
	}
	if existingCounter != "" && existingCounter != counterNumber {
		return nil, fmt.Errorf("tiket ini terdaftar di %s", existingCounter)
	}

	if !completingIdentity && futureDate {
		return nil, fmt.Errorf("check-in baru bisa dilakukan pada tanggal kunjungan %s", visitDate.Format("02/01/2006"))
	}
	if !completingIdentity && (cutoffPassed || scheduleInactive) {
		moved, err := moveExpiredBooking(ctx, tx, bookingID, quotaID, doctorID, poliID, patientType, initials, nil)
		if err != nil {
			return nil, err
		}
		if err := tx.Commit(ctx); err != nil {
			return nil, err
		}
		return moved, nil
	}
	if !completingIdentity && time.Now().UnixMilli() < checkInOpensAt {
		return nil, fmt.Errorf("check-in pasien %s dibuka pukul %s WIB", patientType, time.UnixMilli(checkInOpensAt).In(wib).Format("15:04"))
	}

	if patientID == nil && identity == nil && scannedCode == "" {
		return nil, errors.New("lengkapi identitas atau pindai QR booking pasien")
	}
	if patientID == nil && identity != nil {
		name, nik, birthDate := strings.TrimSpace(identity.FullName), strings.TrimSpace(identity.NIK), strings.TrimSpace(identity.BirthDate)
		phone, address := strings.TrimSpace(identity.Phone), strings.TrimSpace(identity.Address)
		if !domain.ValidPatientBirthIdentity(nik, birthDate) || len(name) < 2 || len(name) > 150 ||
			(phone != "" && (len(phone) < 10 || len(phone) > 20)) || len(address) > 500 || (identity.Gender != "L" && identity.Gender != "P") {
			return nil, errors.New("periksa kembali nama, NIK, tanggal lahir, jenis kelamin, dan nomor telepon pasien")
		}
		patient, err := findOrRegisterBookingPatient(ctx, tx, categoryID, bookingPatient{
			Name: name, NIK: nik, BirthDate: birthDate, Gender: identity.Gender, Phone: phone, Address: address,
		}, true)
		var mismatch *patientIdentityMismatch
		if errors.As(err, &mismatch) {
			return nil, fmt.Errorf("NIK sudah terdaftar. Data berbeda dari Master Pasien (%s). Cocokkan identitas pasien sebelum melanjutkan", strings.Join(mismatch.fields, ", "))
		}
		if err != nil {
			return nil, err
		}
		if err := verifyCheckInMasterPatient(ctx, tx, bookingID, patient.ID); err != nil {
			return nil, err
		}
		start, end := practiceSessionBounds(inferSessionName(practiceStart))
		if err := ensureUniqueSessionBooking(ctx, tx, doctorID, visitDate.Format(time.DateOnly), start, end, nil, &patient.ID); err != nil {
			return nil, err
		}
		patientID = &patient.ID
	}
	if _, err := tx.Exec(ctx, `UPDATE bookings SET patient_id = $2, booking_status = 'CONFIRMED', updated_at = NOW() WHERE id = $1`, bookingID, patientID); err != nil {
		return nil, err
	}
	if completingIdentity {
		return nil, tx.Commit(ctx)
	}
	if _, err := tx.Exec(ctx, `UPDATE queues SET queue_status = 'CHECKED_IN', checked_in_at = NOW(), counter_number = $2, checked_in_by_user_id = (SELECT id FROM users WHERE uid = $3), updated_at = NOW() WHERE booking_id = $1 AND is_deleted = FALSE`, bookingID, counterNumber, officer.UID); err != nil {
		return nil, err
	}
	return nil, tx.Commit(ctx)
}
