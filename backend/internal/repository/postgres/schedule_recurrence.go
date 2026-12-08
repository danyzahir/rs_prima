package postgres

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// WeeklyPatternRequest configures a doctor's weekly Mon-Sat schedule for one session.
type WeeklyPatternRequest struct {
	DoctorInitials  string `json:"doctorInitials"`
	PolyclinicName  string `json:"polyclinicName"`
	SessionName     string `json:"sessionName"`
	TimeRange       string `json:"timeRange"`
	WeekStart       string `json:"weekStart"`
	Weekdays        []int  `json:"weekdays"`
	UMUMTotal       int    `json:"umumTotal"`
	VIPTotal        int    `json:"vipTotal"`
	RepeatWeekly    bool   `json:"repeatWeekly"`
	ReplaceExisting bool   `json:"replaceExisting"`
}

// applyWeeklyRules runs while the common doctor row is locked by the schedule save.
func applyWeeklyRules(ctx context.Context, tx pgx.Tx, items []AdminScheduleDTO, active bool) error {
	if len(items) == 0 {
		return nil
	}
	uids := make([]string, len(items))
	for i, item := range items {
		uids[i] = item.ID
	}
	if !active {
		_, err := tx.Exec(ctx, `
			DELETE FROM weekly_schedule_rules r USING schedules source, schedules selected
			WHERE source.id = r.source_schedule_id AND selected.uid = ANY($1)
			  AND source.doctor_id = selected.doctor_id AND source.start_time = selected.start_time
			  AND EXTRACT(ISODOW FROM source.practice_date) = EXTRACT(ISODOW FROM selected.practice_date)`, uids)
		return err
	}

	// A doctor has one pattern per weekday and start time. If the same weekday is
	// selected in two weeks, start the pattern on the earlier selected date.
	if _, err := tx.Exec(ctx, `
		DELETE FROM weekly_schedule_rules r USING schedules source, schedules selected
		WHERE source.id = r.source_schedule_id AND selected.uid = ANY($1)
		  AND source.doctor_id = selected.doctor_id AND source.start_time = selected.start_time
		  AND EXTRACT(ISODOW FROM source.practice_date) = EXTRACT(ISODOW FROM selected.practice_date)`, uids,
	); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO weekly_schedule_rules (source_schedule_id, umum_total, vip_total)
		SELECT DISTINCT ON (EXTRACT(ISODOW FROM practice_date), start_time) id, $2, $3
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
			SELECT DISTINCT ON (s.doctor_id, day.practice_date, s.start_time)
			       s.doctor_id, s.polyclinic_id, day.practice_date, s.start_time, s.end_time,
			       rule.umum_total, rule.vip_total
			FROM weekly_schedule_rules rule
			JOIN schedules s ON s.id=rule.source_schedule_id
			JOIN doctors d ON d.id=s.doctor_id
			JOIN polyclinics p ON p.id=s.polyclinic_id
			CROSS JOIN current_day w
			CROSS JOIN LATERAL (
				SELECT w.today + offset_days.value AS practice_date
				FROM generate_series(0, $5::int) AS offset_days(value)
				WHERE w.today + offset_days.value >= s.practice_date+7 AND (w.today + offset_days.value - s.practice_date) % 7 = 0
				UNION ALL
				SELECT s.practice_date+7 WHERE s.practice_date+7 > w.today+$5::int
			) day
			WHERE s.doctor_id=ANY($2::bigint[])
			  AND s.is_active AND NOT s.is_deleted AND d.is_active AND NOT d.is_deleted
			  AND p.is_active AND NOT p.is_deleted AND EXTRACT(ISODOW FROM s.practice_date) <> 7
			  AND NOT EXISTS (
				SELECT 1 FROM schedules existing
				WHERE existing.doctor_id=s.doctor_id AND existing.practice_date=day.practice_date
				  AND existing.start_time=s.start_time AND NOT existing.is_deleted
			  )
			ORDER BY s.doctor_id, day.practice_date, s.start_time, s.practice_date DESC, s.id DESC
		), inserted AS (
			INSERT INTO schedules (uid, doctor_id, polyclinic_id, practice_date, start_time, end_time)
			SELECT gen_random_uuid()::text, doctor_id, polyclinic_id, practice_date, start_time, end_time FROM candidates
			RETURNING id, doctor_id, practice_date, start_time
		)
		INSERT INTO schedule_quotas (uid, schedule_id, category_id, patient_type, total_quota, remaining_quota)
		SELECT gen_random_uuid()::text, s.id, quota.category_id, quota.code, quota.total, quota.total
		FROM inserted s JOIN candidates c USING(doctor_id, practice_date, start_time)
		CROSS JOIN LATERAL (VALUES ('UMUM',$3::bigint,c.umum_total), ('VIP',$4::bigint,c.vip_total))
			quota(code,category_id,total)`, today, doctorIDs, umumID, vipID, horizonDays)
	return err
}

// SaveWeeklyPattern adds selected dates, or replaces the pattern when explicitly editing it.
func (r *AdminRepository) SaveWeeklyPattern(ctx context.Context, req WeeklyPatternRequest) ([]AdminScheduleDTO, error) {
	if req.UMUMTotal < 0 || req.UMUMTotal > 100 || req.VIPTotal < 0 || req.VIPTotal > 50 {
		return nil, fmt.Errorf("kuota UMUM harus 0–100 dan kuota VIP 0–50")
	}
	anchor, err := time.Parse(time.DateOnly, strings.TrimSpace(req.WeekStart))
	if err != nil {
		return nil, fmt.Errorf("minggu praktik tidak valid")
	}
	isoOffset := (int(anchor.Weekday()) + 6) % 7 // Monday = 0 .. Sunday = 6
	monday := anchor.AddDate(0, 0, -isoOffset)

	selected := make(map[int]bool, len(req.Weekdays))
	for _, wd := range req.Weekdays {
		if wd == 7 || wd == 0 {
			return nil, errSundayPractice
		}
		if wd < 1 || wd > 6 {
			return nil, fmt.Errorf("hari praktik harus Senin sampai Sabtu")
		}
		selected[wd] = true
	}
	if len(selected) == 0 && !req.ReplaceExisting {
		return nil, fmt.Errorf("pilih setidaknya satu hari praktik")
	}

	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	var doctorID, poliID int64
	var doctorActive bool
	var base AdminScheduleDTO
	if err := tx.QueryRow(ctx, `
		SELECT d.id, COALESCE(d.polyclinic_id, 0), d.is_active, d.initials, d.full_name, d.specialization
		FROM doctors d
		WHERE UPPER(d.initials) = UPPER($1) AND d.is_deleted = FALSE
		LIMIT 1 FOR UPDATE`, strings.TrimSpace(req.DoctorInitials),
	).Scan(&doctorID, &poliID, &doctorActive, &base.DoctorInitials, &base.DoctorName, &base.Specialization); err != nil {
		return nil, fmt.Errorf("dokter tidak ditemukan")
	}
	if !doctorActive {
		return nil, fmt.Errorf("dokter sedang nonaktif dan tidak dapat dijadwalkan")
	}
	if strings.TrimSpace(req.PolyclinicName) != "" {
		var pActive bool
		if err := tx.QueryRow(ctx, `SELECT id, is_active FROM polyclinics WHERE LOWER(name) = LOWER($1) AND is_deleted = FALSE LIMIT 1`, strings.TrimSpace(req.PolyclinicName)).Scan(&poliID, &pActive); err == nil && !pActive {
			return nil, fmt.Errorf("poliklinik %q sedang nonaktif", req.PolyclinicName)
		}
	}
	if poliID == 0 {
		return nil, fmt.Errorf("poliklinik aktif belum tersedia untuk dokter ini")
	}
	var poliActive bool
	if err := tx.QueryRow(ctx, `SELECT name, room_number, is_active FROM polyclinics WHERE id = $1 AND is_deleted = FALSE`, poliID).Scan(&base.PolyclinicName, &base.RoomShort, &poliActive); err != nil || !poliActive {
		return nil, fmt.Errorf("poliklinik dokter sedang nonaktif")
	}

	startHM, endHM := parseTimeRange(req.TimeRange, req.SessionName)
	umumCatID, vipCatID, err := scheduleCategoryIDs(ctx, tx)
	if err != nil {
		return nil, err
	}

	base.SessionName = inferSessionName(startHM)
	base.TimeRange = fmt.Sprintf("%s - %s WIB", startHM, endHM)
	base.UMUMTotal = req.UMUMTotal
	base.VIPTotal = req.VIPTotal
	base.IsActive = true
	base.RepeatWeekly = req.RepeatWeekly

	saved := make([]AdminScheduleDTO, 0, len(selected))
	for isoDay := 1; isoDay <= 6; isoDay++ {
		dateStr := monday.AddDate(0, 0, isoDay-1).Format(time.DateOnly)
		if !req.ReplaceExisting {
			if selected[isoDay] {
				item := base
				item.PracticeDate = dateStr
				if err := insertScheduleWithQuotas(ctx, tx, &item, doctorID, poliID, umumCatID, vipCatID, startHM, endHM); err != nil {
					return nil, err
				}
				saved = append(saved, item)
			}
			continue
		}
		if selected[isoDay] {
			var existingUID string
			err := tx.QueryRow(ctx, `
				SELECT uid FROM schedules
				WHERE doctor_id = $1 AND practice_date = $2::date AND start_time = $3::time AND is_deleted = FALSE
				LIMIT 1 FOR UPDATE`, doctorID, dateStr, startHM).Scan(&existingUID)
			item := base
			item.PracticeDate = dateStr
			if err == nil && existingUID != "" {
				updated, uErr := updateSchedule(ctx, tx, existingUID, item, doctorID)
				if uErr != nil {
					return nil, uErr
				}
				saved = append(saved, *updated)
			} else if err == pgx.ErrNoRows {
				if iErr := insertScheduleWithQuotas(ctx, tx, &item, doctorID, poliID, umumCatID, vipCatID, startHM, endHM); iErr != nil {
					return nil, iErr
				}
				saved = append(saved, item)
			} else if err != nil {
				return nil, err
			}
			continue
		}

		// Remove weekly rule for unselected weekday + session.
		if _, err := tx.Exec(ctx, `
			DELETE FROM weekly_schedule_rules r USING schedules s
			WHERE r.source_schedule_id = s.id
			  AND s.doctor_id = $1 AND s.start_time = $2::time
			  AND EXTRACT(ISODOW FROM s.practice_date) = $3`, doctorID, startHM, isoDay); err != nil {
			return nil, err
		}
		// Soft-delete unbooked slot in this week (and future unbooked slots if recurring was removed).
		if _, err := tx.Exec(ctx, `
			UPDATE schedules s
			SET is_deleted = TRUE, is_active = FALSE, updated_at = NOW()
			WHERE s.doctor_id = $1
			  AND s.start_time = $2::time
			  AND s.practice_date >= $3::date
			  AND EXTRACT(ISODOW FROM s.practice_date) = $4
			  AND s.is_deleted = FALSE
			  AND NOT EXISTS (
				SELECT 1 FROM bookings b
				WHERE b.schedule_id = s.id AND NOT b.is_deleted AND b.booking_status <> 'CANCELLED'
			  )
			  AND NOT EXISTS (
				SELECT 1 FROM schedule_quotas sq
				WHERE sq.schedule_id = s.id AND NOT sq.is_deleted AND sq.booked_count > 0
			  )`, doctorID, startHM, dateStr, isoDay); err != nil {
			return nil, err
		}
	}

	if len(saved) > 0 && (req.RepeatWeekly || req.ReplaceExisting) {
		if !req.ReplaceExisting {
			var alreadyRecurring bool
			if err := tx.QueryRow(ctx, `
				SELECT EXISTS (
					SELECT 1 FROM weekly_schedule_rules r JOIN schedules s ON s.id = r.source_schedule_id
					WHERE s.doctor_id = $1 AND s.start_time = $2::time AND s.is_active AND NOT s.is_deleted
					  AND EXTRACT(ISODOW FROM s.practice_date)::int = ANY($3::int[])
				)`, doctorID, startHM, req.Weekdays).Scan(&alreadyRecurring); err != nil {
				return nil, err
			}
			if alreadyRecurring {
				return nil, fmt.Errorf("%w sebagai pola mingguan untuk dokter ini pada hari yang sama pukul %s WIB. Buka jadwal yang ada untuk mengubahnya.", ErrScheduleConflict, startHM)
			}
		}
		if err := applyWeeklyRules(ctx, tx, saved, req.RepeatWeekly); err != nil {
			return nil, err
		}
		if req.RepeatWeekly && req.ReplaceExisting {
			selectedDays := make([]int, 0, len(selected))
			for wd := range selected {
				selectedDays = append(selectedDays, wd)
			}
			weekEnd := monday.AddDate(0, 0, 6).Format(time.DateOnly)
			// Sync quotas on already-generated future unbooked slots for these recurring weekdays.
			if _, err := tx.Exec(ctx, `
				UPDATE schedule_quotas sq
				SET total_quota = CASE WHEN sq.patient_type = 'UMUM' THEN $1::int ELSE $2::int END,
				    remaining_quota = GREATEST((CASE WHEN sq.patient_type = 'UMUM' THEN $1::int ELSE $2::int END) - sq.booked_count, 0),
				    updated_at = NOW()
				FROM schedules s
				WHERE sq.schedule_id = s.id AND sq.is_deleted = FALSE
				  AND s.doctor_id = $3 AND s.start_time = $4::time
				  AND s.practice_date > $5::date AND s.is_deleted = FALSE
				  AND EXTRACT(ISODOW FROM s.practice_date)::int = ANY($6::int[])`,
				req.UMUMTotal, req.VIPTotal, doctorID, startHM, weekEnd, selectedDays); err != nil {
				return nil, err
			}
		}
		if req.RepeatWeekly {
			nowWIB := time.Now().In(wib)
			todayUTC := time.Date(nowWIB.Year(), nowWIB.Month(), nowWIB.Day(), 0, 0, 0, 0, time.UTC)
			targetHorizon := max(27, int(monday.AddDate(0, 0, 20).Sub(todayUTC).Hours()/24))
			if err := fillWeeklySlotsHorizon(ctx, tx, "", min(targetHorizon, 180), []int64{doctorID}); err != nil {
				return nil, err
			}
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return saved, nil
}
