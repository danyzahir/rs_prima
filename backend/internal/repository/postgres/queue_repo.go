package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"rs-prima-backend/internal/domain"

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
	CheckInClosesAt    int64   `json:"checkInClosesAt,omitempty"`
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

type CreateBookingInputDTO struct {
	UseAccount      bool   `json:"useAccount"`
	AccountUID      string `json:"accountUid"`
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

type CheckInPatientDTO struct {
	domain.PatientIdentity
	FullName string `json:"fullName"`
}

type bookingPatient struct {
	ID                                                     int64
	Name, RecordNo, NIK, BirthDate, Gender, Phone, Address string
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

const scheduleClosesAtMillis = `(EXTRACT(EPOCH FROM ((s.practice_date + s.end_time) AT TIME ZONE 'Asia/Jakarta')) * 1000)::bigint`

var ErrBookingClosed = errors.New("sesi praktik sudah berakhir. Pilih sesi atau tanggal lain")
var ErrBookingComplaintRequired = errors.New("mohon isi keluhan medis awal Anda")
var ErrBookingAccountChanged = errors.New("sesi akun pasien berubah. Masuk kembali untuk booking")

type QueueStateDTO struct {
	Polyclinics     []QueuePolyclinicDTO    `json:"polyclinics"`
	Doctors         []QueueDoctorDTO        `json:"doctors"`
	Bookings        []QueueBookingDTO       `json:"bookings"`
	Quotas          []QueueScheduleQuotaDTO `json:"quotas"`
	OpenCounters    []string                `json:"openCounters,omitempty"`
	OperatorCounter string                  `json:"operatorCounter,omitempty"`
}

type QueueRepository struct {
	pool *pgxpool.Pool
}

func NewQueueRepository(pool *pgxpool.Pool) *QueueRepository {
	return &QueueRepository{pool: pool}
}

var (
	ErrQuotaFull   = errors.New("kuota untuk jadwal dan kategori ini sudah penuh atau tidak tersedia")
	ErrQueueStatus = errors.New("antrean tidak ditemukan atau statusnya tidak mengizinkan tindakan ini")
	wib            = time.FixedZone("WIB", 7*60*60)
)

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
		       TO_CHAR(s.start_time, 'HH24:MI'), ` + scheduleClosesAtMillis + `
		FROM schedule_quotas sq
		JOIN schedules s ON s.id = sq.schedule_id AND s.is_deleted = FALSE AND s.is_active = TRUE AND NOT s.booking_closed
		JOIN doctors d ON d.id = s.doctor_id AND d.is_active AND NOT d.is_deleted AND d.polyclinic_id = s.polyclinic_id
		JOIN polyclinics p ON p.id = s.polyclinic_id AND p.is_active AND NOT p.is_deleted
		WHERE sq.is_deleted = FALSE AND sq.is_active = TRUE
		  AND s.practice_date >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date
		  AND s.end_time > s.start_time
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

func (r *QueueRepository) readOpenCounters(ctx context.Context, user *domain.AuthenticatedUser) ([]string, error) {
	if user.Role == domain.RolePerawat || user.Role == domain.RoleDokter {
		return []string{}, nil
	}
	var counters []string
	err := r.pool.QueryRow(ctx, `SELECT ARRAY(`+openCounterNumbers+`)`).Scan(&counters)
	return counters, err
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
	const bQuery = `
		WITH open_desks AS (SELECT $8::text[] AS numbers)
		SELECT b.uid, b.booking_code, q.queue_code, q.queue_number,
		       COALESCE(pt.full_name, patient_account.full_name, booker.full_name), b.patient_id IS NULL,
		       CASE WHEN $1 THEN '' ELSE COALESCE(pt.nik, patient_account.patient_nik, '') END,
		       COALESCE(pt.medical_record_no, ''),
		       CASE WHEN $1 THEN '' ELSE COALESCE(TO_CHAR(COALESCE(pt.date_of_birth, patient_account.patient_birth_date), 'YYYY-MM-DD'), '') END,
		       CASE COALESCE(pt.gender, patient_account.patient_gender) WHEN 'P' THEN 'Perempuan' WHEN 'L' THEN 'Laki-laki' ELSE '' END,
		       CASE WHEN $1 THEN '' ELSE COALESCE(pt.phone, patient_account.patient_phone, '') END,
		       CASE WHEN $1 THEN '' ELSE COALESCE(pt.address, patient_account.patient_address, '') END, b.patient_type,
		       p.id, p.name, p.room_number,
		       d.initials, d.full_name,
		       TO_CHAR(s.practice_date, 'YYYY-MM-DD'),
		       TO_CHAR(s.start_time, 'HH24:MI'),
		       ` + scheduleClosesAtMillis + `,
		       CASE WHEN $1 AND NOT $2 THEN '' ELSE COALESCE(b.complaint, '') END,
		       b.booking_status, CASE WHEN $1 AND NOT $2 THEN NULL ELSE b.cancellation_reason END,
		       q.queue_status, b.booked_at, b.rescheduled_at, q.checked_in_at, q.call_count, q.called_at, q.called_by_officer,
		       desk.number,
		       CASE WHEN $2 THEN COALESCE((
		           SELECT q2.queue_code FROM queues q2
		           WHERE q2.schedule_id = s.id AND q2.queue_status = 'CALLED' AND q2.is_deleted = FALSE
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
			&item.VisitDate, &startHM, &item.CheckInClosesAt,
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

func (r *QueueRepository) CreateBooking(ctx context.Context, user *domain.AuthenticatedUser, input CreateBookingInputDTO) (*QueueBookingDTO, error) {
	if input.UseAccount && (user.Role != domain.RoleUser || (input.AccountUID != "" && input.AccountUID != user.UID)) {
		return nil, ErrBookingAccountChanged
	}
	visitDate, err := bookingDate(input.VisitDate)
	if err != nil {
		return nil, fmt.Errorf("tanggal kunjungan tidak valid")
	}
	complaint := strings.TrimSpace(input.Complaint)
	if complaint == "" {
		if user.Role == domain.RoleUser {
			return nil, ErrBookingComplaintRequired
		}
		complaint = "Konsultasi poliklinik rawat jalan."
	}
	var sessionStart, sessionEnd string
	switch input.SessionName {
	case "PAGI":
		sessionStart, sessionEnd = "00:00", "12:00"
	case "SIANG":
		sessionStart, sessionEnd = "12:00", "16:00"
	case "SORE":
		sessionStart, sessionEnd = "16:00", "24:00"
	default:
		return nil, fmt.Errorf("sesi praktik tidak valid")
	}
	patientType := strings.ToUpper(strings.TrimSpace(input.PatientType))
	if patientType != "UMUM" && patientType != "VIP" {
		return nil, fmt.Errorf("kategori pasien tidak valid")
	}
	nik, name, phone := strings.TrimSpace(input.NIK), strings.TrimSpace(input.PatientName), strings.TrimSpace(input.Phone)
	var birthDate string
	if !input.UseAccount {
		birthDate, err = bookingDate(input.BirthDate)
		if err != nil {
			return nil, fmt.Errorf("tanggal lahir tidak valid")
		}
		if len(nik) != 16 || strings.Trim(nik, "0123456789") != "" || name == "" || phone == "" {
			return nil, fmt.Errorf("NIK, nama, dan nomor telepon pasien harus valid")
		}
	}

	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	var actorID int64
	if err := tx.QueryRow(ctx, `SELECT id FROM users WHERE uid = $1 AND is_deleted = FALSE AND is_active = TRUE`, user.UID).Scan(&actorID); err != nil {
		return nil, fmt.Errorf("akun pendaftar tidak ditemukan")
	}

	var poliID int64
	var poliName, roomNumber string
	if err := tx.QueryRow(ctx, `SELECT id, name, room_number FROM polyclinics WHERE id = $1 AND is_deleted = FALSE AND is_active = TRUE`, input.PolyclinicID).Scan(&poliID, &poliName, &roomNumber); err != nil {
		return nil, fmt.Errorf("poliklinik tidak aktif atau tidak ditemukan")
	}

	var doctorID, doctorPoliID int64
	var doctorName, doctorInitials string
	if err := tx.QueryRow(ctx, `SELECT id, full_name, initials, COALESCE(polyclinic_id, 0) FROM doctors WHERE UPPER(initials) = UPPER($1) AND is_deleted = FALSE AND is_active = TRUE LIMIT 1 FOR UPDATE`, strings.TrimSpace(input.DoctorInitials)).Scan(&doctorID, &doctorName, &doctorInitials, &doctorPoliID); err != nil {
		return nil, fmt.Errorf("dokter %q tidak aktif atau tidak ditemukan", input.DoctorInitials)
	}
	if doctorPoliID != poliID {
		return nil, fmt.Errorf("dokter %q tidak bertugas di poliklinik yang dipilih", doctorName)
	}

	var scheduleID, bookingClosesAt int64
	var practiceStart string
	err = tx.QueryRow(ctx, `
		SELECT s.id, TO_CHAR(s.start_time, 'HH24:MI'), `+scheduleClosesAtMillis+` FROM schedules s
		WHERE s.doctor_id = $1 AND s.polyclinic_id = $2 AND s.practice_date = $3::date
		  AND s.start_time >= $4::time AND s.start_time < $5::time
		  AND s.is_active AND NOT s.is_deleted AND NOT s.booking_closed
		  AND s.end_time > s.start_time
		ORDER BY s.practice_date + s.end_time <= (statement_timestamp() AT TIME ZONE 'Asia/Jakarta'),
		  NOT EXISTS (SELECT 1 FROM schedule_quotas sq WHERE sq.schedule_id = s.id AND sq.patient_type = $6
		    AND sq.is_active AND NOT sq.is_deleted AND sq.remaining_quota > 0 AND sq.booked_count < sq.total_quota),
		  s.start_time, s.id
		LIMIT 1 FOR UPDATE OF s`, doctorID, poliID, visitDate, sessionStart, sessionEnd, patientType).Scan(&scheduleID, &practiceStart, &bookingClosesAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("jadwal praktik aktif tidak tersedia untuk tanggal dan sesi ini")
	}
	if err != nil {
		return nil, err
	}
	if time.Now().UnixMilli() >= bookingClosesAt {
		return nil, ErrBookingClosed
	}
	var ownerID *int64
	if user.Role == domain.RoleUser {
		ownerID = &actorID
		if err := ensureUniqueSessionBooking(ctx, tx, doctorID, visitDate, sessionStart, sessionEnd, ownerID, nil); err != nil {
			return nil, err
		}
	}

	var quotaID, categoryID int64
	quotaID, categoryID, err = reserveBookingQuota(ctx, tx, scheduleID, patientType)
	if err != nil {
		return nil, err
	}

	var patient bookingPatient
	if input.UseAccount {
		patient, err = patientForOnlineBooking(ctx, tx, user, actorID, categoryID)
	} else {
		patient, err = findOrRegisterBookingPatient(ctx, tx, categoryID, bookingPatient{
			Name: name, NIK: nik, RecordNo: strings.TrimSpace(input.MedicalRecordNo), BirthDate: birthDate,
			Gender: normalizeGender(input.Gender), Phone: phone, Address: strings.TrimSpace(input.Address),
		}, user.Role == domain.RoleUser)
	}
	if err != nil {
		return nil, err
	}
	var patientID *int64
	if patient.ID != 0 {
		patientID = &patient.ID
		if err := ensureUniqueSessionBooking(ctx, tx, doctorID, visitDate, sessionStart, sessionEnd, nil, patientID); err != nil {
			return nil, err
		}
	}

	nextQueueNum, err := nextScheduleQueueNumber(ctx, tx, scheduleID, patientType)
	if err != nil {
		return nil, err
	}
	queueCode := fmt.Sprintf("%s-%02d", doctorInitials, nextQueueNum)
	bookingUID := uuid.NewString()
	now := time.Now()
	bookingCode := "BK-" + now.In(wib).Format("20060102") + "-" +
		strings.ToUpper(strings.ReplaceAll(bookingUID, "-", "")[:16])
	var bookingID int64
	if err := tx.QueryRow(ctx, `
		INSERT INTO bookings (uid, booking_code, patient_id, schedule_id, quota_id, registered_by_user_id, patient_type, complaint, booking_status, booked_at, booked_by_patient_user_id)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'BOOKED', $9, $10)
		RETURNING id`,
		bookingUID, bookingCode, patientID, scheduleID, quotaID, actorID, patientType, complaint, now, ownerID,
	).Scan(&bookingID); err != nil {
		return nil, err
	}

	priority := 0
	if patientType == "VIP" {
		priority = 1
	}
	counter, err := counterForNewBooking(ctx, tx, visitDate)
	if err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO queues (uid, booking_id, schedule_id, doctor_initials, queue_number, queue_code, patient_type, priority_level, queue_status, counter_number)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'WAITING', $9)`,
		uuid.NewString(), bookingID, scheduleID, doctorInitials, nextQueueNum, queueCode, patientType, priority, counter,
	); err != nil {
		return nil, err
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}

	var gender string
	switch patient.Gender {
	case "L":
		gender = "Laki-laki"
	case "P":
		gender = "Perempuan"
	}
	if user.Role == domain.RoleUser {
		patient.NIK, patient.BirthDate, patient.Phone, patient.Address = "", "", "", ""
	}

	return &QueueBookingDTO{
		ID:              bookingUID,
		BookingCode:     bookingCode,
		QueueCode:       queueCode,
		QueueNumber:     nextQueueNum,
		CounterNumber:   counter,
		PatientName:     patient.Name,
		IdentityPending: patientID == nil,
		NIK:             patient.NIK,
		MedicalRecordNo: patient.RecordNo,
		BirthDate:       patient.BirthDate,
		Gender:          gender,
		Phone:           patient.Phone,
		Address:         patient.Address,
		PatientType:     patientType,
		PolyclinicID:    poliID,
		PolyclinicName:  poliName,
		RoomNumber:      roomNumber,
		DoctorInitials:  doctorInitials,
		DoctorName:      doctorName,
		VisitDate:       visitDate,
		PracticeStart:   practiceStart,
		CheckInClosesAt: bookingClosesAt,
		SessionName:     input.SessionName,
		Complaint:       complaint,
		BookingStatus:   "BOOKED",
		QueueStatus:     "WAITING",
		BookedTimeLabel: now.In(wib).Format("02 Jan • 15:04 WIB"),
		CallCount:       0,
	}, nil
}

func bookingDate(raw string) (string, error) {
	for _, layout := range []string{"2006-01-02", "02/01/2006"} {
		if parsed, err := time.Parse(layout, strings.TrimSpace(raw)); err == nil {
			return parsed.Format("2006-01-02"), nil
		}
	}
	return "", fmt.Errorf("tanggal tidak valid")
}

var ErrAlreadyCheckedIn = errors.New("booking sudah di-check-in sebelumnya")

func (r *QueueRepository) CheckInBooking(ctx context.Context, bookingUID, counterNumber, scannedCode string, officer *domain.AuthenticatedUser, identity *CheckInPatientDTO) (*QueueRescheduleDTO, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	assigned, err := assignedOfficerCounter(ctx, tx, officer)
	if err != nil {
		return nil, err
	}
	if assigned != "" {
		if counterNumber != "" && counterNumber != assigned {
			return nil, ErrCounterAssignment
		}
		counterNumber = assigned
	}

	// Lock the booking and queue row so two lokets cannot check in the same ticket concurrently.
	var bookingID, categoryID, quotaID, doctorID, poliID, scheduleID int64
	var patientID *int64
	var bookingStatus, queueStatus, existingCounter, patientType, initials, visitDate string
	var futureDate, pastEnd, scheduleInactive bool
	err = tx.QueryRow(ctx, openDesksCTE+`
		SELECT b.id, b.patient_id, sq.category_id, b.booking_status, q.queue_status, `+effectiveWaitingCounter+`,
		       sq.id, s.doctor_id, s.polyclinic_id, b.patient_type, q.doctor_initials, TO_CHAR(s.practice_date, 'DD/MM/YYYY'),
		       s.practice_date > (clock_timestamp() AT TIME ZONE 'Asia/Jakarta')::date,
		       s.practice_date + s.end_time <= (clock_timestamp() AT TIME ZONE 'Asia/Jakarta'),
		       NOT (`+practiceAvailable+`), s.id
		FROM bookings b
		JOIN queues q ON q.booking_id = b.id AND q.is_deleted = FALSE
		JOIN schedule_quotas sq ON sq.id = b.quota_id
		JOIN schedules s ON s.id = b.schedule_id
		JOIN polyclinics p ON p.id = s.polyclinic_id
		JOIN doctors d ON d.id = s.doctor_id
		CROSS JOIN open_desks
		WHERE b.uid = $1 AND b.is_deleted = FALSE AND ($2 = '' OR b.booking_code = $2)
		FOR UPDATE OF b, q, s FOR SHARE OF p
	`, bookingUID, scannedCode).Scan(&bookingID, &patientID, &categoryID, &bookingStatus, &queueStatus, &existingCounter,
		&quotaID, &doctorID, &poliID, &patientType, &initials, &visitDate, &futureDate, &pastEnd, &scheduleInactive, &scheduleID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, errors.New("data booking tidak ditemukan")
		}
		return nil, err
	}

	if bookingStatus == "CANCELLED" {
		return nil, errors.New("booking sudah dibatalkan dan tidak dapat check-in")
	}
	alreadyCheckedIn := bookingStatus == "CONFIRMED" || queueStatus != "WAITING"
	completingIdentity := bookingStatus == "CONFIRMED" && patientID == nil && identity != nil
	if alreadyCheckedIn && !completingIdentity {
		if existingCounter != "" {
			return nil, fmt.Errorf("%w di %s", ErrAlreadyCheckedIn, existingCounter)
		}
		return nil, ErrAlreadyCheckedIn
	}
	if counterNumber == "" {
		counterNumber = existingCounter
		if counterNumber == "" {
			counterNumber = domain.CounterOne
		}
	}
	if existingCounter != "" && existingCounter != counterNumber {
		return nil, fmt.Errorf("tiket ini terdaftar di %s", existingCounter)
	}

	if !completingIdentity && futureDate {
		return nil, fmt.Errorf("check-in baru bisa dilakukan pada tanggal kunjungan %s", visitDate)
	}
	if !completingIdentity && (pastEnd || scheduleInactive) {
		moved, err := moveExpiredBooking(ctx, tx, bookingID, quotaID, doctorID, poliID, patientType, initials, nil)
		if err != nil {
			return nil, err
		}
		if err := tx.Commit(ctx); err != nil {
			return nil, err
		}
		return moved, nil
	}

	if patientID == nil && identity == nil && scannedCode == "" {
		return nil, errors.New("lengkapi identitas atau pindai QR booking pasien")
	}
	if patientID == nil && identity != nil {
		name, nik, birthDate := strings.TrimSpace(identity.FullName), strings.TrimSpace(identity.NIK), strings.TrimSpace(identity.BirthDate)
		phone, address := strings.TrimSpace(identity.Phone), strings.TrimSpace(identity.Address)
		if !domain.ValidPatientBirthIdentity(nik, birthDate) || len(name) < 2 || len(name) > 150 ||
			len(phone) < 10 || len(phone) > 20 || len(address) > 500 || (identity.Gender != "L" && identity.Gender != "P") {
			return nil, errors.New("periksa kembali nama, NIK, tanggal lahir, jenis kelamin, dan nomor telepon pasien")
		}
		patient, err := findOrRegisterBookingPatient(ctx, tx, categoryID, bookingPatient{
			Name: name, NIK: nik, BirthDate: birthDate, Gender: identity.Gender, Phone: phone, Address: address,
		}, true)
		var mismatch *patientIdentityMismatch
		if errors.As(err, &mismatch) {
			return nil, fmt.Errorf("NIK sudah terdaftar. Data berbeda dari Master Pasien (%s). Cocokkan identitas pasien sebelum melanjutkan", strings.Join(mismatch.fields, ", "))
		}
		if err != nil {
			return nil, err
		}
		if err := verifyCheckInMasterPatient(ctx, tx, bookingID, patient.ID); err != nil {
			return nil, err
		}
		if err := ensureUniqueBooking(ctx, tx, scheduleID, nil, &patient.ID); err != nil {
			return nil, err
		}
		patientID = &patient.ID
	}
	if _, err := tx.Exec(ctx, `UPDATE bookings SET patient_id = $2, booking_status = 'CONFIRMED', updated_at = NOW() WHERE id = $1`, bookingID, patientID); err != nil {
		return nil, err
	}
	if completingIdentity {
		return nil, tx.Commit(ctx)
	}
	if _, err := tx.Exec(ctx, `UPDATE queues SET queue_status = 'CHECKED_IN', checked_in_at = NOW(), counter_number = $2, checked_in_by_user_id = (SELECT id FROM users WHERE uid = $3), updated_at = NOW() WHERE booking_id = $1 AND is_deleted = FALSE`, bookingID, counterNumber, officer.UID); err != nil {
		return nil, err
	}
	return nil, tx.Commit(ctx)
}

func (r *QueueRepository) CancelBooking(ctx context.Context, bookingUID, reason string, user *domain.AuthenticatedUser) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	var assigned string
	if user.Role == domain.RolePetugasLoket {
		assigned, err = assignedOfficerCounter(ctx, tx, user)
		if err != nil {
			return err
		}
	}

	var bookingID, quotaID int64
	var counter string
	err = tx.QueryRow(ctx, openDesksCTE+`
		SELECT b.id, b.quota_id, `+effectiveWaitingCounter+`
		FROM bookings b JOIN queues q ON q.booking_id = b.id AND NOT q.is_deleted CROSS JOIN open_desks
		WHERE b.uid = $1 AND NOT b.is_deleted AND b.booking_status = 'BOOKED'
		  AND (NOT $2 OR b.booked_by_patient_user_id = (SELECT id FROM users WHERE uid = $3))
		FOR UPDATE OF b, q`, bookingUID, user.Role == domain.RoleUser, user.UID).Scan(&bookingID, &quotaID, &counter)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrQueueStatus
	}
	if err != nil {
		return err
	}
	if assigned != "" && counter != "" && assigned != counter {
		return ErrCounterAssignment
	}
	if _, err := tx.Exec(ctx, `UPDATE bookings SET booking_status = 'CANCELLED', cancellation_reason = $2, updated_at = NOW() WHERE id = $1`, bookingID, reason); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE queues SET queue_status = 'SKIPPED', updated_at = NOW() WHERE booking_id = $1 AND is_deleted = FALSE`, bookingID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE schedule_quotas SET booked_count = GREATEST(booked_count - 1, 0), remaining_quota = GREATEST(total_quota - GREATEST(booked_count - 1, 0), 0), updated_at = NOW() WHERE id = $1`, quotaID); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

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
	AND s.practice_date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date`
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

func (r *QueueRepository) MarkQueueDone(ctx context.Context, bookingUID string, user *domain.AuthenticatedUser) error {
	const query = `
		UPDATE queues q
		SET queue_status = 'DONE', completed_at = NOW(), updated_at = NOW()
		FROM bookings b, schedules s
		WHERE q.booking_id = b.id AND b.uid = $1 AND s.id = q.schedule_id
		  AND NOT b.is_deleted AND NOT q.is_deleted AND b.booking_status = 'CONFIRMED'
		  AND q.queue_status = 'CALLED'
		  AND (NOT $2 OR s.polyclinic_id = $3)`
	result, err := r.pool.Exec(ctx, query, bookingUID, user.Role == domain.RolePerawat, user.PolyclinicID)
	if err == nil && result.RowsAffected() == 0 {
		return ErrQueueStatus
	}
	return err
}
