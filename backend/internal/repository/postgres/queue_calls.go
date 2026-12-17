package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"

	"rs-prima-backend/internal/domain"
)

type QueueCallResult struct {
	BookingID       string `json:"bookingId"`
	QueueCode       string `json:"queueCode"`
	PatientName     string `json:"patientName"`
	PolyclinicName  string `json:"polyclinicName"`
	RoomNumber      string `json:"roomNumber"`
	CallCount       int    `json:"callCount"`
	LastCalledAt    int64  `json:"lastCalledAt"`
	LastCalledTime  string `json:"lastCalledTime"`
	CalledByOfficer string `json:"calledByOfficer"`
}

const practiceAvailable = `s.is_active AND NOT s.is_deleted AND s.end_time > s.start_time AND p.is_active AND NOT p.is_deleted
	AND d.is_active AND NOT d.is_deleted AND d.polyclinic_id IS NOT DISTINCT FROM s.polyclinic_id`

const queueCallEligible = practiceAvailable + ` AND NOT b.is_deleted AND NOT q.is_deleted
	AND b.booking_status = 'CONFIRMED'
	AND s.practice_date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date
	AND ` + practiceEndsAtJakarta + ` > (clock_timestamp() AT TIME ZONE 'Asia/Jakarta')`

const queueReadyForNextCall = `q.queue_status = 'CHECKED_IN'
	AND s.practice_date + s.start_time <= (statement_timestamp() AT TIME ZONE 'Asia/Jakarta')`

const queueNextCallOrder = `s.start_time, q.priority_level DESC, q.queue_number, q.checked_in_at, q.id`

func (r *QueueRepository) CallQueueItem(ctx context.Context, bookingUID string, polyclinicID int64, user *domain.AuthenticatedUser) (*QueueCallResult, error) {
	const query = `
		WITH candidate AS (
			SELECT q.id, b.uid AS booking_uid, COALESCE(pt.full_name, booker.full_name) AS full_name, p.name AS polyclinic_name, p.room_number
			FROM queues q
			JOIN bookings b ON b.id = q.booking_id
			JOIN schedules s ON s.id = q.schedule_id
			LEFT JOIN patients pt ON pt.id = b.patient_id
			JOIN users booker ON booker.id = b.registered_by_user_id
			JOIN polyclinics p ON p.id = s.polyclinic_id
			JOIN doctors d ON d.id = s.doctor_id
			WHERE ` + queueCallEligible + `
			  AND (NOT $3 OR s.polyclinic_id = $4)
			  AND (($1 = '' AND s.polyclinic_id = $2 AND ` + queueReadyForNextCall + `)
			   OR ($1 <> '' AND b.uid = $1 AND (q.queue_status = 'CALLED' OR (` + queueReadyForNextCall + `))))
			ORDER BY ` + queueNextCallOrder + `
			LIMIT 1 FOR UPDATE OF q
		), called AS (
			UPDATE queues q
			SET queue_status = 'CALLED', call_count = q.call_count + 1,
			    called_at = clock_timestamp(), called_by_officer = $5, updated_at = NOW()
			FROM candidate c WHERE q.id = c.id
			RETURNING q.id, c.booking_uid, q.queue_code, c.full_name, c.polyclinic_name,
			          c.room_number, q.call_count, q.called_at, q.called_by_officer
		), logged AS (
			INSERT INTO queue_call_logs (queue_id, call_number, officer_user_id, officer_name, called_at, polyclinic_name_at_call, room_number_at_call)
			SELECT id, call_count, (SELECT id FROM users WHERE uid = $6), $5, called_at, polyclinic_name, room_number FROM called
			ON CONFLICT (queue_id) DO UPDATE
			SET call_number = EXCLUDED.call_number,
			    called_at = EXCLUDED.called_at,
			    officer_user_id = EXCLUDED.officer_user_id,
			    officer_name = EXCLUDED.officer_name,
			    polyclinic_name_at_call = EXCLUDED.polyclinic_name_at_call,
			    room_number_at_call = EXCLUDED.room_number_at_call
			RETURNING queue_id
		)
		SELECT c.booking_uid, c.queue_code, c.full_name, c.polyclinic_name, c.room_number,
		       c.call_count, c.called_at, c.called_by_officer FROM called c JOIN logged l ON l.queue_id = c.id`
	var result QueueCallResult
	var calledAt time.Time
	err := r.pool.QueryRow(ctx, query, bookingUID, polyclinicID, user.Role == domain.RolePerawat, user.PolyclinicID, user.FullName, user.UID).
		Scan(&result.BookingID, &result.QueueCode, &result.PatientName, &result.PolyclinicName, &result.RoomNumber,
			&result.CallCount, &calledAt, &result.CalledByOfficer)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrQueueStatus
	}
	if err != nil {
		return nil, err
	}
	result.LastCalledAt = calledAt.UnixMilli()
	result.LastCalledTime = calledAt.In(wib).Format("15:04")
	return &result, nil
}

type QueueCallLog struct {
	ID                  string `json:"id"`
	BookingID           string `json:"bookingId"`
	QueueCode           string `json:"queueCode"`
	PatientName         string `json:"patientName"`
	PolyclinicName      string `json:"polyclinicName"`
	RoomNumber          string `json:"roomNumber"`
	DestinationRecorded bool   `json:"destinationRecorded"`
	CallNumber          int    `json:"callNumber"`
	StatusLabel         string `json:"statusLabel"`
	OfficerName         string `json:"officerName"`
	TimeLabel           string `json:"timeLabel"`
	CanRecall           bool   `json:"canRecall"`
}

func (r *QueueRepository) ListCallLogs(ctx context.Context, user *domain.AuthenticatedUser, date string) ([]QueueCallLog, error) {
	const query = `
		WITH day AS (
			SELECT COALESCE(NULLIF($1, '')::date, (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date) AS local_date
		)
		SELECT l.id::text, b.uid, q.queue_code, COALESCE(pt.full_name, booker.full_name),
		       COALESCE(l.polyclinic_name_at_call, p.name), COALESCE(l.room_number_at_call, p.room_number),
		       l.room_number_at_call IS NOT NULL, l.call_number,
		       CASE q.queue_status WHEN 'DONE' THEN 'Masuk Poli' WHEN 'SKIPPED' THEN 'Terlewati' ELSE 'Dipanggil' END,
		       l.officer_name, l.called_at,
		       q.queue_status = 'CALLED' AND ` + queueCallEligible + `
		FROM queue_call_logs l
		JOIN queues q ON q.id = l.queue_id
		JOIN bookings b ON b.id = q.booking_id
		LEFT JOIN patients pt ON pt.id = b.patient_id
		JOIN users booker ON booker.id = b.registered_by_user_id
		JOIN schedules s ON s.id = q.schedule_id
		JOIN polyclinics p ON p.id = s.polyclinic_id
		JOIN doctors d ON d.id = s.doctor_id
		CROSS JOIN day
		WHERE l.called_at >= (day.local_date::timestamp AT TIME ZONE 'Asia/Jakarta')
		  AND l.called_at < ((day.local_date + 1)::timestamp AT TIME ZONE 'Asia/Jakarta')
		  AND (NOT $2 OR s.polyclinic_id = $3)
		ORDER BY l.called_at DESC, l.id DESC`
	rows, err := r.pool.Query(ctx, query, date, user.Role == domain.RolePerawat, user.PolyclinicID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	logs := make([]QueueCallLog, 0)
	for rows.Next() {
		var entry QueueCallLog
		var calledAt time.Time
		if err := rows.Scan(&entry.ID, &entry.BookingID, &entry.QueueCode, &entry.PatientName, &entry.PolyclinicName,
			&entry.RoomNumber, &entry.DestinationRecorded, &entry.CallNumber, &entry.StatusLabel, &entry.OfficerName, &calledAt, &entry.CanRecall); err != nil {
			return nil, err
		}
		entry.TimeLabel = calledAt.In(wib).Format("15:04:05 WIB")
		logs = append(logs, entry)
	}
	return logs, rows.Err()
}

func (r *QueueRepository) MarkQueueDone(ctx context.Context, bookingUID string, user *domain.AuthenticatedUser) error {
	const query = `
		UPDATE queues q
		SET queue_status = 'DONE', completed_at = NOW(), updated_at = NOW()
		FROM bookings b, schedules s, polyclinics p, doctors d
		WHERE q.booking_id = b.id AND b.uid = $1 AND s.id = q.schedule_id
		  AND p.id = s.polyclinic_id AND d.id = s.doctor_id
		  AND ` + queueCallEligible + ` AND q.queue_status = 'CALLED'
		  AND (NOT $2 OR s.polyclinic_id = $3)`
	result, err := r.pool.Exec(ctx, query, bookingUID, user.Role == domain.RolePerawat, user.PolyclinicID)
	if err == nil && result.RowsAffected() == 0 {
		return ErrQueueStatus
	}
	return err
}
