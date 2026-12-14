package postgres

import (
	"context"

	"rs-prima-backend/internal/domain"
)

type QueueTVRoom struct {
	ID                     int64    `json:"id"`
	PolyclinicName         string   `json:"polyclinicName"`
	RoomNumber             string   `json:"roomNumber"`
	QueueCode              string   `json:"queueCode"`
	PracticeStart          string   `json:"practiceStart,omitempty"`
	UpcomingQueueCodes     []string `json:"upcomingQueueCodes"`
	UpcomingPracticeStarts []string `json:"upcomingPracticeStarts"`
}

func (r *QueueRepository) ListTVRooms(ctx context.Context, user *domain.AuthenticatedUser) ([]QueueTVRoom, error) {
	const query = `
		SELECT p.id, p.name, p.room_number, COALESCE(current_call.queue_code, ''),
		       COALESCE(current_call.practice_start, ''), next_calls.codes, next_calls.practice_starts
		FROM polyclinics p
		CROSS JOIN LATERAL (
			SELECT COALESCE(ARRAY_AGG(queue_code ORDER BY position), ARRAY[]::text[]) AS codes,
			       COALESCE(ARRAY_AGG(practice_start ORDER BY position), ARRAY[]::text[]) AS practice_starts
			FROM (
				SELECT q.queue_code::text, TO_CHAR(s.start_time, 'HH24:MI') AS practice_start,
				       ROW_NUMBER() OVER (ORDER BY ` + queueNextCallOrder + `) AS position
				FROM queues q
				JOIN schedules s ON s.id = q.schedule_id
				JOIN doctors d ON d.id = s.doctor_id
				JOIN bookings b ON b.id = q.booking_id
				WHERE s.polyclinic_id = p.id AND ` + queueCallEligible + `
				  AND ` + queueReadyForNextCall + `
				ORDER BY position LIMIT 4
			) upcoming
		) AS next_calls
		LEFT JOIN LATERAL (
			SELECT q.queue_code, TO_CHAR(s.start_time, 'HH24:MI') AS practice_start
			FROM queues q
			JOIN schedules s ON s.id = q.schedule_id
			JOIN doctors d ON d.id = s.doctor_id
			JOIN bookings b ON b.id = q.booking_id
			WHERE s.polyclinic_id = p.id
			  AND ` + queueCallEligible + ` AND q.queue_status = 'CALLED'
			ORDER BY q.called_at DESC NULLS LAST, q.id DESC LIMIT 1
		) AS current_call ON TRUE
		WHERE p.is_active AND NOT p.is_deleted AND (NOT $1 OR p.id = $2)
		ORDER BY p.room_number, p.id`
	rows, err := r.pool.Query(ctx, query, user.Role == domain.RolePerawat, user.PolyclinicID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	rooms := make([]QueueTVRoom, 0)
	for rows.Next() {
		var room QueueTVRoom
		if err := rows.Scan(&room.ID, &room.PolyclinicName, &room.RoomNumber, &room.QueueCode, &room.PracticeStart, &room.UpcomingQueueCodes, &room.UpcomingPracticeStarts); err != nil {
			return nil, err
		}
		rooms = append(rooms, room)
	}
	return rooms, rows.Err()
}
