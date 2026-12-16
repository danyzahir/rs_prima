package postgres

import (
	"context"
	"fmt"
)

// AdminScheduleDTO matches frontend MasterScheduleRecord.
type AdminScheduleDTO struct {
	ID                string `json:"id"`
	DoctorInitials    string `json:"doctorInitials"`
	DoctorName        string `json:"doctorName"`
	Specialization    string `json:"specialization"`
	PolyclinicName    string `json:"polyclinicName"`
	RoomShort         string `json:"roomShort"`
	PracticeDate      string `json:"practiceDate"`
	SessionName       string `json:"sessionName"`
	TimeRange         string `json:"timeRange"`
	BookingClosesAt   int64  `json:"bookingClosesAt,omitempty"`
	CheckInClosesAt   int64  `json:"checkInClosesAt,omitempty"`
	BookingCutoffTime string `json:"bookingCutoffTime,omitempty"`
	CheckInCutoffTime string `json:"checkInCutoffTime,omitempty"`
	BookingClosed     bool   `json:"bookingClosed,omitempty"`
	UMUMBooked        int    `json:"umumBooked"`
	UMUMTotal         int    `json:"umumTotal"`
	VIPBooked         int    `json:"vipBooked"`
	VIPTotal          int    `json:"vipTotal"`
	IsActive          bool   `json:"isActive"`
	RepeatWeekly      bool   `json:"repeatWeekly"`
}

const scheduleHasBookings = `EXISTS (
	SELECT 1 FROM bookings b WHERE b.schedule_id = s.id AND NOT b.is_deleted AND b.booking_status <> 'CANCELLED'
)`

func (r *AdminRepository) ListSchedules(ctx context.Context, bookableOnly bool) ([]AdminScheduleDTO, error) {
	const query = `
		SELECT s.uid, d.initials, d.full_name, d.specialization, p.name, p.room_number,
		       TO_CHAR(s.practice_date, 'YYYY-MM-DD'),
		       TO_CHAR(s.start_time, 'HH24:MI'), TO_CHAR(s.end_time, 'HH24:MI'),
		       s.is_active, s.booking_closed, ` + scheduleClosesAtMillis + `, ` + checkInClosesAtMillis + `,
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
		    AND d.polyclinic_id = s.polyclinic_id AND s.end_time > s.start_time
		    AND ` + scheduleClosesAtJakarta + ` > s.practice_date::timestamp))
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
			&item.PracticeDate, &startHM, &endHM, &item.IsActive, &item.BookingClosed, &item.BookingClosesAt, &item.CheckInClosesAt,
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
