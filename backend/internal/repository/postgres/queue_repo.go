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
	ScheduleUID    string `json:"scheduleUid"`
	DoctorInitials string `json:"doctorInitials"`
	PolyclinicID   int64  `json:"polyclinicId"`
	PracticeDate   string `json:"practiceDate"`
	SessionName    string `json:"sessionName"`
	PatientType    string `json:"patientType"`
	TotalQuota     int    `json:"totalQuota"`
	BookedCount    int    `json:"bookedCount"`
	RemainingQuota int    `json:"remainingQuota"`
}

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

func (r *QueueRepository) GetState(ctx context.Context, user *domain.AuthenticatedUser) (*QueueStateDTO, error) {
	isPatient := user.Role == domain.RoleUser
	isNurse := user.Role == domain.RolePerawat
	hideDetails := isPatient || isNurse || user.Role == domain.RoleDokter
	state := &QueueStateDTO{
		Polyclinics: make([]QueuePolyclinicDTO, 0),
		Doctors:     make([]QueueDoctorDTO, 0),
		Bookings:    make([]QueueBookingDTO, 0),
		Quotas:      make([]QueueScheduleQuotaDTO, 0),
	}
	if user.Role == domain.RoleAdmin || user.Role == domain.RolePetugasLoket {
		state.OperatorCounter = user.CounterNumber
		if err := r.pool.QueryRow(ctx, `SELECT ARRAY(
			SELECT DISTINCT counter_number FROM users
			WHERE role = 'PETUGAS_LOKET' AND is_active AND NOT is_deleted AND counter_number IS NOT NULL
			ORDER BY counter_number
		)`).Scan(&state.OpenCounters); err != nil {
			return nil, err
		}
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
		       COALESCE(pt.full_name, booker.full_name), b.patient_id IS NULL,
		       CASE WHEN $1 THEN '' ELSE COALESCE(pt.nik, '') END,
		       COALESCE(pt.medical_record_no, ''), CASE WHEN $1 THEN '' ELSE COALESCE(TO_CHAR(pt.date_of_birth, 'YYYY-MM-DD'), '') END,
		       CASE pt.gender WHEN 'P' THEN 'Perempuan' WHEN 'L' THEN 'Laki-laki' ELSE '' END,
		       CASE WHEN $1 THEN '' ELSE COALESCE(pt.phone, '') END, CASE WHEN $1 THEN '' ELSE COALESCE(pt.address, '') END, b.patient_type,
		       p.id, p.name, p.room_number,
		       d.initials, d.full_name,
		       TO_CHAR(s.practice_date, 'YYYY-MM-DD'),
		       TO_CHAR(s.start_time, 'HH24:MI'),
		       CASE WHEN $1 AND NOT $2 THEN '' ELSE COALESCE(b.complaint, '') END,
		       b.booking_status, CASE WHEN $1 AND NOT $2 THEN NULL ELSE b.cancellation_reason END,
		       q.queue_status, b.booked_at, q.checked_in_at, q.call_count, q.called_at, q.called_by_officer,
		       COALESCE(q.counter_number, ''),
		       CASE WHEN $2 THEN COALESCE((
		           SELECT q2.queue_code FROM queues q2
		           WHERE q2.schedule_id = s.id AND q2.queue_status = 'CALLED' AND q2.is_deleted = FALSE
		           ORDER BY q2.called_at DESC NULLS LAST, q2.id DESC LIMIT 1
		       ), '') ELSE '' END
		FROM bookings b
		JOIN queues q ON q.booking_id = b.id AND q.is_deleted = FALSE
		LEFT JOIN patients pt ON pt.id = b.patient_id
		JOIN users booker ON booker.id = b.registered_by_user_id
		JOIN schedules s ON s.id = b.schedule_id
		JOIN polyclinics p ON p.id = s.polyclinic_id
		JOIN doctors d ON d.id = s.doctor_id
		WHERE b.is_deleted = FALSE
		  AND (NOT $2 OR b.booked_by_patient_user_id = (SELECT id FROM users WHERE uid = $3))
		  AND (NOT $4 OR p.id = $5)
		ORDER BY b.id DESC`
	bRows, err := r.pool.Query(ctx, bQuery, hideDetails, isPatient, user.UID, isNurse, user.PolyclinicID)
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
			&item.PatientName, &item.IdentityPending, &item.NIK, &item.MedicalRecordNo, &item.BirthDate,
			&item.Gender, &item.Phone, &item.Address, &item.PatientType,
			&item.PolyclinicID, &item.PolyclinicName, &item.RoomNumber,
			&item.DoctorInitials, &item.DoctorName,
			&item.VisitDate, &startHM,
			&item.Complaint, &item.BookingStatus, &item.CancellationReason,
			&item.QueueStatus, &bookedAt, &checkedInAt, &item.CallCount, &calledAt, &item.CalledByOfficer,
			&item.CounterNumber, &item.CurrentQueueCode,
		); err != nil {
			return nil, err
		}
		item.PracticeStart = startHM
		item.SessionName = inferSessionName(startHM)
		item.BookedTimeLabel = bookedAt.In(wib).Format("02 Jan • 15:04 WIB")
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
		state.Bookings = append(state.Bookings, item)
	}
	if err := bRows.Err(); err != nil {
		return nil, err
	}

	const qQuery = `
		SELECT s.uid, d.initials, s.polyclinic_id, TO_CHAR(s.practice_date, 'YYYY-MM-DD'),
		       sq.patient_type, sq.total_quota, sq.booked_count, sq.remaining_quota,
		       TO_CHAR(s.start_time, 'HH24:MI')
		FROM schedule_quotas sq
		JOIN schedules s ON s.id = sq.schedule_id AND s.is_deleted = FALSE AND s.is_active = TRUE
		JOIN doctors d ON d.id = s.doctor_id AND d.is_deleted = FALSE
		WHERE sq.is_deleted = FALSE AND sq.is_active = TRUE
		ORDER BY s.start_time, s.id`
	qRows, err := r.pool.Query(ctx, qQuery)
	if err != nil {
		return nil, err
	}
	defer qRows.Close()
	for qRows.Next() {
		var q QueueScheduleQuotaDTO
		var startHM string
		if err := qRows.Scan(&q.ScheduleUID, &q.DoctorInitials, &q.PolyclinicID, &q.PracticeDate, &q.PatientType, &q.TotalQuota, &q.BookedCount, &q.RemainingQuota, &startHM); err != nil {
			return nil, err
		}
		q.SessionName = inferSessionName(startHM)
		state.Quotas = append(state.Quotas, q)
	}
	return state, qRows.Err()
}

func (r *QueueRepository) CreateBooking(ctx context.Context, user *domain.AuthenticatedUser, input CreateBookingInputDTO) (*QueueBookingDTO, error) {
	visitDate, err := bookingDate(input.VisitDate)
	if err != nil {
		return nil, fmt.Errorf("tanggal kunjungan tidak valid")
	}
	if input.UseAccount && user.Role != domain.RoleUser {
		return nil, errors.New("booking dari akun ini hanya tersedia untuk pasien")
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
	if err := tx.QueryRow(ctx, `SELECT id, full_name, initials, COALESCE(polyclinic_id, 0) FROM doctors WHERE UPPER(initials) = UPPER($1) AND is_deleted = FALSE AND is_active = TRUE LIMIT 1`, strings.TrimSpace(input.DoctorInitials)).Scan(&doctorID, &doctorName, &doctorInitials, &doctorPoliID); err != nil {
		return nil, fmt.Errorf("dokter %q tidak aktif atau tidak ditemukan", input.DoctorInitials)
	}
	if doctorPoliID != poliID {
		return nil, fmt.Errorf("dokter %q tidak bertugas di poliklinik yang dipilih", doctorName)
	}

	var scheduleID int64
	var practiceStart string
	err = tx.QueryRow(ctx, `
		SELECT id, TO_CHAR(start_time, 'HH24:MI') FROM schedules
		WHERE doctor_id = $1 AND polyclinic_id = $2 AND practice_date = $3::date
		  AND start_time >= $4::time AND start_time < $5::time
		  AND is_active = TRUE AND is_deleted = FALSE
		ORDER BY start_time, id
		LIMIT 1 FOR UPDATE`, doctorID, poliID, visitDate, sessionStart, sessionEnd).Scan(&scheduleID, &practiceStart)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("jadwal praktik aktif tidak tersedia untuk tanggal dan sesi ini")
	}
	if err != nil {
		return nil, err
	}

	var quotaID, categoryID int64
	err = tx.QueryRow(ctx, `
		UPDATE schedule_quotas
		SET booked_count = booked_count + 1,
		    remaining_quota = total_quota - booked_count - 1, updated_at = NOW()
		WHERE schedule_id = $1 AND patient_type = $2 AND is_active = TRUE AND is_deleted = FALSE
		  AND remaining_quota > 0 AND booked_count < total_quota
		RETURNING id, category_id`, scheduleID, patientType).Scan(&quotaID, &categoryID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrQuotaFull
	}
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
		if err := usedRows.Scan(&num); err != nil {
			usedRows.Close()
			return nil, err
		}
		usedNums[num] = true
	}
	usedRows.Close()
	if err := usedRows.Err(); err != nil {
		return nil, err
	}

	startNum := 1
	if patientType == "UMUM" {
		startNum = vipTotal + 1
	}
	nextQueueNum := startNum
	for usedNums[nextQueueNum] {
		nextQueueNum++
	}
	queueCode := fmt.Sprintf("%s-%02d", doctorInitials, nextQueueNum)
	bookingUID := uuid.NewString()
	now := time.Now()
	bookingCode := "BK-" + now.In(wib).Format("20060102") + "-" +
		strings.ToUpper(strings.ReplaceAll(bookingUID, "-", "")[:16])
	var ownerID *int64
	if user.Role == domain.RoleUser {
		ownerID = &actorID
	}
	var patientID *int64
	if patient.ID != 0 {
		patientID = &patient.ID
	}

	var bookingID int64
	complaint := strings.TrimSpace(input.Complaint)
	if complaint == "" {
		complaint = "Konsultasi poliklinik rawat jalan."
	}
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

func (r *QueueRepository) CheckInBooking(ctx context.Context, bookingUID, counterNumber, scannedCode string, officer *domain.AuthenticatedUser, identity *CheckInPatientDTO) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	assigned, err := assignedOfficerCounter(ctx, tx, officer)
	if err != nil {
		return err
	}
	if assigned != "" {
		if counterNumber != "" && counterNumber != assigned {
			return ErrCounterAssignment
		}
		counterNumber = assigned
	}

	// Lock the booking and queue row so two lokets cannot check in the same ticket concurrently.
	var bookingID, categoryID int64
	var patientID *int64
	var bookingStatus, queueStatus, existingCounter string
	err = tx.QueryRow(ctx, `
		SELECT b.id, b.patient_id, sq.category_id, b.booking_status, q.queue_status, COALESCE(q.counter_number, '')
		FROM bookings b
		JOIN queues q ON q.booking_id = b.id AND q.is_deleted = FALSE
		JOIN schedule_quotas sq ON sq.id = b.quota_id
		WHERE b.uid = $1 AND b.is_deleted = FALSE AND ($2 = '' OR b.booking_code = $2)
		FOR UPDATE OF b, q
	`, bookingUID, scannedCode).Scan(&bookingID, &patientID, &categoryID, &bookingStatus, &queueStatus, &existingCounter)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return errors.New("data booking tidak ditemukan")
		}
		return err
	}

	if bookingStatus == "CANCELLED" {
		return errors.New("booking sudah dibatalkan dan tidak dapat check-in")
	}
	alreadyCheckedIn := bookingStatus == "CONFIRMED" || queueStatus != "WAITING"
	completingIdentity := bookingStatus == "CONFIRMED" && patientID == nil && identity != nil
	if alreadyCheckedIn && !completingIdentity {
		if existingCounter != "" {
			return fmt.Errorf("%w di %s", ErrAlreadyCheckedIn, existingCounter)
		}
		return ErrAlreadyCheckedIn
	}
	if counterNumber == "" {
		counterNumber = existingCounter
		if counterNumber == "" {
			counterNumber = domain.CounterOne
		}
	}
	if existingCounter != "" && existingCounter != counterNumber {
		return fmt.Errorf("tiket ini terdaftar di %s", existingCounter)
	}

	if patientID == nil && identity == nil && scannedCode == "" {
		return errors.New("lengkapi identitas atau pindai QR booking pasien")
	}
	if patientID == nil && identity != nil {
		name, nik, birthDate := strings.TrimSpace(identity.FullName), strings.TrimSpace(identity.NIK), strings.TrimSpace(identity.BirthDate)
		phone, address := strings.TrimSpace(identity.Phone), strings.TrimSpace(identity.Address)
		if !domain.ValidPatientBirthIdentity(nik, birthDate) || len(name) < 2 || len(name) > 150 ||
			len(phone) < 10 || len(phone) > 20 || len(address) > 500 || (identity.Gender != "L" && identity.Gender != "P") {
			return errors.New("periksa kembali nama, NIK, tanggal lahir, jenis kelamin, dan nomor telepon pasien")
		}
		patient, err := findOrRegisterBookingPatient(ctx, tx, categoryID, bookingPatient{
			Name: name, NIK: nik, BirthDate: birthDate, Gender: identity.Gender, Phone: phone, Address: address,
		}, true)
		if err != nil {
			return err
		}
		patientID = &patient.ID
	}
	if _, err := tx.Exec(ctx, `UPDATE bookings SET patient_id = $2, booking_status = 'CONFIRMED', updated_at = NOW() WHERE id = $1`, bookingID, patientID); err != nil {
		return err
	}
	if completingIdentity {
		return tx.Commit(ctx)
	}
	if _, err := tx.Exec(ctx, `UPDATE queues SET queue_status = 'CHECKED_IN', checked_in_at = NOW(), counter_number = $2, checked_in_by_user_id = (SELECT id FROM users WHERE uid = $3), updated_at = NOW() WHERE booking_id = $1 AND is_deleted = FALSE`, bookingID, counterNumber, officer.UID); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (r *QueueRepository) CancelBooking(ctx context.Context, bookingUID, reason string, user *domain.AuthenticatedUser) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var bookingID, quotaID int64
	err = tx.QueryRow(ctx, `
		UPDATE bookings SET booking_status = 'CANCELLED', cancellation_reason = $1, updated_at = NOW()
		WHERE uid = $2 AND is_deleted = FALSE AND booking_status = 'BOOKED'
		  AND (NOT $3 OR booked_by_patient_user_id = (SELECT id FROM users WHERE uid = $4))
		RETURNING id, quota_id`, reason, bookingUID, user.Role == domain.RoleUser, user.UID).Scan(&bookingID, &quotaID)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrQueueStatus
	}
	if err != nil {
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
			WHERE NOT b.is_deleted AND NOT q.is_deleted AND NOT s.is_deleted
			  AND b.booking_status = 'CONFIRMED'
			  AND s.practice_date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date
			  AND (NOT $3 OR s.polyclinic_id = $4)
			  AND (($1 = '' AND s.polyclinic_id = $2 AND q.queue_status = 'CHECKED_IN'
			        AND s.is_active AND p.is_active AND NOT p.is_deleted)
			   OR ($1 <> '' AND b.uid = $1 AND q.queue_status IN ('CHECKED_IN', 'CALLED')))
			ORDER BY s.start_time, q.priority_level DESC, q.queue_number, q.checked_in_at, q.id
			LIMIT 1 FOR UPDATE OF q
		), called AS (
			UPDATE queues q
			SET queue_status = 'CALLED', call_count = q.call_count + 1,
			    called_at = clock_timestamp(), called_by_officer = $5, updated_at = NOW()
			FROM candidate c WHERE q.id = c.id
			RETURNING q.id, c.booking_uid, q.queue_code, c.full_name, c.polyclinic_name,
			          c.room_number, q.call_count, q.called_at, q.called_by_officer
		), logged AS (
			INSERT INTO queue_call_logs (queue_id, call_number, officer_user_id, officer_name, called_at)
			SELECT id, call_count, (SELECT id FROM users WHERE uid = $6), $5, called_at FROM called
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
	ID             string `json:"id"`
	BookingID      string `json:"bookingId"`
	QueueCode      string `json:"queueCode"`
	PatientName    string `json:"patientName"`
	PolyclinicName string `json:"polyclinicName"`
	RoomNumber     string `json:"roomNumber"`
	CallNumber     int    `json:"callNumber"`
	StatusLabel    string `json:"statusLabel"`
	OfficerName    string `json:"officerName"`
	TimeLabel      string `json:"timeLabel"`
	CanRecall      bool   `json:"canRecall"`
}

func (r *QueueRepository) ListCallLogs(ctx context.Context, user *domain.AuthenticatedUser, date string) ([]QueueCallLog, error) {
	const query = `
		WITH day AS (
			SELECT COALESCE(NULLIF($1, '')::date, (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date) AS local_date
		)
		SELECT l.id::text, b.uid, q.queue_code, COALESCE(pt.full_name, booker.full_name), p.name, p.room_number, l.call_number,
		       CASE q.queue_status WHEN 'DONE' THEN 'Masuk Poli' WHEN 'SKIPPED' THEN 'Terlewati' ELSE 'Dipanggil' END,
		       l.officer_name, l.called_at,
		       q.queue_status = 'CALLED' AND NOT q.is_deleted AND NOT b.is_deleted AND NOT s.is_deleted
		         AND s.practice_date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date
		FROM queue_call_logs l
		JOIN queues q ON q.id = l.queue_id
		JOIN bookings b ON b.id = q.booking_id
		LEFT JOIN patients pt ON pt.id = b.patient_id
		JOIN users booker ON booker.id = b.registered_by_user_id
		JOIN schedules s ON s.id = q.schedule_id
		JOIN polyclinics p ON p.id = s.polyclinic_id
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
			&entry.RoomNumber, &entry.CallNumber, &entry.StatusLabel, &entry.OfficerName, &calledAt, &entry.CanRecall); err != nil {
			return nil, err
		}
		entry.TimeLabel = calledAt.In(wib).Format("15:04:05 WIB")
		logs = append(logs, entry)
	}
	return logs, rows.Err()
}

type QueueTVRoom struct {
	ID             int64  `json:"id"`
	PolyclinicName string `json:"polyclinicName"`
	RoomNumber     string `json:"roomNumber"`
	QueueCode      string `json:"queueCode"`
}

func (r *QueueRepository) ListTVRooms(ctx context.Context, user *domain.AuthenticatedUser) ([]QueueTVRoom, error) {
	const query = `
		SELECT p.id, p.name, p.room_number, COALESCE(current_call.queue_code, '')
		FROM polyclinics p
		LEFT JOIN LATERAL (
			SELECT q.queue_code
			FROM queues q
			JOIN schedules s ON s.id = q.schedule_id
			JOIN bookings b ON b.id = q.booking_id
			WHERE s.polyclinic_id = p.id
			  AND s.practice_date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date
			  AND q.queue_status = 'CALLED' AND b.booking_status = 'CONFIRMED'
			  AND NOT q.is_deleted AND NOT s.is_deleted AND NOT b.is_deleted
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
		if err := rows.Scan(&room.ID, &room.PolyclinicName, &room.RoomNumber, &room.QueueCode); err != nil {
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
