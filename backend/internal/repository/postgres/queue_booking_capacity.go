package postgres

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
)

var ErrBookingDuplicate = errors.New("pasien sudah memiliki booking untuk jadwal dokter ini")

// The caller holds the doctor lock across the duplicate check and ticket write.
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

func reserveBookingQuota(ctx context.Context, tx pgx.Tx, scheduleID int64, patientType string) (id int64, categoryID int64, err error) {
	err = tx.QueryRow(ctx, `
		UPDATE schedule_quotas
		SET booked_count = booked_count + 1,
		    remaining_quota = total_quota - booked_count - 1, updated_at = NOW()
		WHERE schedule_id = $1 AND patient_type = $2 AND is_active AND NOT is_deleted
		  AND remaining_quota > 0 AND booked_count < total_quota
		RETURNING id, category_id`, scheduleID, patientType).Scan(&id, &categoryID)
	if errors.Is(err, pgx.ErrNoRows) {
		err = ErrQuotaFull
	}
	return id, categoryID, err
}

// The doctor lock serializes number allocation across all slots of the session.
func nextSessionQueueNumber(ctx context.Context, tx pgx.Tx, doctorID int64, visitDate, start, end, patientType string) (int, error) {
	startNumber := 1
	if patientType == "UMUM" {
		if err := tx.QueryRow(ctx, `
			SELECT 1 + COALESCE(SUM(sq.total_quota), 0)
			FROM schedules s JOIN schedule_quotas sq ON sq.schedule_id = s.id
			WHERE s.doctor_id = $1 AND s.practice_date = $2::date AND s.start_time >= $3::time AND s.start_time < $4::time
			  AND NOT s.is_deleted AND s.is_active AND NOT s.booking_closed
			  AND sq.patient_type = 'VIP' AND NOT sq.is_deleted AND sq.is_active
		`, doctorID, visitDate, start, end).Scan(&startNumber); err != nil {
			return 0, err
		}
	}
	rows, err := tx.Query(ctx, `
		SELECT q.queue_number FROM schedules s
		JOIN queues q ON q.schedule_id = s.id JOIN bookings b ON b.id = q.booking_id
		WHERE s.doctor_id = $1 AND s.practice_date = $2::date AND s.start_time >= $3::time AND s.start_time < $4::time
		  AND NOT q.is_deleted AND NOT b.is_deleted AND b.booking_status <> 'CANCELLED' AND q.queue_number >= $5
	`, doctorID, visitDate, start, end, startNumber)
	if err != nil {
		return 0, err
	}
	used, err := pgx.CollectRows(rows, pgx.RowTo[int])
	if err != nil {
		return 0, err
	}
	numbers := make(map[int]bool, len(used))
	for _, number := range used {
		numbers[number] = true
	}
	for numbers[startNumber] {
		startNumber++
	}
	return startNumber, nil
}
