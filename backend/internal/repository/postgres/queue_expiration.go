package postgres

import "context"

const practiceEndsAtJakarta = `(s.practice_date + s.end_time)`
const practiceEndsAtMillis = `(EXTRACT(EPOCH FROM (` + practiceEndsAtJakarta + ` AT TIME ZONE 'Asia/Jakarta')) * 1000)::bigint`

// CancelEndedQueueBookings closes checked-in visits still pending when practice ends.
func (r *QueueRepository) CancelEndedQueueBookings(ctx context.Context) error {
	const query = `
		WITH expired AS (
			SELECT b.id AS booking_id, q.id AS queue_id
			FROM bookings b
			JOIN queues q ON q.booking_id = b.id AND NOT q.is_deleted
			JOIN schedules s ON s.id = q.schedule_id
			WHERE NOT b.is_deleted AND b.booking_status = 'CONFIRMED'
			  AND q.queue_status IN ('CHECKED_IN', 'CALLED')
			  AND s.practice_date <= (statement_timestamp() AT TIME ZONE 'Asia/Jakarta')::date
			  AND ` + practiceEndsAtJakarta + ` <= (statement_timestamp() AT TIME ZONE 'Asia/Jakarta')
			FOR UPDATE OF b, q SKIP LOCKED
			FOR SHARE OF s SKIP LOCKED
		), skipped AS (
			UPDATE queues q SET queue_status = 'SKIPPED', updated_at = NOW()
			FROM expired e WHERE q.id = e.queue_id
			RETURNING e.booking_id
		), cancelled AS (
			UPDATE bookings b SET booking_status = 'CANCELLED',
			    cancellation_reason = 'Sesi praktik sudah berakhir.', updated_at = NOW()
			FROM skipped q WHERE b.id = q.booking_id
			RETURNING b.quota_id
		), released AS (
			SELECT quota_id, COUNT(*)::int AS count FROM cancelled GROUP BY quota_id
		)
		UPDATE schedule_quotas sq
		SET booked_count = GREATEST(sq.booked_count - r.count, 0),
		    remaining_quota = GREATEST(sq.total_quota - GREATEST(sq.booked_count - r.count, 0), 0),
		    updated_at = NOW()
		FROM released r WHERE sq.id = r.quota_id`
	_, err := r.pool.Exec(ctx, query)
	return err
}
