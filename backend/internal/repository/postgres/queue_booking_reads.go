package postgres

import (
	"context"
	"time"

	"rs-prima-backend/internal/domain"
)

type QueueBookingDTO struct {
	ID                 string  `json:"id"`
	BookingCode        string  `json:"bookingCode"`
	QueueCode          string  `json:"queueCode"`
	QueueNumber        int     `json:"queueNumber"`
	CounterNumber      string  `json:"counterNumber,omitempty"`
	PatientName        string  `json:"patientName"`
	IdentityPending    bool    `json:"identityPending"`
	NIK                string  `json:"nik"`
	MedicalRecordNo    string  `json:"medicalRecordNo"`
	BirthDate          string  `json:"birthDate"`
	Gender             string  `json:"gender"`
	Phone              string  `json:"phone"`
	Address            string  `json:"address"`
	PatientType        string  `json:"patientType"`
	PolyclinicID       int64   `json:"polyclinicId"`
	PolyclinicName     string  `json:"polyclinicName"`
	RoomNumber         string  `json:"roomNumber"`
	DoctorInitials     string  `json:"doctorInitials"`
	DoctorName         string  `json:"doctorName"`
	VisitDate          string  `json:"visitDate"`
	PracticeStart      string  `json:"practiceStart,omitempty"`
	PracticeEndsAt     int64   `json:"practiceEndsAt,omitempty"`
	CheckInClosesAt    int64   `json:"checkInClosesAt,omitempty"`
	CheckInOpensAt     int64   `json:"checkInOpensAt,omitempty"`
	RescheduledAt      int64   `json:"rescheduledAt,omitempty"`
	SessionName        string  `json:"sessionName"`
	Complaint          string  `json:"complaint"`
	BookingStatus      string  `json:"bookingStatus"`
	CancellationReason *string `json:"cancellationReason,omitempty"`
	QueueStatus        string  `json:"queueStatus"`
	BookedTimeLabel    string  `json:"bookedTimeLabel"`
	CheckedInLabel     *string `json:"checkedInLabel,omitempty"`
	CurrentQueueCode   string  `json:"currentQueueCode,omitempty"`
	CallCount          int     `json:"callCount"`
	LastCalledTime     *string `json:"lastCalledTime,omitempty"`
	LastCalledAt       int64   `json:"lastCalledAt,omitempty"`
	CalledByOfficer    *string `json:"calledByOfficer,omitempty"`
}

func (r *QueueRepository) FindBookingByCode(ctx context.Context, user *domain.AuthenticatedUser, code string) (*QueueBookingDTO, error) {
	counters, err := r.readOpenCounters(ctx, user)
	if err != nil {
		return nil, err
	}
	bookings, err := r.listBookings(ctx, user, counters, code, "")
	if err != nil || len(bookings) == 0 {
		return nil, err
	}
	booking := &bookings[0]
	if user.Role == domain.RolePetugasLoket && booking.CounterNumber != "" && booking.CounterNumber != user.CounterNumber {
		// The other desk only needs enough information to direct the patient.
		return &QueueBookingDTO{ID: booking.ID, BookingCode: booking.BookingCode, QueueCode: booking.QueueCode, CounterNumber: booking.CounterNumber}, nil
	}
	return booking, nil
}

func (r *QueueRepository) SearchBookingHistory(ctx context.Context, user *domain.AuthenticatedUser, search string) ([]QueueBookingDTO, error) {
	counters, err := r.readOpenCounters(ctx, user)
	if err != nil {
		return nil, err
	}
	return r.listBookings(ctx, user, counters, "", search)
}

func (r *QueueRepository) listBookings(ctx context.Context, user *domain.AuthenticatedUser, openCounters []string, code, search string) ([]QueueBookingDTO, error) {
	isPatient := user.Role == domain.RoleUser
	isNurse := user.Role == domain.RolePerawat
	hideDetails := isPatient || isNurse || user.Role == domain.RoleDokter
	bQuery := `
		WITH open_desks AS (SELECT $8::text[] AS numbers)
		SELECT b.uid, b.booking_code, q.queue_code, q.queue_number,
		       COALESCE(pt.full_name, patient_account.full_name, booker.full_name), b.patient_id IS NULL,
		       CASE WHEN $1 THEN '' ELSE COALESCE(pt.nik, patient_account.patient_nik, '') END,
		       COALESCE(pt.medical_record_no, ''),
		       CASE WHEN $1 THEN '' ELSE COALESCE(TO_CHAR(COALESCE(pt.date_of_birth, patient_account.patient_birth_date), 'YYYY-MM-DD'), '') END,
		       CASE COALESCE(pt.gender, patient_account.patient_gender) WHEN 'P' THEN 'Perempuan' WHEN 'L' THEN 'Laki-laki' ELSE '' END,
		       CASE WHEN $1 THEN '' ELSE COALESCE(NULLIF(pt.phone, ''), patient_account.patient_phone, '') END,
		       CASE WHEN $1 THEN '' ELSE COALESCE(pt.address, patient_account.patient_address, '') END, b.patient_type,
		       p.id, p.name, p.room_number,
		       d.initials, d.full_name,
		       TO_CHAR(s.practice_date, 'YYYY-MM-DD'),
		       TO_CHAR(s.start_time, 'HH24:MI'),
		       ` + checkInClosesAtMillis + `, ` + practiceEndsAtMillis + `, ` + checkInOpensAtMillis("b.patient_type") + `,
		       CASE WHEN $1 AND NOT $2 THEN '' ELSE COALESCE(b.complaint, '') END,
		       b.booking_status, CASE WHEN $1 AND NOT $2 THEN NULL ELSE b.cancellation_reason END,
		       q.queue_status, b.booked_at, b.rescheduled_at, q.checked_in_at, q.call_count, q.called_at, q.called_by_officer,
		       desk.number,
		       CASE WHEN $2 THEN COALESCE((
		           SELECT q2.queue_code FROM queues q2
		           WHERE q2.schedule_id = s.id AND q2.queue_status = 'CALLED' AND q2.is_deleted = FALSE
		             AND ` + practiceEndsAtJakarta + ` > (statement_timestamp() AT TIME ZONE 'Asia/Jakarta')
		           ORDER BY q2.called_at DESC NULLS LAST, q2.id DESC LIMIT 1
		       ), '') ELSE '' END
		FROM bookings b
		JOIN queues q ON q.booking_id = b.id AND q.is_deleted = FALSE
		CROSS JOIN open_desks
		CROSS JOIN LATERAL (SELECT ` + effectiveWaitingCounter + ` AS number) desk
		LEFT JOIN patients pt ON pt.id = b.patient_id
		JOIN users booker ON booker.id = b.registered_by_user_id
		LEFT JOIN users patient_account ON patient_account.id = b.booked_by_patient_user_id
		  AND b.patient_id IS NULL AND patient_account.role = 'USER' AND NOT patient_account.is_deleted
		  AND NOT $1 AND ($6 OR ($7 <> '' AND desk.number IN ('', $7)))
		JOIN schedules s ON s.id = b.schedule_id
		JOIN polyclinics p ON p.id = s.polyclinic_id
		JOIN doctors d ON d.id = s.doctor_id
		WHERE b.is_deleted = FALSE
		  AND (
		    ($9 <> '' AND (b.booking_code = UPPER($9) OR b.uid = LOWER($9)))
		    OR ($10 <> '' AND s.practice_date < (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date
		      AND b.booking_status <> 'BOOKED' AND ($6 OR desk.number IN ('', $7))
		      AND STRPOS(LOWER(CONCAT_WS(' ', COALESCE(pt.full_name, patient_account.full_name, booker.full_name),
		        COALESCE(pt.nik, patient_account.patient_nik), pt.medical_record_no, b.booking_code, q.queue_code)), LOWER($10)) > 0)
		    OR ($9 = '' AND $10 = '' AND ($2 OR b.booking_status = 'BOOKED'
		      OR s.practice_date >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date))
		  )
		  AND (NOT $2 OR b.booked_by_patient_user_id = (SELECT id FROM users WHERE uid = $3))
		  AND (NOT $4 OR p.id = $5)
		  AND (NOT $11 OR $9 <> '' OR desk.number IN ('', $7))
		ORDER BY (b.booking_code = UPPER($9)) DESC, b.id DESC
		LIMIT CASE WHEN $9 <> '' THEN 1 WHEN $10 <> '' THEN 100 END`
	bRows, err := r.pool.Query(ctx, bQuery, hideDetails, isPatient, user.UID, isNurse, user.PolyclinicID, user.Role == domain.RoleAdmin, user.CounterNumber, openCounters, code, search, user.Role == domain.RolePetugasLoket)
	if err != nil {
		return nil, err
	}
	defer bRows.Close()

	bookings := make([]QueueBookingDTO, 0)
	for bRows.Next() {
		var item QueueBookingDTO
		var startHM string
		var bookedAt time.Time
		var checkedInAt, calledAt, rescheduledAt *time.Time
		if err := bRows.Scan(
			&item.ID, &item.BookingCode, &item.QueueCode, &item.QueueNumber,
			&item.PatientName, &item.IdentityPending, &item.NIK, &item.MedicalRecordNo, &item.BirthDate,
			&item.Gender, &item.Phone, &item.Address, &item.PatientType,
			&item.PolyclinicID, &item.PolyclinicName, &item.RoomNumber,
			&item.DoctorInitials, &item.DoctorName,
			&item.VisitDate, &startHM, &item.CheckInClosesAt, &item.PracticeEndsAt, &item.CheckInOpensAt,
			&item.Complaint, &item.BookingStatus, &item.CancellationReason,
			&item.QueueStatus, &bookedAt, &rescheduledAt, &checkedInAt, &item.CallCount, &calledAt, &item.CalledByOfficer,
			&item.CounterNumber, &item.CurrentQueueCode,
		); err != nil {
			return nil, err
		}
		item.PracticeStart = startHM
		item.SessionName = inferSessionName(startHM)
		item.BookedTimeLabel = bookedAt.In(wib).Format("02 Jan • 15:04 WIB")
		if rescheduledAt != nil {
			item.RescheduledAt = rescheduledAt.UnixMilli()
		}
		if checkedInAt != nil {
			lbl := checkedInAt.In(wib).Format("15:04 WIB")
			if item.CounterNumber != "" {
				lbl = item.CounterNumber + " • " + lbl
			}
			item.CheckedInLabel = &lbl
		}
		if calledAt != nil {
			hm := calledAt.In(wib).Format("15:04")
			item.LastCalledTime = &hm
			item.LastCalledAt = calledAt.UnixMilli()
		}
		bookings = append(bookings, item)
	}
	return bookings, bRows.Err()
}
