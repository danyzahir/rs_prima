package postgres

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"time"
)

func (r *AdminRepository) CreateScheduleRange(ctx context.Context, req AdminScheduleDTO, endDate string) ([]AdminScheduleDTO, error) {
	start, startErr := time.Parse(time.DateOnly, strings.TrimSpace(req.PracticeDate))
	end, endErr := time.Parse(time.DateOnly, strings.TrimSpace(endDate))
	if startErr != nil || endErr != nil || end.Before(start) || end.After(start.AddDate(0, 0, 6)) {
		return nil, fmt.Errorf("periode jadwal harus antara satu dan tujuh hari")
	}
	dates := make([]string, 0, 7)
	for date := start; !date.After(end); date = date.AddDate(0, 0, 1) {
		if date.Weekday() != time.Sunday {
			dates = append(dates, date.Format(time.DateOnly))
		}
	}
	if len(dates) == 0 {
		return nil, errSundayPractice
	}
	return r.createSchedules(ctx, req, dates)
}

// SaveScheduleDates applies one doctor's session and quota to the selected dates.
func (r *AdminRepository) SaveScheduleDates(ctx context.Context, uid string, req AdminScheduleDTO, selected []string) ([]AdminScheduleDTO, error) {
	if len(selected) == 0 {
		return nil, fmt.Errorf("pilih setidaknya satu tanggal praktik")
	}
	if req.UMUMTotal < 0 || req.UMUMTotal > 100 || req.VIPTotal < 0 || req.VIPTotal > 50 {
		return nil, fmt.Errorf("kuota UMUM harus 0–100 dan kuota VIP 0–50")
	}
	dates := make([]string, 0, len(selected))
	seen := make(map[string]bool, len(selected))
	for _, raw := range selected {
		date, err := practiceDateForAdmin(raw)
		if err != nil {
			return nil, err
		}
		if !seen[date] {
			seen[date] = true
			dates = append(dates, date)
		}
	}
	slices.Sort(dates)
	req.UMUMBooked, req.VIPBooked = 0, 0
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	if uid == "" {
		items, err := createSchedulesInTx(ctx, tx, req, dates)
		if err != nil {
			return nil, err
		}
		if req.RepeatWeekly {
			if err := applyWeeklyRules(ctx, tx, items); err != nil {
				return nil, err
			}
		}
		if err := tx.Commit(ctx); err != nil {
			return nil, err
		}
		return items, nil
	}

	var scheduleID, doctorID, poliID int64
	if err := tx.QueryRow(ctx, `
		SELECT s.id, d.id, p.id, d.initials, d.full_name, d.specialization, p.name, p.room_number
		FROM schedules s JOIN doctors d ON d.id=s.doctor_id JOIN polyclinics p ON p.id=s.polyclinic_id
		WHERE s.uid=$1 AND NOT s.is_deleted FOR UPDATE OF d`, uid,
	).Scan(&scheduleID, &doctorID, &poliID, &req.DoctorInitials, &req.DoctorName, &req.Specialization, &req.PolyclinicName, &req.RoomShort); err != nil {
		return nil, err
	}
	var originalDate string
	if err := tx.QueryRow(ctx, `SELECT practice_date::text FROM schedules WHERE id=$1 FOR UPDATE`, scheduleID).Scan(&originalDate); err != nil {
		return nil, err
	}
	dateToUpdate := originalDate
	if !seen[originalDate] {
		var booked bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM bookings WHERE schedule_id=$1 AND NOT is_deleted AND booking_status<>'CANCELLED')`, scheduleID).Scan(&booked); err != nil {
			return nil, err
		}
		if booked {
			// An omitted booked slot stays in place. Save the selection as additional slots.
			dateToUpdate = ""
		} else {
			dateToUpdate = dates[0]
		}
	}
	items := make([]AdminScheduleDTO, 0, len(dates))
	if dateToUpdate != "" {
		req.PracticeDate = dateToUpdate
		updated, err := updateSchedule(ctx, tx, uid, req, doctorID)
		if err != nil {
			return nil, err
		}
		items = append(items, *updated)
	}
	if len(dates) > len(items) {
		umumCatID, vipCatID, err := scheduleCategoryIDs(ctx, tx)
		if err != nil {
			return nil, err
		}
		startHM, endHM, err := parseTimeRange(req.TimeRange, req.SessionName)
		if err != nil {
			return nil, err
		}
		for _, date := range dates {
			if date == dateToUpdate {
				continue
			}
			item := req
			item.PracticeDate = date
			if err := insertScheduleWithQuotas(ctx, tx, &item, doctorID, poliID, umumCatID, vipCatID, startHM, endHM); err != nil {
				return nil, err
			}
			items = append(items, item)
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return items, nil
}

// RepeatScheduleWeek copies active slots into the following week with fresh quotas.
func (r *AdminRepository) RepeatScheduleWeek(ctx context.Context, startDate string) ([]AdminScheduleDTO, error) {
	start, err := time.Parse(time.DateOnly, strings.TrimSpace(startDate))
	if err != nil {
		return nil, fmt.Errorf("tanggal awal minggu tidak valid")
	}
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	rows, err := tx.Query(ctx, `
		SELECT s.uid,d.id,p.id,d.initials,d.full_name,d.specialization,p.name,p.room_number,
		       s.practice_date::text,TO_CHAR(s.start_time,'HH24:MI'),TO_CHAR(s.end_time,'HH24:MI'),
		       COALESCE(TO_CHAR(s.booking_cutoff_time, 'HH24:MI'), ''), COALESCE(TO_CHAR(s.checkin_cutoff_time, 'HH24:MI'), ''),
		       qu.category_id,qv.category_id,qu.total_quota,qv.total_quota
		FROM schedules s JOIN doctors d ON d.id=s.doctor_id JOIN polyclinics p ON p.id=s.polyclinic_id
		JOIN schedule_quotas qu ON qu.schedule_id=s.id AND qu.patient_type='UMUM' AND NOT qu.is_deleted AND qu.is_active
		JOIN schedule_quotas qv ON qv.schedule_id=s.id AND qv.patient_type='VIP' AND NOT qv.is_deleted AND qv.is_active
		WHERE s.practice_date BETWEEN $1::date AND $1::date+6
		  AND EXTRACT(ISODOW FROM s.practice_date) <> 7
	  AND s.is_active AND NOT s.is_deleted AND NOT s.booking_closed AND d.is_active AND NOT d.is_deleted AND p.is_active AND NOT p.is_deleted
		ORDER BY d.id,s.practice_date,s.start_time
		FOR UPDATE OF s,d,p,qu,qv`, start.Format(time.DateOnly))
	if err != nil {
		return nil, err
	}
	type slot struct {
		item                              AdminScheduleDTO
		doctorID, poliID, umumCat, vipCat int64
		start, end                        string
	}
	var source []slot
	for rows.Next() {
		var s slot
		if err = rows.Scan(&s.item.ID, &s.doctorID, &s.poliID, &s.item.DoctorInitials, &s.item.DoctorName, &s.item.Specialization, &s.item.PolyclinicName, &s.item.RoomShort, &s.item.PracticeDate, &s.start, &s.end,
			&s.item.BookingCutoffTime, &s.item.CheckInCutoffTime, &s.umumCat, &s.vipCat, &s.item.UMUMTotal, &s.item.VIPTotal); err != nil {
			rows.Close()
			return nil, err
		}
		source = append(source, s)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return nil, err
	}
	if len(source) == 0 {
		return nil, fmt.Errorf("belum ada jadwal aktif pada minggu ini")
	}
	added := make([]AdminScheduleDTO, 0, len(source))
	for _, s := range source {
		date, err := time.Parse(time.DateOnly, s.item.PracticeDate)
		if err != nil {
			return nil, err
		}
		s.item.PracticeDate = date.AddDate(0, 0, 7).Format(time.DateOnly)
		var exists bool
		if err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM schedules WHERE doctor_id=$1 AND practice_date=$2::date AND start_time=$3::time AND NOT is_deleted)`, s.doctorID, s.item.PracticeDate, s.start).Scan(&exists); err != nil {
			return nil, err
		}
		if exists {
			continue
		}
		s.item.IsActive = true
		if err = insertScheduleWithQuotas(ctx, tx, &s.item, s.doctorID, s.poliID, s.umumCat, s.vipCat, s.start, s.end); err != nil {
			return nil, err
		}
		added = append(added, s.item)
	}
	if err = tx.Commit(ctx); err != nil {
		return nil, err
	}
	return added, nil
}
