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
	DoctorInitials    string `json:"doctorInitials"`
	PolyclinicName    string `json:"polyclinicName"`
	SessionName       string `json:"sessionName"`
	TimeRange         string `json:"timeRange"`
	BookingCutoffTime string `json:"bookingCutoffTime"`
	CheckInCutoffTime string `json:"checkInCutoffTime"`
	WeekStart         string `json:"weekStart"`
	Weekdays          []int  `json:"weekdays"`
	UMUMTotal         int    `json:"umumTotal"`
	VIPTotal          int    `json:"vipTotal"`
	RepeatWeekly      bool   `json:"repeatWeekly"`
	ReplaceExisting   bool   `json:"replaceExisting"`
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
	base.PolyclinicName, base.RoomShort, err = findPracticeClinic(ctx, tx, poliID, req.PolyclinicName)
	if err != nil {
		return nil, err
	}

	startHM, endHM, err := parseTimeRange(req.TimeRange, req.SessionName)
	if err != nil {
		return nil, err
	}
	umumCatID, vipCatID, err := scheduleCategoryIDs(ctx, tx)
	if err != nil {
		return nil, err
	}

	base.SessionName = inferSessionName(startHM)
	base.TimeRange = fmt.Sprintf("%s - %s WIB", startHM, endHM)
	base.BookingCutoffTime = req.BookingCutoffTime
	base.CheckInCutoffTime = req.CheckInCutoffTime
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
				ORDER BY booking_closed, id DESC LIMIT 1 FOR UPDATE`, doctorID, dateStr, startHM).Scan(&existingUID)
			item := base
			item.PracticeDate = dateStr
			if err == nil && existingUID != "" {
				updated, uErr := updateSchedule(ctx, tx, existingUID, item, doctorID)
				if uErr != nil {
					return nil, uErr
				}
				if updated.BookingClosed {
					if _, err := tx.Exec(ctx, `UPDATE schedules SET booking_closed = FALSE WHERE uid = $1`, existingUID); err != nil {
						return nil, err
					}
					updated.BookingClosed = false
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
			if !req.RepeatWeekly {
				firstFuture := monday.AddDate(0, 0, isoDay+6).Format(time.DateOnly)
				if err := retireWeeklyDates(ctx, tx, doctorID, startHM, isoDay, firstFuture); err != nil {
					return nil, err
				}
			}
			continue
		}

		if err := retireWeeklyDates(ctx, tx, doctorID, startHM, isoDay, dateStr); err != nil {
			return nil, err
		}
	}

	if len(saved) > 0 && req.RepeatWeekly {
		if !req.ReplaceExisting {
			var alreadyRecurring bool
			if err := tx.QueryRow(ctx, `
				SELECT EXISTS (
					SELECT 1 FROM weekly_schedule_rules r JOIN schedules s ON s.id = r.source_schedule_id
					WHERE s.doctor_id = $1 AND r.pattern_start = $2::time AND NOT s.is_deleted
					  AND EXTRACT(ISODOW FROM r.pattern_date)::int = ANY($3::int[])
				)`, doctorID, startHM, req.Weekdays).Scan(&alreadyRecurring); err != nil {
				return nil, err
			}
			if alreadyRecurring {
				return nil, fmt.Errorf("%w sebagai pola mingguan untuk dokter ini pada hari yang sama pukul %s WIB. Buka jadwal yang ada untuk mengubahnya.", ErrScheduleConflict, startHM)
			}
		}
		if err := applyWeeklyRules(ctx, tx, saved); err != nil {
			return nil, err
		}
		if req.ReplaceExisting {
			selectedDays := make([]int, 0, len(selected))
			for wd := range selected {
				selectedDays = append(selectedDays, wd)
			}
			weekEnd := monday.AddDate(0, 0, 6).Format(time.DateOnly)
			var overbooked int
			if err := tx.QueryRow(ctx, `
				WITH upcoming AS (
					UPDATE schedules s SET booking_closed = FALSE,
					    booking_cutoff_time = CASE WHEN $7::text = '' THEN s.booking_cutoff_time ELSE LEAST($7::text::time, s.end_time) END,
					    checkin_cutoff_time = CASE WHEN $8::text = '' THEN s.checkin_cutoff_time ELSE LEAST($8::text::time, s.end_time) END
					WHERE s.doctor_id = $3 AND s.start_time = $4::time AND s.practice_date > $5::date AND NOT s.is_deleted AND s.weekly_generated
					  AND EXTRACT(ISODOW FROM s.practice_date)::int = ANY($6::int[])
					  AND (NOT s.booking_closed OR `+scheduleHasBookings+`)
					RETURNING s.id
				), quotas AS (
				UPDATE schedule_quotas sq
				SET total_quota = CASE WHEN sq.patient_type = 'UMUM' THEN $1::int ELSE $2::int END,
				    remaining_quota = GREATEST((CASE WHEN sq.patient_type = 'UMUM' THEN $1::int ELSE $2::int END) - sq.booked_count, 0),
				    updated_at = NOW()
				FROM upcoming s
				WHERE sq.schedule_id = s.id AND NOT sq.is_deleted
				RETURNING sq.booked_count, sq.total_quota
				)
				SELECT COUNT(*) FROM quotas WHERE booked_count > total_quota`,
				req.UMUMTotal, req.VIPTotal, doctorID, startHM, weekEnd, selectedDays, req.BookingCutoffTime, req.CheckInCutoffTime).Scan(&overbooked); err != nil {
				return nil, err
			}
			if overbooked > 0 {
				return nil, errQuotaBelowBookings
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
