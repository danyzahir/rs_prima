package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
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

type QueueBookingDTO struct {
	ID                 string  `json:"id"`
	BookingCode        string  `json:"bookingCode"`
	QueueCode          string  `json:"queueCode"`
	QueueNumber        int     `json:"queueNumber"`
	PatientName        string  `json:"patientName"`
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
	SessionName        string  `json:"sessionName"`
	Complaint          string  `json:"complaint"`
	BookingStatus      string  `json:"bookingStatus"`
	CancellationReason *string `json:"cancellationReason,omitempty"`
	QueueStatus        string  `json:"queueStatus"`
	BookedTimeLabel    string  `json:"bookedTimeLabel"`
	CheckedInLabel     *string `json:"checkedInLabel,omitempty"`
	CallCount          int     `json:"callCount"`
	LastCalledTime     *string `json:"lastCalledTime,omitempty"`
	CalledByOfficer    *string `json:"calledByOfficer,omitempty"`
}

type CreateBookingInputDTO struct {
	PatientType     string `json:"patientType"`
	NIK             string `json:"nik"`
	MedicalRecordNo string `json:"medicalRecordNo"`
	PatientName     string `json:"patientName"`
	BirthDate       string `json:"birthDate"`
	Gender          string `json:"gender"`
	Phone           string `json:"phone"`
	Address         string `json:"address"`
	PolyclinicID    int64  `json:"polyclinicId"`
	VisitDate       string `json:"visitDate"`
	SessionName     string `json:"sessionName"`
	DoctorInitials  string `json:"doctorInitials"`
	Complaint       string `json:"complaint"`
}

type QueueScheduleQuotaDTO struct {
	ScheduleUID    string `json:"scheduleUid"`
	DoctorInitials string `json:"doctorInitials"`
	PolyclinicID   int64  `json:"polyclinicId"`
	PracticeDate   string `json:"practiceDate"`
	PatientType    string `json:"patientType"`
	TotalQuota     int    `json:"totalQuota"`
	BookedCount    int    `json:"bookedCount"`
	RemainingQuota int    `json:"remainingQuota"`
}

type QueueStateDTO struct {
	Polyclinics []QueuePolyclinicDTO      `json:"polyclinics"`
	Doctors     []QueueDoctorDTO          `json:"doctors"`
	Bookings    []QueueBookingDTO         `json:"bookings"`
	Quotas      []QueueScheduleQuotaDTO   `json:"quotas"`
}

type QueueRepository struct {
	pool *pgxpool.Pool
}

func NewQueueRepository(pool *pgxpool.Pool) *QueueRepository {
	return &QueueRepository{pool: pool}
}

func (r *QueueRepository) GetState(ctx context.Context) (*QueueStateDTO, error) {
	state := &QueueStateDTO{
		Polyclinics: make([]QueuePolyclinicDTO, 0),
		Doctors:     make([]QueueDoctorDTO, 0),
		Bookings:    make([]QueueBookingDTO, 0),
		Quotas:      make([]QueueScheduleQuotaDTO, 0),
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

	const bQuery = `
		SELECT b.uid, b.booking_code, q.queue_code, q.queue_number,
		       pt.full_name, pt.nik, pt.medical_record_no, TO_CHAR(pt.date_of_birth, 'YYYY-MM-DD'),
		       CASE WHEN pt.gender = 'P' THEN 'Perempuan' ELSE 'Laki-laki' END,
		       pt.phone, pt.address, b.patient_type,
		       p.id, p.name, p.room_number,
		       d.initials, d.full_name,
		       TO_CHAR(s.practice_date, 'YYYY-MM-DD'),
		       TO_CHAR(s.start_time, 'HH24:MI'),
		       COALESCE(b.complaint, ''), b.booking_status, b.cancellation_reason,
		       q.queue_status, b.booked_at, q.checked_in_at, q.call_count, q.called_at, q.called_by_officer
		FROM bookings b
		JOIN queues q ON q.booking_id = b.id AND q.is_deleted = FALSE
		JOIN patients pt ON pt.id = b.patient_id
		JOIN schedules s ON s.id = b.schedule_id
		JOIN polyclinics p ON p.id = s.polyclinic_id
		JOIN doctors d ON d.id = s.doctor_id
		WHERE b.is_deleted = FALSE
		ORDER BY b.id DESC`
	bRows, err := r.pool.Query(ctx, bQuery)
	if err != nil {
		return nil, err
	}
	defer bRows.Close()

	for bRows.Next() {
		var item QueueBookingDTO
		var startHM string
		var bookedAt time.Time
		var checkedInAt, calledAt *time.Time
		if err := bRows.Scan(
			&item.ID, &item.BookingCode, &item.QueueCode, &item.QueueNumber,
			&item.PatientName, &item.NIK, &item.MedicalRecordNo, &item.BirthDate,
			&item.Gender, &item.Phone, &item.Address, &item.PatientType,
			&item.PolyclinicID, &item.PolyclinicName, &item.RoomNumber,
			&item.DoctorInitials, &item.DoctorName,
			&item.VisitDate, &startHM,
			&item.Complaint, &item.BookingStatus, &item.CancellationReason,
			&item.QueueStatus, &bookedAt, &checkedInAt, &item.CallCount, &calledAt, &item.CalledByOfficer,
		); err != nil {
			return nil, err
		}
		item.SessionName = inferSessionName(startHM)
		item.BookedTimeLabel = bookedAt.Local().Format("02 Jan • 15:04 WIB")
		if checkedInAt != nil {
			lbl := "Loket 1 • " + checkedInAt.Local().Format("15:04 WIB")
			item.CheckedInLabel = &lbl
		}
		if calledAt != nil {
			hm := calledAt.Local().Format("15:04")
			item.LastCalledTime = &hm
		}
		state.Bookings = append(state.Bookings, item)
	}
	if err := bRows.Err(); err != nil {
		return nil, err
	}

	const qQuery = `
		SELECT s.uid, d.initials, s.polyclinic_id, TO_CHAR(s.practice_date, 'YYYY-MM-DD'),
		       sq.patient_type, sq.total_quota, sq.booked_count, sq.remaining_quota
		FROM schedule_quotas sq
		JOIN schedules s ON s.id = sq.schedule_id AND s.is_deleted = FALSE AND s.is_active = TRUE
		JOIN doctors d ON d.id = s.doctor_id AND d.is_deleted = FALSE
		WHERE sq.is_deleted = FALSE AND sq.is_active = TRUE`
	qRows, err := r.pool.Query(ctx, qQuery)
	if err != nil {
		return nil, err
	}
	defer qRows.Close()
	for qRows.Next() {
		var q QueueScheduleQuotaDTO
		if err := qRows.Scan(&q.ScheduleUID, &q.DoctorInitials, &q.PolyclinicID, &q.PracticeDate, &q.PatientType, &q.TotalQuota, &q.BookedCount, &q.RemainingQuota); err != nil {
			return nil, err
		}
		state.Quotas = append(state.Quotas, q)
	}
	return state, qRows.Err()
}

func (r *QueueRepository) CreateBooking(ctx context.Context, registeredByUID string, input CreateBookingInputDTO) (*QueueBookingDTO, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	var officerID int64
	if err := tx.QueryRow(ctx, `SELECT id FROM users WHERE uid = $1 AND is_deleted = FALSE`, registeredByUID).Scan(&officerID); err != nil {
		if err := tx.QueryRow(ctx, `SELECT id FROM users WHERE is_deleted = FALSE ORDER BY id LIMIT 1`).Scan(&officerID); err != nil {
			return nil, fmt.Errorf("akun petugas tidak ditemukan: %w", err)
		}
	}

	patientType := "UMUM"
	if strings.EqualFold(strings.TrimSpace(input.PatientType), "VIP") {
		patientType = "VIP"
	}
	var catID int64
	if err := tx.QueryRow(ctx, `SELECT id FROM patient_categories WHERE code = $1 LIMIT 1`, patientType).Scan(&catID); err != nil {
		return nil, err
	}

	// Upsert patient by NIK
	var patientID int64
	err = tx.QueryRow(ctx, `SELECT id FROM patients WHERE nik = $1 AND is_deleted = FALSE LIMIT 1`, strings.TrimSpace(input.NIK)).Scan(&patientID)
	if errors.Is(err, pgx.ErrNoRows) {
		rm := strings.TrimSpace(input.MedicalRecordNo)
		if rm == "" {
			rm = fmt.Sprintf("RM-%d", time.Now().Unix()%1000000)
		}
		err = tx.QueryRow(ctx, `
			INSERT INTO patients (uid, category_id, nik, full_name, medical_record_no, address, gender, date_of_birth, phone)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8::date, $9)
			RETURNING id`,
			uuid.NewString(), catID, strings.TrimSpace(input.NIK), strings.TrimSpace(input.PatientName),
			rm, strings.TrimSpace(input.Address), normalizeGender(input.Gender), normalizeDate(input.BirthDate), strings.TrimSpace(input.Phone),
		).Scan(&patientID)
	} else if err == nil {
		_, _ = tx.Exec(ctx, `UPDATE patients SET category_id = $1, updated_at = NOW() WHERE id = $2`, catID, patientID)
	}
	if err != nil {
		return nil, err
	}

	var poliID int64
	var poliName, roomNumber string
	if err := tx.QueryRow(ctx, `SELECT id, name, room_number FROM polyclinics WHERE id = $1 AND is_deleted = FALSE AND is_active = TRUE`, input.PolyclinicID).Scan(&poliID, &poliName, &roomNumber); err != nil {
		return nil, fmt.Errorf("poliklinik tidak aktif atau tidak ditemukan")
	}

	var doctorID, doctorPoliID int64
	var doctorName, doctorInitials string
	if err := tx.QueryRow(ctx, `SELECT id, full_name, initials, COALESCE(polyclinic_id, 0) FROM doctors WHERE UPPER(initials) = UPPER($1) AND is_deleted = FALSE AND is_active = TRUE LIMIT 1`, strings.TrimSpace(input.DoctorInitials)).Scan(&doctorID, &doctorName, &doctorInitials, &doctorPoliID); err != nil {
		return nil, fmt.Errorf("dokter %q tidak aktif atau tidak ditemukan", input.DoctorInitials)
	}
	if doctorPoliID != poliID {
		return nil, fmt.Errorf("dokter %q tidak bertugas di poliklinik yang dipilih", doctorName)
	}

	visitDate := normalizeDate(input.VisitDate)
	startHM, endHM := parseTimeRange("", input.SessionName)

	// Find or create schedule for doctor + poli + date
	var scheduleID int64
	err = tx.QueryRow(ctx, `
		SELECT id FROM schedules
		WHERE doctor_id = $1 AND polyclinic_id = $2 AND practice_date = $3::date AND is_deleted = FALSE
		LIMIT 1`, doctorID, poliID, visitDate).Scan(&scheduleID)
	if errors.Is(err, pgx.ErrNoRows) {
		err = tx.QueryRow(ctx, `
			INSERT INTO schedules (uid, doctor_id, polyclinic_id, practice_date, start_time, end_time, is_active)
			VALUES ($1, $2, $3, $4::date, $5::time, $6::time, TRUE)
			RETURNING id`, uuid.NewString(), doctorID, poliID, visitDate, startHM, endHM).Scan(&scheduleID)
	}
	if err != nil {
		return nil, err
	}

	// Find or create quota for schedule + patientType
	var quotaID int64
	err = tx.QueryRow(ctx, `SELECT id FROM schedule_quotas WHERE schedule_id = $1 AND patient_type = $2 AND is_deleted = FALSE LIMIT 1`, scheduleID, patientType).Scan(&quotaID)
	if errors.Is(err, pgx.ErrNoRows) {
		defaultTotal := 25
		if patientType == "VIP" {
			defaultTotal = 10
		}
		err = tx.QueryRow(ctx, `
			INSERT INTO schedule_quotas (uid, schedule_id, category_id, patient_type, total_quota, booked_count, remaining_quota, is_active)
			VALUES ($1, $2, $3, $4, $5, 0, $5, TRUE)
			RETURNING id`, uuid.NewString(), scheduleID, catID, patientType, defaultTotal).Scan(&quotaID)
	}
	if err != nil {
		return nil, err
	}

	if _, err := tx.Exec(ctx, `
		UPDATE schedule_quotas
		SET booked_count = booked_count + 1, remaining_quota = GREATEST(remaining_quota - 1, 0), updated_at = NOW()
		WHERE id = $1`, quotaID); err != nil {
		return nil, err
	}

	// Determine VIP block ceiling so VIP takes 1..vipTotal and UMUM starts at vipTotal+1
	// (if VIP remaining slots were released to UMUM, vipTotal == vipBooked, so UMUM fills the released slots)
	var vipTotal int
	_ = tx.QueryRow(ctx, `SELECT COALESCE(total_quota, 0) FROM schedule_quotas WHERE schedule_id = $1 AND patient_type = 'VIP' AND is_deleted = FALSE LIMIT 1`, scheduleID).Scan(&vipTotal)

	usedRows, err := tx.Query(ctx, `
		SELECT q.queue_number
		FROM queues q
		JOIN bookings b ON b.id = q.booking_id
		WHERE q.schedule_id = $1 AND q.is_deleted = FALSE AND b.is_deleted = FALSE AND b.booking_status <> 'CANCELLED'`, scheduleID)
	if err != nil {
		return nil, err
	}
	usedNums := make(map[int]bool)
	for usedRows.Next() {
		var num int
		if err := usedRows.Scan(&num); err == nil {
			usedNums[num] = true
		}
	}
	usedRows.Close()

	startNum := 1
	if patientType == "UMUM" {
		startNum = vipTotal + 1
	}
	nextQueueNum := startNum
	for usedNums[nextQueueNum] {
		nextQueueNum++
	}
	queueCode := fmt.Sprintf("%s-%02d", doctorInitials, nextQueueNum)
	bookingCode := fmt.Sprintf("BK-%s-%04d", time.Now().Format("20060102"), time.Now().UnixNano()%10000)
	bookingUID := uuid.NewString()
	now := time.Now()

	var bookingID int64
	complaint := strings.TrimSpace(input.Complaint)
	if complaint == "" {
		complaint = "Konsultasi poliklinik rawat jalan."
	}
	if err := tx.QueryRow(ctx, `
		INSERT INTO bookings (uid, booking_code, patient_id, schedule_id, quota_id, registered_by_user_id, patient_type, complaint, booking_status, booked_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'BOOKED', $9)
		RETURNING id`,
		bookingUID, bookingCode, patientID, scheduleID, quotaID, officerID, patientType, complaint, now,
	).Scan(&bookingID); err != nil {
		return nil, err
	}

	priority := 0
	if patientType == "VIP" {
		priority = 1
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO queues (uid, booking_id, schedule_id, doctor_initials, queue_number, queue_code, patient_type, priority_level, queue_status)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'WAITING')`,
		uuid.NewString(), bookingID, scheduleID, doctorInitials, nextQueueNum, queueCode, patientType, priority,
	); err != nil {
		return nil, err
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}

	return &QueueBookingDTO{
		ID:              bookingUID,
		BookingCode:     bookingCode,
		QueueCode:       queueCode,
		QueueNumber:     nextQueueNum,
		PatientName:     strings.TrimSpace(input.PatientName),
		NIK:             strings.TrimSpace(input.NIK),
		MedicalRecordNo: strings.TrimSpace(input.MedicalRecordNo),
		BirthDate:       normalizeDate(input.BirthDate),
		Gender:          input.Gender,
		Phone:           strings.TrimSpace(input.Phone),
		Address:         strings.TrimSpace(input.Address),
		PatientType:     patientType,
		PolyclinicID:    poliID,
		PolyclinicName:  poliName,
		RoomNumber:      roomNumber,
		DoctorInitials:  doctorInitials,
		DoctorName:      doctorName,
		VisitDate:       visitDate,
		SessionName:     input.SessionName,
		Complaint:       complaint,
		BookingStatus:   "BOOKED",
		QueueStatus:     "WAITING",
		BookedTimeLabel: now.Local().Format("02 Jan • 15:04 WIB"),
		CallCount:       0,
	}, nil
}

func (r *QueueRepository) CheckInBooking(ctx context.Context, bookingUID string) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var bookingID int64
	if err := tx.QueryRow(ctx, `UPDATE bookings SET booking_status = 'CONFIRMED', updated_at = NOW() WHERE uid = $1 AND is_deleted = FALSE RETURNING id`, bookingUID).Scan(&bookingID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE queues SET queue_status = 'CHECKED_IN', checked_in_at = NOW(), counter_number = 'Loket 1', updated_at = NOW() WHERE booking_id = $1 AND is_deleted = FALSE`, bookingID); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (r *QueueRepository) CancelBooking(ctx context.Context, bookingUID, reason string) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var bookingID, quotaID int64
	if err := tx.QueryRow(ctx, `UPDATE bookings SET booking_status = 'CANCELLED', cancellation_reason = $1, updated_at = NOW() WHERE uid = $2 AND is_deleted = FALSE RETURNING id, quota_id`, reason, bookingUID).Scan(&bookingID, &quotaID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE queues SET queue_status = 'SKIPPED', updated_at = NOW() WHERE booking_id = $1 AND is_deleted = FALSE`, bookingID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE schedule_quotas SET booked_count = GREATEST(booked_count - 1, 0), remaining_quota = LEAST(remaining_quota + 1, total_quota), updated_at = NOW() WHERE id = $1`, quotaID); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (r *QueueRepository) CallQueueItem(ctx context.Context, bookingUID, officerName string) error {
	const query = `
		UPDATE queues q
		SET queue_status = 'CALLED', call_count = q.call_count + 1, called_at = NOW(), called_by_officer = $1, updated_at = NOW()
		FROM bookings b
		WHERE q.booking_id = b.id AND b.uid = $2 AND b.is_deleted = FALSE`
	_, err := r.pool.Exec(ctx, query, officerName, bookingUID)
	return err
}

func (r *QueueRepository) MarkQueueDone(ctx context.Context, bookingUID string) error {
	const query = `
		UPDATE queues q
		SET queue_status = 'DONE', completed_at = NOW(), updated_at = NOW()
		FROM bookings b
		WHERE q.booking_id = b.id AND b.uid = $1 AND b.is_deleted = FALSE`
	_, err := r.pool.Exec(ctx, query, bookingUID)
	return err
}
