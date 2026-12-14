package postgres

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
)

type QueueRescheduleDTO struct {
	VisitDate       string `json:"visitDate"`
	PracticeStart   string `json:"practiceStart"`
	SessionName     string `json:"sessionName"`
	QueueNumber     int    `json:"queueNumber"`
	QueueCode       string `json:"queueCode"`
	RescheduledAt   int64  `json:"rescheduledAt"`
	CheckInClosesAt int64  `json:"checkInClosesAt"`
}

type QueueRescheduleOffer struct {
	ScheduleUID   string `json:"scheduleUid"`
	VisitDate     string `json:"visitDate"`
	PracticeStart string `json:"practiceStart"`
}

var ErrRescheduleUnavailable = errors.New("jadwal ini tidak bisa dipakai untuk check-in dan belum ada jadwal berikutnya dengan kuota tersedia")
var ErrRescheduleOfferChanged = errors.New("jadwal yang ditawarkan berubah atau kuotanya habis. Cek jadwal berikutnya lagi")

type rescheduleQuerier interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}

type expiredPatientBooking struct {
	id, quotaID, doctorID, poliID int64
	patientType, initials         string
}

// Booking writes lock the doctor before locking booking and schedule rows.
func lockBookingDoctor(ctx context.Context, tx pgx.Tx, bookingUID, ownerUID string) error {
	var doctorID int64
	err := tx.QueryRow(ctx, `
		SELECT d.id FROM bookings b JOIN schedules s ON s.id = b.schedule_id JOIN doctors d ON d.id = s.doctor_id
		WHERE b.uid = $1 AND NOT b.is_deleted
		  AND ($2 = '' OR b.booked_by_patient_user_id = (SELECT id FROM users WHERE uid = $2))
		FOR UPDATE OF d`, bookingUID, ownerUID).Scan(&doctorID)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrQueueStatus
	}
	return err
}

func practiceSessionBounds(session string) (start, end string) {
	switch session {
	case "PAGI":
		return "00:00", "12:00"
	case "SIANG":
		return "12:00", "16:00"
	case "SORE":
		return "16:00", "24:00"
	default:
		return "", ""
	}
}

func findExpiredPatientBooking(ctx context.Context, db rescheduleQuerier, bookingUID, ownerUID string, lock bool) (expiredPatientBooking, error) {
	query := `
		SELECT b.id, b.quota_id, s.doctor_id, s.polyclinic_id, b.patient_type, q.doctor_initials
		FROM bookings b
		JOIN schedules s ON s.id = b.schedule_id
		JOIN queues q ON q.booking_id = b.id
		WHERE b.uid = $1 AND b.booked_by_patient_user_id = (SELECT id FROM users WHERE uid = $2)
		  AND NOT b.is_deleted AND NOT q.is_deleted
		  AND b.booking_status = 'BOOKED' AND q.queue_status = 'WAITING'
		  AND s.practice_date + s.end_time <= (clock_timestamp() AT TIME ZONE 'Asia/Jakarta')`
	if lock {
		query += " FOR UPDATE OF b, q"
	}
	var booking expiredPatientBooking
	err := db.QueryRow(ctx, query, bookingUID, ownerUID).Scan(&booking.id, &booking.quotaID, &booking.doctorID, &booking.poliID,
		&booking.patientType, &booking.initials)
	if errors.Is(err, pgx.ErrNoRows) {
		err = ErrQueueStatus
	}
	return booking, err
}

func (r *QueueRepository) PreviewPatientReschedule(ctx context.Context, bookingUID, ownerUID string) (*QueueRescheduleOffer, error) {
	booking, err := findExpiredPatientBooking(ctx, r.pool, bookingUID, ownerUID, false)
	if err != nil {
		return nil, err
	}
	slot, err := findRescheduleSlot(ctx, r.pool, booking.id, booking.doctorID, booking.poliID, booking.patientType, "", false)
	if err != nil {
		return nil, err
	}
	return &slot.offer, nil
}

func (r *QueueRepository) ConfirmPatientReschedule(ctx context.Context, bookingUID, ownerUID string, offer QueueRescheduleOffer) (*QueueRescheduleDTO, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	if err := lockBookingDoctor(ctx, tx, bookingUID, ownerUID); err != nil {
		return nil, err
	}
	booking, err := findExpiredPatientBooking(ctx, tx, bookingUID, ownerUID, true)
	if err != nil {
		return nil, err
	}
	moved, err := moveExpiredBooking(ctx, tx, booking.id, booking.quotaID, booking.doctorID, booking.poliID,
		booking.patientType, booking.initials, &offer)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return moved, nil
}

func reserveBookingQuota(ctx context.Context, tx pgx.Tx, scheduleID int64, patientType string) (id int64, categoryID int64, err error) {
	err = tx.QueryRow(ctx, `
		UPDATE schedule_quotas
		SET booked_count = booked_count + 1,
		    remaining_quota = total_quota - booked_count - 1, updated_at = NOW()
		WHERE schedule_id = $1 AND patient_type = $2 AND is_active AND NOT is_deleted
		  AND remaining_quota > 0 AND booked_count < total_quota
		RETURNING id, category_id`, scheduleID, patientType).Scan(&id, &categoryID)
	if errors.Is(err, pgx.ErrNoRows) {
		err = ErrQuotaFull
	}
	return id, categoryID, err
}

// The doctor lock serializes number allocation across all slots of the session.
func nextSessionQueueNumber(ctx context.Context, tx pgx.Tx, doctorID int64, visitDate, start, end, patientType string) (int, error) {
	startNumber := 1
	if patientType == "UMUM" {
		if err := tx.QueryRow(ctx, `
			SELECT 1 + COALESCE(SUM(sq.total_quota), 0)
			FROM schedules s JOIN schedule_quotas sq ON sq.schedule_id = s.id
			WHERE s.doctor_id = $1 AND s.practice_date = $2::date AND s.start_time >= $3::time AND s.start_time < $4::time
			  AND NOT s.is_deleted AND s.is_active AND NOT s.booking_closed
			  AND sq.patient_type = 'VIP' AND NOT sq.is_deleted AND sq.is_active
		`, doctorID, visitDate, start, end).Scan(&startNumber); err != nil {
			return 0, err
		}
	}
	rows, err := tx.Query(ctx, `
		SELECT q.queue_number FROM schedules s
		JOIN queues q ON q.schedule_id = s.id JOIN bookings b ON b.id = q.booking_id
		WHERE s.doctor_id = $1 AND s.practice_date = $2::date AND s.start_time >= $3::time AND s.start_time < $4::time
		  AND NOT q.is_deleted AND NOT b.is_deleted AND b.booking_status <> 'CANCELLED' AND q.queue_number >= $5
	`, doctorID, visitDate, start, end, startNumber)
	if err != nil {
		return 0, err
	}
	used, err := pgx.CollectRows(rows, pgx.RowTo[int])
	if err != nil {
		return 0, err
	}
	numbers := make(map[int]bool, len(used))
	for _, number := range used {
		numbers[number] = true
	}
	for numbers[startNumber] {
		startNumber++
	}
	return startNumber, nil
}

type rescheduleSlot struct {
	id       int64
	closesAt int64
	offer    QueueRescheduleOffer
}

func findRescheduleSlot(ctx context.Context, db rescheduleQuerier, bookingID, doctorID, poliID int64, patientType, scheduleUID string, lock bool) (rescheduleSlot, error) {
	query := `
		SELECT s.id, s.uid, TO_CHAR(s.practice_date, 'YYYY-MM-DD'), TO_CHAR(s.start_time, 'HH24:MI'),
		       ` + scheduleClosesAtMillis + `
		FROM schedules s
		JOIN schedule_quotas sq ON sq.schedule_id = s.id AND sq.patient_type = $3
		JOIN doctors d ON d.id = s.doctor_id
		JOIN polyclinics p ON p.id = s.polyclinic_id
		JOIN bookings source ON source.id = $5
		WHERE s.doctor_id = $1 AND s.polyclinic_id = $2
		  AND ($4 = '' OR s.uid = $4)
		  AND s.practice_date > (clock_timestamp() AT TIME ZONE 'Asia/Jakarta')::date
		  AND EXTRACT(ISODOW FROM s.practice_date) <> 7
		  AND s.is_active AND NOT s.is_deleted AND NOT s.booking_closed AND d.is_active AND NOT d.is_deleted AND p.is_active AND NOT p.is_deleted
		  AND d.polyclinic_id = s.polyclinic_id AND s.end_time > s.start_time
		  AND sq.is_active AND NOT sq.is_deleted AND sq.remaining_quota > 0 AND sq.booked_count < sq.total_quota
		  AND NOT EXISTS (
		      SELECT 1 FROM schedules occupied JOIN bookings existing ON existing.schedule_id = occupied.id
		      WHERE occupied.doctor_id = s.doctor_id AND occupied.practice_date = s.practice_date
		        AND occupied.start_time >= CASE WHEN s.start_time < TIME '12:00' THEN TIME '00:00' WHEN s.start_time < TIME '16:00' THEN TIME '12:00' ELSE TIME '16:00' END
		        AND occupied.start_time < CASE WHEN s.start_time < TIME '12:00' THEN TIME '12:00' WHEN s.start_time < TIME '16:00' THEN TIME '16:00' ELSE TIME '24:00' END
		        AND NOT existing.is_deleted AND existing.booking_status <> 'CANCELLED'
		        AND (existing.booked_by_patient_user_id = source.booked_by_patient_user_id OR existing.patient_id = source.patient_id)
		  )
		ORDER BY s.practice_date, s.start_time, s.id
		LIMIT 1`
	if lock {
		query += " FOR UPDATE OF s, sq"
	}
	var slot rescheduleSlot
	err := db.QueryRow(ctx, query, doctorID, poliID, patientType, scheduleUID, bookingID).
		Scan(&slot.id, &slot.offer.ScheduleUID, &slot.offer.VisitDate, &slot.offer.PracticeStart, &slot.closesAt)
	if errors.Is(err, pgx.ErrNoRows) {
		err = ErrRescheduleUnavailable
	}
	return slot, err
}

func moveExpiredBooking(ctx context.Context, tx pgx.Tx, bookingID, oldQuotaID, doctorID, poliID int64, patientType, initials string, expected *QueueRescheduleOffer) (*QueueRescheduleDTO, error) {
	uid := ""
	if expected != nil {
		uid = expected.ScheduleUID
	}
	slot, err := findRescheduleSlot(ctx, tx, bookingID, doctorID, poliID, patientType, uid, true)
	if expected != nil && (errors.Is(err, ErrRescheduleUnavailable) || (err == nil && slot.offer != *expected)) {
		return nil, ErrRescheduleOfferChanged
	}
	if err != nil {
		return nil, err
	}
	nextID := slot.id
	var ownerID, patientID *int64
	if err := tx.QueryRow(ctx, `SELECT booked_by_patient_user_id, patient_id FROM bookings WHERE id = $1`, bookingID).Scan(&ownerID, &patientID); err != nil {
		return nil, err
	}
	session := inferSessionName(slot.offer.PracticeStart)
	start, end := practiceSessionBounds(session)
	if err := ensureUniqueSessionBooking(ctx, tx, doctorID, slot.offer.VisitDate, start, end, ownerID, patientID); err != nil {
		if expected != nil && errors.Is(err, ErrBookingDuplicate) {
			return nil, ErrRescheduleOfferChanged
		}
		return nil, err
	}
	moved := QueueRescheduleDTO{
		VisitDate: slot.offer.VisitDate, PracticeStart: slot.offer.PracticeStart, SessionName: session, CheckInClosesAt: slot.closesAt,
	}
	newQuotaID, _, err := reserveBookingQuota(ctx, tx, nextID, patientType)
	if err != nil {
		return nil, err
	}
	moved.QueueNumber, err = nextSessionQueueNumber(ctx, tx, doctorID, slot.offer.VisitDate, start, end, patientType)
	if err != nil {
		return nil, err
	}
	moved.QueueCode = fmt.Sprintf("%s-%02d", initials, moved.QueueNumber)
	if _, err := tx.Exec(ctx, `
		UPDATE schedule_quotas SET booked_count = GREATEST(booked_count - 1, 0),
		    remaining_quota = GREATEST(total_quota - GREATEST(booked_count - 1, 0), 0), updated_at = NOW()
		WHERE id = $1`, oldQuotaID); err != nil {
		return nil, err
	}
	var rescheduledAt time.Time
	if err := tx.QueryRow(ctx, `
		UPDATE bookings SET schedule_id = $2, quota_id = $3, rescheduled_at = clock_timestamp(), updated_at = NOW()
		WHERE id = $1 RETURNING rescheduled_at`, bookingID, nextID, newQuotaID).Scan(&rescheduledAt); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `
		UPDATE queues SET schedule_id = $2, queue_number = $3, queue_code = $4, updated_at = NOW()
		WHERE booking_id = $1 AND NOT is_deleted`, bookingID, nextID, moved.QueueNumber, moved.QueueCode); err != nil {
		return nil, err
	}
	moved.RescheduledAt = rescheduledAt.UnixMilli()
	return &moved, nil
}
