package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// AdminScheduleDTO matches frontend MasterScheduleRecord.
type AdminScheduleDTO struct {
	ID              string `json:"id"`
	DoctorInitials  string `json:"doctorInitials"`
	DoctorName      string `json:"doctorName"`
	Specialization  string `json:"specialization"`
	PolyclinicName  string `json:"polyclinicName"`
	RoomShort       string `json:"roomShort"`
	PracticeDate    string `json:"practiceDate"`
	SessionName     string `json:"sessionName"`
	TimeRange       string `json:"timeRange"`
	BookingClosesAt int64  `json:"bookingClosesAt,omitempty"`
	BookingClosed   bool   `json:"bookingClosed,omitempty"`
	UMUMBooked      int    `json:"umumBooked"`
	UMUMTotal       int    `json:"umumTotal"`
	VIPBooked       int    `json:"vipBooked"`
	VIPTotal        int    `json:"vipTotal"`
	IsActive        bool   `json:"isActive"`
	RepeatWeekly    bool   `json:"repeatWeekly"`
}

var errSundayPractice = errors.New("Hari Minggu libur praktik. Pilih Senin sampai Sabtu.")

func practiceDateForAdmin(raw string) (string, error) {
	date, err := bookingDate(raw)
	if err != nil {
		return "", fmt.Errorf("tanggal praktik tidak valid")
	}
	parsed, _ := time.Parse(time.DateOnly, date)
	if parsed.Weekday() == time.Sunday {
		return "", errSundayPractice
	}
	return date, nil
}

var errQuotaBelowBookings = errors.New("kuota tidak boleh lebih kecil dari jumlah booking yang sudah terisi")

const scheduleHasBookings = `EXISTS (
	SELECT 1 FROM bookings b WHERE b.schedule_id = s.id AND NOT b.is_deleted AND b.booking_status <> 'CANCELLED'
)`

func (r *AdminRepository) ListSchedules(ctx context.Context, bookableOnly bool) ([]AdminScheduleDTO, error) {
	const query = `
		SELECT s.uid, d.initials, d.full_name, d.specialization, p.name, p.room_number,
		       TO_CHAR(s.practice_date, 'YYYY-MM-DD'),
		       TO_CHAR(s.start_time, 'HH24:MI'), TO_CHAR(s.end_time, 'HH24:MI'),
		       s.is_active, s.booking_closed, ` + scheduleClosesAtMillis + `,
		       COALESCE(qu.booked_count, 0), COALESCE(qu.total_quota, 0),
		       COALESCE(qv.booked_count, 0), COALESCE(qv.total_quota, 0),
		       EXISTS (
		           SELECT 1
		           FROM weekly_schedule_rules wr
		           JOIN schedules src ON src.id = wr.source_schedule_id
		           WHERE src.doctor_id = s.doctor_id
		             AND (src.id = s.id OR s.weekly_generated)
		             AND wr.pattern_start = s.start_time
		             AND EXTRACT(ISODOW FROM wr.pattern_date) = EXTRACT(ISODOW FROM s.practice_date)
		             AND s.practice_date >= wr.pattern_date
		             AND src.is_deleted = FALSE
		       )
		FROM schedules s
		JOIN doctors d ON d.id = s.doctor_id
		JOIN polyclinics p ON p.id = s.polyclinic_id
		LEFT JOIN schedule_quotas qu ON qu.schedule_id = s.id AND qu.patient_type = 'UMUM' AND qu.is_deleted = FALSE
		LEFT JOIN schedule_quotas qv ON qv.schedule_id = s.id AND qv.patient_type = 'VIP' AND qv.is_deleted = FALSE
		WHERE s.is_deleted = FALSE
		  AND (NOT s.booking_closed OR (NOT $1 AND ` + scheduleHasBookings + `))
		  AND (NOT $1 OR (s.practice_date >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date
		    AND s.is_active AND d.is_active AND p.is_active AND NOT d.is_deleted AND NOT p.is_deleted
		    AND d.polyclinic_id = s.polyclinic_id AND s.end_time > s.start_time))
		ORDER BY s.id DESC`
	rows, err := r.pool.Query(ctx, query, bookableOnly)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	res := make([]AdminScheduleDTO, 0)
	for rows.Next() {
		var item AdminScheduleDTO
		var startHM, endHM string
		if err := rows.Scan(
			&item.ID, &item.DoctorInitials, &item.DoctorName, &item.Specialization, &item.PolyclinicName, &item.RoomShort,
			&item.PracticeDate, &startHM, &endHM, &item.IsActive, &item.BookingClosed, &item.BookingClosesAt,
			&item.UMUMBooked, &item.UMUMTotal, &item.VIPBooked, &item.VIPTotal, &item.RepeatWeekly,
		); err != nil {
			return nil, err
		}
		item.TimeRange = fmt.Sprintf("%s - %s WIB", startHM, endHM)
		item.SessionName = inferSessionName(startHM)
		res = append(res, item)
	}
	return res, rows.Err()
}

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
	if err := checkScheduleSlot(ctx, tx, doctorID, req.PracticeDate, startHM, endHM, ""); err != nil {
		return err
	}
	uid := uuid.NewString()
	var scheduleID int64
	if err := tx.QueryRow(ctx, `
		INSERT INTO schedules (uid, doctor_id, polyclinic_id, practice_date, start_time, end_time, is_active)
		VALUES ($1, $2, $3, $4::date, $5::time, $6::time, $7)
		RETURNING id, booking_closed`,
		uid, doctorID, poliID, req.PracticeDate, startHM, endHM, req.IsActive,
	).Scan(&scheduleID, &req.BookingClosed); err != nil {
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
		UPDATE schedules
		SET practice_date = $1::date, start_time = $2::time, end_time = $3::time, is_active = $4, updated_at = NOW()
		WHERE uid = $5 AND is_deleted = FALSE
		RETURNING id, booking_closed`,
		req.PracticeDate, startHM, endHM, req.IsActive, uid,
	).Scan(&scheduleID, &req.BookingClosed); err != nil {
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

// ReleaseVIPQuota transfers all unused VIP quota slots into the UMUM quota for a schedule.
func (r *AdminRepository) ReleaseVIPQuota(ctx context.Context, scheduleUID string) (int, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback(ctx)

	var scheduleID int64
	if err := tx.QueryRow(ctx, `SELECT id FROM schedules WHERE uid = $1 AND is_active AND NOT is_deleted AND NOT booking_closed FOR UPDATE`, scheduleUID).Scan(&scheduleID); err != nil {
		return 0, fmt.Errorf("jadwal aktif tidak ditemukan")
	}

	var vipBooked, vipRemaining int
	if err := tx.QueryRow(ctx, `
		SELECT booked_count, remaining_quota
		FROM schedule_quotas
		WHERE schedule_id = $1 AND patient_type = 'VIP' AND is_active AND NOT is_deleted
		FOR UPDATE`, scheduleID).Scan(&vipBooked, &vipRemaining); err != nil {
		return 0, fmt.Errorf("kuota VIP jadwal tidak ditemukan")
	}
	if vipRemaining <= 0 {
		return 0, fmt.Errorf("tidak ada sisa kuota VIP yang bisa dialihkan")
	}

	if _, err := tx.Exec(ctx, `
		UPDATE schedule_quotas
		SET total_quota = $1, remaining_quota = 0, updated_at = NOW()
		WHERE schedule_id = $2 AND patient_type = 'VIP' AND is_deleted = FALSE`,
		vipBooked, scheduleID); err != nil {
		return 0, err
	}

	updated, err := tx.Exec(ctx, `
		UPDATE schedule_quotas
		SET total_quota = total_quota + $1, remaining_quota = remaining_quota + $1, updated_at = NOW()
		WHERE schedule_id = $2 AND patient_type = 'UMUM' AND is_active AND NOT is_deleted`, vipRemaining, scheduleID)
	if err != nil {
		return 0, err
	}
	if updated.RowsAffected() != 1 {
		return 0, fmt.Errorf("pengalihan gagal karena kuota UMUM tidak aktif atau tidak tersedia")
	}

	if err := tx.Commit(ctx); err != nil {
		return 0, err
	}
	return vipRemaining, nil
}

func parseTimeRange(timeRange, sessionName string) (string, string, error) {
	if strings.TrimSpace(timeRange) == "" {
		switch strings.ToUpper(sessionName) {
		case "SIANG":
			return "13:00", "16:00", nil
		case "SORE":
			return "16:30", "19:30", nil
		default:
			return "08:00", "12:00", nil
		}
	}
	clean := strings.NewReplacer("WIB", "", "–", "-", "—", "-").Replace(strings.ToUpper(timeRange))
	start, end, found := strings.Cut(clean, "-")
	start, end = strings.TrimSpace(start), strings.TrimSpace(end)
	from, fromErr := time.Parse("15:04", start)
	until, endErr := time.Parse("15:04", end)
	if !found || fromErr != nil || (end != "24:00" && (endErr != nil || !until.After(from))) {
		return "", "", errors.New("jam selesai praktik harus lebih akhir dari jam mulai")
	}
	start = from.Format("15:04")
	if end != "24:00" {
		end = until.Format("15:04")
	}
	return start, end, nil
}

func inferSessionName(startHM string) string {
	if startHM >= "16:00" {
		return "SORE"
	}
	if startHM >= "12:00" {
		return "SIANG"
	}
	return "PAGI"
}
