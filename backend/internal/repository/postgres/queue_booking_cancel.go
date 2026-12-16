package postgres

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"

	"rs-prima-backend/internal/domain"
)

func (r *QueueRepository) CancelBooking(ctx context.Context, bookingUID, reason string, user *domain.AuthenticatedUser) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	var assigned string
	if user.Role == domain.RolePetugasLoket {
		assigned, err = assignedOfficerCounter(ctx, tx, user)
		if err != nil {
			return err
		}
	}

	var bookingID, quotaID int64
	var counter string
	err = tx.QueryRow(ctx, openDesksCTE+`
		SELECT b.id, b.quota_id, `+effectiveWaitingCounter+`
		FROM bookings b JOIN queues q ON q.booking_id = b.id AND NOT q.is_deleted CROSS JOIN open_desks
		WHERE b.uid = $1 AND NOT b.is_deleted AND b.booking_status = 'BOOKED'
		  AND (NOT $2 OR b.booked_by_patient_user_id = (SELECT id FROM users WHERE uid = $3))
		FOR UPDATE OF b, q`, bookingUID, user.Role == domain.RoleUser, user.UID).Scan(&bookingID, &quotaID, &counter)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrQueueStatus
	}
	if err != nil {
		return err
	}
	if assigned != "" && counter != "" && assigned != counter {
		return ErrCounterAssignment
	}
	if _, err := tx.Exec(ctx, `UPDATE bookings SET booking_status = 'CANCELLED', cancellation_reason = $2, updated_at = NOW() WHERE id = $1`, bookingID, reason); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE queues SET queue_status = 'SKIPPED', updated_at = NOW() WHERE booking_id = $1 AND is_deleted = FALSE`, bookingID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE schedule_quotas SET booked_count = GREATEST(booked_count - 1, 0), remaining_quota = GREATEST(total_quota - GREATEST(booked_count - 1, 0), 0), updated_at = NOW() WHERE id = $1`, quotaID); err != nil {
		return err
	}
	return tx.Commit(ctx)
}
