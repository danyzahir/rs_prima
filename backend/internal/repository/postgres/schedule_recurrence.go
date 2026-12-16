package postgres

import (
	"context"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// applyWeeklyRules runs while the common doctor row is locked by the schedule save.
func applyWeeklyRules(ctx context.Context, tx pgx.Tx, items []AdminScheduleDTO) error {
	if len(items) == 0 {
		return nil
	}
	uids := make([]string, len(items))
	for i, item := range items {
		uids[i] = item.ID
	}
	// A doctor has one pattern per weekday and start time. If the same weekday is
	// selected in two weeks, start the pattern on the earlier selected date.
	if _, err := tx.Exec(ctx, `
		DELETE FROM weekly_schedule_rules r USING schedules source, schedules selected
		WHERE source.id = r.source_schedule_id AND selected.uid = ANY($1)
		  AND source.doctor_id = selected.doctor_id
		  AND (source.id = selected.id OR (r.pattern_start = selected.start_time
		    AND EXTRACT(ISODOW FROM r.pattern_date) = EXTRACT(ISODOW FROM selected.practice_date)))`, uids,
	); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO weekly_schedule_rules (source_schedule_id, umum_total, vip_total, pattern_date, pattern_start, pattern_end, booking_cutoff_time, checkin_cutoff_time)
		SELECT DISTINCT ON (EXTRACT(ISODOW FROM practice_date), start_time) id, $2, $3, practice_date, start_time, end_time, booking_cutoff_time, checkin_cutoff_time
		FROM schedules WHERE uid = ANY($1)
		ORDER BY EXTRACT(ISODOW FROM practice_date), start_time, practice_date, id`,
		uids, items[0].UMUMTotal, items[0].VIPTotal,
	); err != nil {
		return err
	}
	var doctorID int64
	if err := tx.QueryRow(ctx, `SELECT doctor_id FROM schedules WHERE uid=$1`, items[0].ID).Scan(&doctorID); err != nil {
		return err
	}
	return fillWeeklySlotsHorizon(ctx, tx, "", 27, []int64{doctorID})
}

func retireWeeklyDates(ctx context.Context, tx pgx.Tx, doctorID int64, startHM string, isoDay int, firstDate string) error {
	// Close new bookings without losing the schedule that existing tickets refer to.
	_, err := tx.Exec(ctx, `
		WITH retired AS (
			DELETE FROM weekly_schedule_rules r USING schedules source
			WHERE r.source_schedule_id = source.id AND source.doctor_id = $1
			  AND r.pattern_start = $2::time AND EXTRACT(ISODOW FROM r.pattern_date) = $3
			RETURNING r.pattern_date, r.source_schedule_id
		)
		UPDATE schedules s SET booking_closed = TRUE, updated_at = NOW()
		WHERE s.doctor_id = $1 AND s.start_time = $2::time AND NOT s.is_deleted
		  AND s.practice_date >= $4::date AND EXTRACT(ISODOW FROM s.practice_date) = $3
		  AND EXISTS (SELECT 1 FROM retired WHERE s.practice_date >= retired.pattern_date
		    AND (s.id = retired.source_schedule_id OR s.weekly_generated))`,
		doctorID, startHM, isoDay, firstDate)
	return err
}

// RefreshWeeklySchedules keeps upcoming slots available as the booking window rolls forward.
func (r *AdminRepository) RefreshWeeklySchedules(ctx context.Context) error {
	return r.ensureWeeklySchedules(ctx, 27)
}

// EnsureWeeklySchedulesUntil materializes recurring weekly slots up through untilDate (capped at 180 days).
func (r *AdminRepository) EnsureWeeklySchedulesUntil(ctx context.Context, untilDate string) error {
	horizon := 27
	if clean := strings.TrimSpace(untilDate); clean != "" {
		if target, err := time.Parse(time.DateOnly, clean); err == nil {
			nowWIB := time.Now().In(wib)
			today := time.Date(nowWIB.Year(), nowWIB.Month(), nowWIB.Day(), 0, 0, 0, 0, time.UTC)
			if diff := int(target.Sub(today).Hours() / 24); diff > horizon {
				horizon = min(diff, 180)
			}
		}
	}
	return r.ensureWeeklySchedules(ctx, horizon)
}

func (r *AdminRepository) ensureWeeklySchedules(ctx context.Context, horizonDays int) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	// Use the same lock as single and multiple date saves before checking for existing slots.
	rows, err := tx.Query(ctx, `
		SELECT d.id FROM doctors d
		WHERE EXISTS (
			SELECT 1 FROM schedules s JOIN weekly_schedule_rules r ON r.source_schedule_id=s.id
			WHERE s.doctor_id=d.id
		) ORDER BY d.id FOR UPDATE`)
	if err != nil {
		return err
	}
	doctors, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return err
	}
	if err := fillWeeklySlotsHorizon(ctx, tx, "", horizonDays, doctors); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func fillWeeklySlots(ctx context.Context, tx pgx.Tx, today string, doctorIDs []int64) error {
	return fillWeeklySlotsHorizon(ctx, tx, today, 13, doctorIDs)
}

func fillWeeklySlotsHorizon(ctx context.Context, tx pgx.Tx, today string, horizonDays int, doctorIDs []int64) error {
	if len(doctorIDs) == 0 {
		return nil
	}
	if horizonDays < 13 {
		horizonDays = 13
	}
	umumID, vipID, err := scheduleCategoryIDs(ctx, tx)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `
		WITH current_day AS (
			SELECT COALESCE(NULLIF($1, '')::date, (NOW() AT TIME ZONE 'Asia/Jakarta')::date) AS today
		), candidates AS (
			SELECT DISTINCT ON (s.doctor_id, day.practice_date, rule.pattern_start)
			       s.doctor_id, s.polyclinic_id, day.practice_date, rule.pattern_start AS start_time, rule.pattern_end AS end_time,
			       rule.umum_total, rule.vip_total, rule.booking_cutoff_time, rule.checkin_cutoff_time
			FROM weekly_schedule_rules rule
			JOIN schedules s ON s.id=rule.source_schedule_id
			JOIN doctors d ON d.id=s.doctor_id
			JOIN polyclinics p ON p.id=s.polyclinic_id
			CROSS JOIN current_day w
			CROSS JOIN LATERAL (
				SELECT w.today + offset_days.value AS practice_date
				FROM generate_series(0, $5::int) AS offset_days(value)
				WHERE w.today + offset_days.value >= rule.pattern_date+7 AND (w.today + offset_days.value - rule.pattern_date) % 7 = 0
				UNION ALL
				SELECT rule.pattern_date+7 WHERE rule.pattern_date+7 > w.today+$5::int
			) day
			WHERE s.doctor_id=ANY($2::bigint[])
			  AND NOT s.is_deleted AND d.is_active AND NOT d.is_deleted AND d.polyclinic_id = s.polyclinic_id
			  AND p.is_active AND NOT p.is_deleted AND EXTRACT(ISODOW FROM rule.pattern_date) <> 7
			  AND rule.pattern_end > rule.pattern_start
			  AND NOT EXISTS (
				SELECT 1 FROM schedules existing
				WHERE existing.doctor_id=s.doctor_id AND existing.practice_date=day.practice_date
				  AND existing.start_time < rule.pattern_end AND existing.end_time > rule.pattern_start AND NOT existing.is_deleted
				  AND (NOT existing.booking_closed OR EXISTS (
				      SELECT 1 FROM bookings b WHERE b.schedule_id=existing.id AND NOT b.is_deleted
				        AND b.booking_status <> 'CANCELLED'
				  ))
			  )
			ORDER BY s.doctor_id, day.practice_date, rule.pattern_start, rule.pattern_date DESC, s.id DESC
		), inserted AS (
			INSERT INTO schedules (uid, doctor_id, polyclinic_id, practice_date, start_time, end_time, weekly_generated, booking_cutoff_time, checkin_cutoff_time)
			SELECT gen_random_uuid()::text, doctor_id, polyclinic_id, practice_date, start_time, end_time, TRUE, booking_cutoff_time, checkin_cutoff_time FROM candidates
			RETURNING id, doctor_id, practice_date, start_time
		)
		INSERT INTO schedule_quotas (uid, schedule_id, category_id, patient_type, total_quota, remaining_quota)
		SELECT gen_random_uuid()::text, s.id, quota.category_id, quota.code, quota.total, quota.total
		FROM inserted s JOIN candidates c USING(doctor_id, practice_date, start_time)
		CROSS JOIN LATERAL (VALUES ('UMUM',$3::bigint,c.umum_total), ('VIP',$4::bigint,c.vip_total))
			quota(code,category_id,total)`, today, doctorIDs, umumID, vipID, horizonDays)
	return err
}
