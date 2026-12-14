package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"rs-prima-backend/internal/domain"
)

type CreateBookingInputDTO struct {
	UseAccount     bool   `json:"useAccount"`
	AccountUID     string `json:"accountUid"`
	PatientType    string `json:"patientType"`
	NIK            string `json:"nik"`
	PatientName    string `json:"patientName"`
	BirthDate      string `json:"birthDate"`
	Gender         string `json:"gender"`
	Phone          string `json:"phone"`
	Address        string `json:"address"`
	PolyclinicID   int64  `json:"polyclinicId"`
	VisitDate      string `json:"visitDate"`
	SessionName    string `json:"sessionName"`
	DoctorInitials string `json:"doctorInitials"`
	ScheduleUID    string `json:"scheduleUid"`
	PracticeStart  string `json:"practiceStart"`
	Complaint      string `json:"complaint"`
}

type bookingPatient struct {
	ID                                                     int64
	Name, RecordNo, NIK, BirthDate, Gender, Phone, Address string
}

var ErrBookingClosed = errors.New("sesi praktik sudah berakhir. Pilih sesi atau tanggal lain")

var ErrBookingComplaintRequired = errors.New("mohon isi keluhan medis awal Anda")

var ErrBookingAccountChanged = errors.New("sesi akun pasien berubah. Masuk kembali untuk booking")

var ErrBookingScheduleChanged = errors.New("jadwal yang dipilih sudah berubah. Pilih ulang jadwal dokter")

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
	sessionStart, sessionEnd := practiceSessionBounds(input.SessionName)
	if sessionStart == "" {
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
		  AND ($7 = '' OR s.uid = $7)
		  AND s.is_active AND NOT s.is_deleted AND NOT s.booking_closed
		  AND s.end_time > s.start_time
		ORDER BY s.practice_date + s.end_time <= (statement_timestamp() AT TIME ZONE 'Asia/Jakarta'),
		  NOT EXISTS (SELECT 1 FROM schedule_quotas sq WHERE sq.schedule_id = s.id AND sq.patient_type = $6
		    AND sq.is_active AND NOT sq.is_deleted AND sq.remaining_quota > 0 AND sq.booked_count < sq.total_quota),
		  s.start_time, s.id
		LIMIT 1 FOR UPDATE OF s`, doctorID, poliID, visitDate, sessionStart, sessionEnd, patientType, input.ScheduleUID).Scan(&scheduleID, &practiceStart, &bookingClosesAt)
	if errors.Is(err, pgx.ErrNoRows) {
		if input.ScheduleUID != "" {
			return nil, ErrBookingScheduleChanged
		}
		return nil, fmt.Errorf("jadwal praktik aktif tidak tersedia untuk tanggal dan sesi ini")
	}
	if err != nil {
		return nil, err
	}
	if input.ScheduleUID != "" && input.PracticeStart != "" && input.PracticeStart != practiceStart {
		return nil, ErrBookingScheduleChanged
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
			Name: name, NIK: nik, BirthDate: birthDate,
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

	nextQueueNum, err := nextSessionQueueNumber(ctx, tx, doctorID, visitDate, sessionStart, sessionEnd, patientType)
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
