package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"rs-prima-backend/internal/domain"
)

func (r *AdminRepository) CreateSchedule(ctx context.Context, req AdminScheduleDTO) (*AdminScheduleDTO, error) {
	date, err := practiceDateForAdmin(req.PracticeDate)
	if err != nil {
		return nil, err
	}
	items, err := r.createSchedules(ctx, req, []string{date})
	if err != nil {
		return nil, err
	}
	return &items[0], nil
}

func (r *AdminRepository) createSchedules(ctx context.Context, req AdminScheduleDTO, dates []string) ([]AdminScheduleDTO, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	items, err := createSchedulesInTx(ctx, tx, req, dates)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return items, nil
}

func createSchedulesInTx(ctx context.Context, tx pgx.Tx, req AdminScheduleDTO, dates []string) ([]AdminScheduleDTO, error) {
	var doctorID, poliID int64
	var doctorActive bool
	if err := tx.QueryRow(ctx, `SELECT id, COALESCE(polyclinic_id, 0), is_active FROM doctors WHERE UPPER(initials) = UPPER($1) AND is_deleted = FALSE LIMIT 1 FOR UPDATE`, strings.TrimSpace(req.DoctorInitials)).Scan(&doctorID, &poliID, &doctorActive); err != nil {
		return nil, fmt.Errorf("dokter tidak ditemukan: %w", err)
	}
	if !doctorActive {
		return nil, fmt.Errorf("dokter sedang nonaktif dan tidak dapat ditambahkan ke jadwal")
	}
	var err error
	req.PolyclinicName, req.RoomShort, err = findPracticeClinic(ctx, tx, poliID, req.PolyclinicName)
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
	items := make([]AdminScheduleDTO, 0, len(dates))
	for _, date := range dates {
		item := req
		item.PracticeDate = date
		if err := insertScheduleWithQuotas(ctx, tx, &item, doctorID, poliID, umumCatID, vipCatID, startHM, endHM); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, nil
}

func findPracticeClinic(ctx context.Context, tx pgx.Tx, assignedID int64, requestedName string) (name, room string, err error) {
	err = tx.QueryRow(ctx, `SELECT name, room_number FROM polyclinics WHERE id = $1 AND is_active AND NOT is_deleted
		AND ($2 = '' OR LOWER(name) = LOWER($2))`, assignedID, strings.TrimSpace(requestedName)).Scan(&name, &room)
	if errors.Is(err, pgx.ErrNoRows) {
		err = errors.New("pilih poliklinik aktif tempat dokter ditugaskan")
	}
	return name, room, err
}

func scheduleCategoryIDs(ctx context.Context, tx pgx.Tx) (int64, int64, error) {
	var umum, vip int64
	if err := tx.QueryRow(ctx, `
		SELECT umum.id, vip.id FROM patient_categories umum CROSS JOIN patient_categories vip
		WHERE umum.code = 'UMUM' AND vip.code = 'VIP' AND NOT umum.is_deleted AND NOT vip.is_deleted`,
	).Scan(&umum, &vip); err != nil {
		return 0, 0, fmt.Errorf("kategori kuota praktik belum tersedia: %w", err)
	}
	return umum, vip, nil
}

var ErrScheduleConflict = errors.New("Jadwal sudah ada")

func checkScheduleSlot(ctx context.Context, tx pgx.Tx, doctorID int64, date, startHM, endHM, excludedUID string) error {
	var duplicateExists bool
	if err := tx.QueryRow(ctx, `
		SELECT EXISTS(
			SELECT 1 FROM schedules s
			WHERE doctor_id = $1
			  AND practice_date = $2::date
			  AND start_time < $4::time AND end_time > $3::time
			  AND uid <> $5
			  AND is_deleted = FALSE
			  AND (NOT s.booking_closed OR `+scheduleHasBookings+`)
		)`, doctorID, date, startHM, endHM, excludedUID).Scan(&duplicateExists); err != nil {
		return err
	}
	if duplicateExists {
		return fmt.Errorf("%w dan waktunya berbenturan dengan %s pukul %s–%s WIB.", ErrScheduleConflict, date, startHM, endHM)
	}
	return nil
}

func insertScheduleWithQuotas(ctx context.Context, tx pgx.Tx, req *AdminScheduleDTO, doctorID, poliID, umumCatID, vipCatID int64, startHM, endHM string) error {
	if req.BookingCutoffTime == "" && req.CheckInCutoffTime == "" {
		booking, checkIn, err := domain.DefaultScheduleCutoffs(endHM)
		if err != nil {
			return err
		}
		req.BookingCutoffTime, req.CheckInCutoffTime = booking, checkIn
	}
	if err := validateScheduleCutoffs(req.BookingCutoffTime, req.CheckInCutoffTime, endHM); err != nil {
		return err
	}
	if err := checkScheduleSlot(ctx, tx, doctorID, req.PracticeDate, startHM, endHM, ""); err != nil {
		return err
	}
	uid := uuid.NewString()
	var scheduleID int64
	if err := tx.QueryRow(ctx, `
		INSERT INTO schedules AS s (uid, doctor_id, polyclinic_id, practice_date, start_time, end_time, is_active, booking_cutoff_time, checkin_cutoff_time)
		VALUES ($1, $2, $3, $4::date, $5::time, $6::time, $7, $8::time, $9::time)
		RETURNING id, booking_closed, `+scheduleClosesAtMillis+`, `+checkInClosesAtMillis,
		uid, doctorID, poliID, req.PracticeDate, startHM, endHM, req.IsActive, req.BookingCutoffTime, req.CheckInCutoffTime,
	).Scan(&scheduleID, &req.BookingClosed, &req.BookingClosesAt, &req.CheckInClosesAt); err != nil {
		return err
	}

	umumRem := max(0, req.UMUMTotal-req.UMUMBooked)
	vipRem := max(0, req.VIPTotal-req.VIPBooked)

	if _, err := tx.Exec(ctx, `
		INSERT INTO schedule_quotas (uid, schedule_id, category_id, patient_type, total_quota, booked_count, remaining_quota, is_active)
		VALUES ($1, $2, $3, 'UMUM', $4, $5, $6, $7),
		       ($8, $2, $9, 'VIP', $10, $11, $12, $7)`,
		uuid.NewString(), scheduleID, umumCatID, req.UMUMTotal, req.UMUMBooked, umumRem, req.IsActive,
		uuid.NewString(), vipCatID, req.VIPTotal, req.VIPBooked, vipRem,
	); err != nil {
		return err
	}

	req.ID = uid
	req.TimeRange = fmt.Sprintf("%s - %s WIB", startHM, endHM)
	req.SessionName = inferSessionName(startHM)
	return nil
}
