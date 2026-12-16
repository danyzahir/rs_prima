package postgres

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
)

func (r *AdminRepository) UpdateSchedule(ctx context.Context, uid string, req AdminScheduleDTO) (*AdminScheduleDTO, error) {
	practiceDate, err := practiceDateForAdmin(req.PracticeDate)
	if err != nil {
		return nil, err
	}
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	var doctorID int64
	if err := tx.QueryRow(ctx, `
		SELECT d.id FROM schedules s JOIN doctors d ON d.id = s.doctor_id
		WHERE s.uid = $1 AND s.is_deleted = FALSE FOR UPDATE OF d`, uid,
	).Scan(&doctorID); err != nil {
		return nil, err
	}
	req.PracticeDate = practiceDate
	updated, err := updateSchedule(ctx, tx, uid, req, doctorID)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return updated, nil
}

func updateSchedule(ctx context.Context, tx pgx.Tx, uid string, req AdminScheduleDTO, doctorID int64) (*AdminScheduleDTO, error) {
	startHM, endHM, err := parseTimeRange(req.TimeRange, req.SessionName)
	if err != nil {
		return nil, err
	}
	if err := validateScheduleCutoffs(req.BookingCutoffTime, req.CheckInCutoffTime, endHM); err != nil {
		return nil, err
	}
	var timeChanged, booked bool
	if err := tx.QueryRow(ctx, `SELECT (s.practice_date, s.start_time, s.end_time) IS DISTINCT FROM ($2::date, $3::time, $4::time),
		`+scheduleHasBookings+` FROM schedules s WHERE s.uid = $1 AND NOT s.is_deleted FOR UPDATE OF s`,
		uid, req.PracticeDate, startHM, endHM).Scan(&timeChanged, &booked); err != nil {
		return nil, err
	}
	if timeChanged && booked {
		return nil, errors.New("waktu praktik tidak bisa diubah karena sudah ada tiket. Atur jadwal pengganti untuk memindahkan pasien")
	}
	if timeChanged {
		if err := checkScheduleSlot(ctx, tx, doctorID, req.PracticeDate, startHM, endHM, uid); err != nil {
			return nil, err
		}
	}
	var scheduleID int64
	if err := tx.QueryRow(ctx, `
		UPDATE schedules s
		SET practice_date = $1::date, start_time = $2::time, end_time = $3::time, is_active = $4, updated_at = NOW(),
		    booking_cutoff_time = COALESCE(NULLIF($6, '')::time, LEAST(booking_cutoff_time, $3::time)),
		    checkin_cutoff_time = COALESCE(NULLIF($7, '')::time, LEAST(checkin_cutoff_time, $3::time))
		WHERE uid = $5 AND is_deleted = FALSE
		RETURNING id, booking_closed, `+scheduleClosesAtMillis+`, `+checkInClosesAtMillis+`,
		    TO_CHAR(booking_cutoff_time, 'HH24:MI'), TO_CHAR(checkin_cutoff_time, 'HH24:MI')`,
		req.PracticeDate, startHM, endHM, req.IsActive, uid, req.BookingCutoffTime, req.CheckInCutoffTime,
	).Scan(&scheduleID, &req.BookingClosed, &req.BookingClosesAt, &req.CheckInClosesAt, &req.BookingCutoffTime, &req.CheckInCutoffTime); err != nil {
		return nil, err
	}

	if _, err := tx.Exec(ctx, `
		UPDATE schedule_quotas
		SET total_quota = CASE WHEN patient_type = 'UMUM' THEN $1::int ELSE $2::int END,
		    remaining_quota = GREATEST((CASE WHEN patient_type = 'UMUM' THEN $1::int ELSE $2::int END) - booked_count, 0),
		    is_active = $3,
		    updated_at = NOW()
		WHERE schedule_id = $4 AND is_deleted = FALSE`,
		req.UMUMTotal, req.VIPTotal, req.IsActive, scheduleID,
	); err != nil {
		return nil, err
	}

	if err := tx.QueryRow(ctx, `
		SELECT COALESCE(MAX(booked_count) FILTER(WHERE patient_type='UMUM'),0),
		       COALESCE(MAX(booked_count) FILTER(WHERE patient_type='VIP'),0)
		FROM schedule_quotas WHERE schedule_id=$1 AND NOT is_deleted`, scheduleID,
	).Scan(&req.UMUMBooked, &req.VIPBooked); err != nil {
		return nil, err
	}
	if req.UMUMTotal < req.UMUMBooked || req.VIPTotal < req.VIPBooked {
		return nil, errQuotaBelowBookings
	}
	req.ID = uid
	req.TimeRange = fmt.Sprintf("%s - %s WIB", startHM, endHM)
	req.SessionName = inferSessionName(startHM)
	return &req, nil
}

func (r *AdminRepository) ToggleScheduleStatus(ctx context.Context, uid string) (bool, error) {
	const query = `UPDATE schedules SET is_active = NOT is_active, updated_at = NOW() WHERE uid = $1 AND is_deleted = FALSE RETURNING is_active`
	var active bool
	err := r.pool.QueryRow(ctx, query, uid).Scan(&active)
	return active, err
}
