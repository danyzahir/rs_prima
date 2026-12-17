package postgres

import (
	"context"

	"rs-prima-backend/internal/domain"
)

type QueuePolyclinicDTO struct {
	ID         int64  `json:"id"`
	Code       string `json:"code"`
	Name       string `json:"name"`
	RoomNumber string `json:"roomNumber"`
}

type QueueDoctorDTO struct {
	ID             int64  `json:"id"`
	Initials       string `json:"initials"`
	FullName       string `json:"fullName"`
	Specialization string `json:"specialization"`
	PolyclinicID   int64  `json:"polyclinicId"`
}

type QueueScheduleQuotaDTO struct {
	ScheduleUID     string `json:"scheduleUid"`
	DoctorInitials  string `json:"doctorInitials"`
	PolyclinicID    int64  `json:"polyclinicId"`
	PracticeDate    string `json:"practiceDate"`
	PracticeStart   string `json:"practiceStart"`
	SessionName     string `json:"sessionName"`
	PatientType     string `json:"patientType"`
	TotalQuota      int    `json:"totalQuota"`
	BookedCount     int    `json:"bookedCount"`
	RemainingQuota  int    `json:"remainingQuota"`
	BookingClosesAt int64  `json:"bookingClosesAt"`
}

type QueueQuotaTotalsDTO struct {
	PatientType    string `json:"patientType"`
	TotalQuota     int64  `json:"totalQuota"`
	BookedCount    int64  `json:"bookedCount"`
	RemainingQuota int64  `json:"remainingQuota"`
}

const scheduleClosesAtJakarta = `(s.practice_date + s.booking_cutoff_time)`
const checkInClosesAtJakarta = `(s.practice_date + s.checkin_cutoff_time)`
const scheduleClosesAtMillis = `(EXTRACT(EPOCH FROM (` + scheduleClosesAtJakarta + ` AT TIME ZONE 'Asia/Jakarta')) * 1000)::bigint`
const checkInClosesAtMillis = `(EXTRACT(EPOCH FROM (` + checkInClosesAtJakarta + ` AT TIME ZONE 'Asia/Jakarta')) * 1000)::bigint`

const activeScheduleQuotas = `
	FROM schedule_quotas sq
	JOIN schedules s ON s.id = sq.schedule_id AND s.is_deleted = FALSE AND s.is_active = TRUE AND NOT s.booking_closed
	JOIN doctors d ON d.id = s.doctor_id AND d.is_active AND NOT d.is_deleted AND d.polyclinic_id = s.polyclinic_id
	JOIN polyclinics p ON p.id = s.polyclinic_id AND p.is_active AND NOT p.is_deleted
	WHERE sq.is_deleted = FALSE AND sq.is_active = TRUE
	  AND s.practice_date >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date
	  AND s.end_time > s.start_time
	  AND ` + scheduleClosesAtJakarta + ` > s.practice_date::timestamp`

type QueueStateDTO struct {
	Polyclinics     []QueuePolyclinicDTO    `json:"polyclinics"`
	Doctors         []QueueDoctorDTO        `json:"doctors"`
	Bookings        []QueueBookingDTO       `json:"bookings"`
	Quotas          []QueueScheduleQuotaDTO `json:"quotas"`
	QuotaTotals     []QueueQuotaTotalsDTO   `json:"quotaTotals,omitempty"`
	OpenCounters    []string                `json:"openCounters,omitempty"`
	OperatorCounter string                  `json:"operatorCounter,omitempty"`
}

func (r *QueueRepository) GetStateWithQuotaSummary(ctx context.Context, user *domain.AuthenticatedUser) (*QueueStateDTO, error) {
	state, err := r.GetState(ctx, user, false)
	if err != nil {
		return nil, err
	}
	state.QuotaTotals, err = r.listQuotaTotals(ctx)
	return state, err
}

func (r *QueueRepository) GetState(ctx context.Context, user *domain.AuthenticatedUser, includeQuotas bool) (*QueueStateDTO, error) {
	state := &QueueStateDTO{
		Polyclinics: make([]QueuePolyclinicDTO, 0),
		Doctors:     make([]QueueDoctorDTO, 0),
		Quotas:      make([]QueueScheduleQuotaDTO, 0),
	}
	isDeskUser := user.Role == domain.RoleAdmin || user.Role == domain.RolePetugasLoket
	openCounters, err := r.readOpenCounters(ctx, user)
	if err != nil {
		return nil, err
	}
	if isDeskUser {
		state.OperatorCounter = user.CounterNumber
		state.OpenCounters = openCounters
	}

	pRows, err := r.pool.Query(ctx, `SELECT id, code, name, room_number FROM polyclinics WHERE is_deleted = FALSE AND is_active = TRUE ORDER BY id`)
	if err != nil {
		return nil, err
	}
	for pRows.Next() {
		var p QueuePolyclinicDTO
		if err := pRows.Scan(&p.ID, &p.Code, &p.Name, &p.RoomNumber); err != nil {
			pRows.Close()
			return nil, err
		}
		state.Polyclinics = append(state.Polyclinics, p)
	}
	pRows.Close()

	dRows, err := r.pool.Query(ctx, `SELECT id, initials, full_name, specialization, COALESCE(polyclinic_id, 0) FROM doctors WHERE is_deleted = FALSE AND is_active = TRUE ORDER BY id`)
	if err != nil {
		return nil, err
	}
	for dRows.Next() {
		var d QueueDoctorDTO
		if err := dRows.Scan(&d.ID, &d.Initials, &d.FullName, &d.Specialization, &d.PolyclinicID); err != nil {
			dRows.Close()
			return nil, err
		}
		state.Doctors = append(state.Doctors, d)
	}
	dRows.Close()

	state.Bookings, err = r.listBookings(ctx, user, openCounters, "", "")
	if err != nil {
		return nil, err
	}
	if !includeQuotas {
		return state, nil
	}

	const qQuery = `
		SELECT s.uid, d.initials, s.polyclinic_id, TO_CHAR(s.practice_date, 'YYYY-MM-DD'),
		       sq.patient_type, sq.total_quota, sq.booked_count, sq.remaining_quota,
		       TO_CHAR(s.start_time, 'HH24:MI'), ` + scheduleClosesAtMillis + activeScheduleQuotas + `
		ORDER BY s.start_time, s.id`
	qRows, err := r.pool.Query(ctx, qQuery)
	if err != nil {
		return nil, err
	}
	defer qRows.Close()
	for qRows.Next() {
		var q QueueScheduleQuotaDTO
		var startHM string
		if err := qRows.Scan(&q.ScheduleUID, &q.DoctorInitials, &q.PolyclinicID, &q.PracticeDate, &q.PatientType, &q.TotalQuota, &q.BookedCount, &q.RemainingQuota, &startHM, &q.BookingClosesAt); err != nil {
			return nil, err
		}
		q.SessionName = inferSessionName(startHM)
		q.PracticeStart = startHM
		state.Quotas = append(state.Quotas, q)
	}
	return state, qRows.Err()
}

func (r *QueueRepository) listQuotaTotals(ctx context.Context) ([]QueueQuotaTotalsDTO, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT sq.patient_type, SUM(sq.total_quota), SUM(sq.booked_count), SUM(sq.remaining_quota)
		`+activeScheduleQuotas+` GROUP BY sq.patient_type`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	totals := make([]QueueQuotaTotalsDTO, 0, 2)
	for rows.Next() {
		var item QueueQuotaTotalsDTO
		if err := rows.Scan(&item.PatientType, &item.TotalQuota, &item.BookedCount, &item.RemainingQuota); err != nil {
			return nil, err
		}
		totals = append(totals, item)
	}
	return totals, rows.Err()
}

func (r *QueueRepository) readOpenCounters(ctx context.Context, user *domain.AuthenticatedUser) ([]string, error) {
	if user.Role == domain.RolePerawat || user.Role == domain.RoleDokter {
		return []string{}, nil
	}
	var counters []string
	err := r.pool.QueryRow(ctx, `SELECT ARRAY(`+openCounterNumbers+`)`).Scan(&counters)
	return counters, err
}
