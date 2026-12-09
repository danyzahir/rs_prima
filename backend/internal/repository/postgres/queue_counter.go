package postgres

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"rs-prima-backend/internal/domain"
)

var ErrCounterAssignment = errors.New("akun petugas tidak ditugaskan di loket ini")

const openCounterNumbers = `SELECT DISTINCT counter_number FROM users
	WHERE role = 'PETUGAS_LOKET' AND is_active AND NOT is_deleted AND counter_number IS NOT NULL
	ORDER BY counter_number`

const openDesksCTE = `WITH open_desks AS (SELECT ARRAY(` + openCounterNumbers + `) AS numbers) `

// Waiting tickets fall back to the open desk. A completed check-in keeps its recorded desk.
const effectiveWaitingCounter = `CASE
	WHEN b.booking_status = 'BOOKED' AND q.queue_status = 'WAITING'
	  AND cardinality(open_desks.numbers) = 1
	  AND NOT (COALESCE(q.counter_number, '') = ANY(open_desks.numbers))
	THEN open_desks.numbers[1] ELSE COALESCE(q.counter_number, '') END`

func counterForNewBooking(ctx context.Context, tx pgx.Tx, visitDate string) (string, error) {
	// Serialize desk selection across schedules for the same visit date.
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(237710, $1::date - DATE '2000-01-01')`, visitDate); err != nil {
		return "", err
	}
	var counter string
	err := tx.QueryRow(ctx, `
		WITH open_counters AS (
		    `+openCounterNumbers+`
		), waiting_counts AS (
		    SELECT q.counter_number, COUNT(*) AS waiting
		    FROM schedules s JOIN queues q ON q.schedule_id = s.id JOIN bookings b ON b.id = q.booking_id
		    WHERE s.practice_date = $1::date AND NOT s.is_deleted AND NOT q.is_deleted AND NOT b.is_deleted
		      AND q.queue_status = 'WAITING' AND b.booking_status = 'BOOKED'
		    GROUP BY q.counter_number
		)
		SELECT o.counter_number FROM open_counters o LEFT JOIN waiting_counts w USING (counter_number)
		ORDER BY COALESCE(w.waiting, 0), o.counter_number LIMIT 1`, visitDate).Scan(&counter)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.CounterOne, nil
	}
	return counter, err
}

func assignedOfficerCounter(ctx context.Context, tx pgx.Tx, officer *domain.AuthenticatedUser) (string, error) {
	if officer.Role == domain.RoleAdmin {
		return "", nil
	}
	var counter string
	err := tx.QueryRow(ctx, `
		SELECT COALESCE(counter_number, '') FROM users
		WHERE uid = $1 AND role = 'PETUGAS_LOKET' AND is_active AND NOT is_deleted FOR SHARE`, officer.UID).Scan(&counter)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && !domain.ValidCounterNumber(counter)) {
		return "", ErrCounterAssignment
	}
	return counter, err
}

func (r *QueueRepository) TransferBookingCounter(ctx context.Context, bookingUID, target string, officer *domain.AuthenticatedUser) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	assigned, err := assignedOfficerCounter(ctx, tx, officer)
	if err != nil {
		return err
	}
	var queueID int64
	var current, effective string
	err = tx.QueryRow(ctx, openDesksCTE+`
		SELECT q.id, COALESCE(q.counter_number, ''), `+effectiveWaitingCounter+`
		FROM bookings b JOIN queues q ON q.booking_id = b.id CROSS JOIN open_desks
		WHERE b.uid = $1 AND b.booking_status = 'BOOKED' AND q.queue_status = 'WAITING'
		  AND NOT b.is_deleted AND NOT q.is_deleted FOR UPDATE OF b, q`, bookingUID).Scan(&queueID, &current, &effective)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrQueueStatus
	}
	if err != nil {
		return err
	}
	if assigned != "" && effective != assigned {
		return ErrCounterAssignment
	}
	if target == current {
		return fmt.Errorf("tiket sudah berada di %s", target)
	}
	var activeOfficerID int64
	err = tx.QueryRow(ctx, `
		SELECT id FROM users WHERE counter_number = $1 AND role = 'PETUGAS_LOKET'
		  AND is_active AND NOT is_deleted LIMIT 1 FOR SHARE`, target).Scan(&activeOfficerID)
	if errors.Is(err, pgx.ErrNoRows) {
		return fmt.Errorf("%s belum memiliki petugas aktif", target)
	}
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE queues SET counter_number = $1, updated_at = NOW() WHERE id = $2`, target, queueID); err != nil {
		return err
	}
	return tx.Commit(ctx)
}
