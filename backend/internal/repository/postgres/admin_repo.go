package postgres

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"rs-prima-backend/internal/domain"
)

// AdminUserDTO matches frontend MasterUserAccountRecord.
type AdminUserDTO struct {
	ID             string          `json:"id"`
	Username       string          `json:"username"`
	Email          string          `json:"email"`
	FullName       string          `json:"fullName"`
	Subtitle       string          `json:"subtitle"`
	Role           domain.UserRole `json:"role"`
	PolyclinicID   *int64          `json:"polyclinicId,omitempty"`
	PolyclinicName string          `json:"polyclinicName,omitempty"`
	CounterNumber  string          `json:"counterNumber,omitempty"`
	IsActive       bool            `json:"isActive"`
	LastLoginLabel string          `json:"lastLoginLabel"`
	Password       string          `json:"password,omitempty"`
}

// AdminPatientDTO matches frontend MasterPatientRecord.
type AdminPatientDTO struct {
	ID              string `json:"id"`
	MedicalRecordNo string `json:"medicalRecordNo"`
	FullName        string `json:"fullName"`
	NIK             string `json:"nik"`
	Category        string `json:"category"`
	Gender          string `json:"gender"`
	BirthDate       string `json:"birthDate"`
	Phone           string `json:"phone"`
	Address         string `json:"address"`
}

// AdminPolyclinicDTO matches frontend MasterPolyclinicRecord.
type AdminPolyclinicDTO struct {
	ID          int64  `json:"id"`
	Code        string `json:"code"`
	Name        string `json:"name"`
	Description string `json:"description"`
	RoomNumber  string `json:"roomNumber"`
	Floor       string `json:"floor"`
	DoctorCount int    `json:"doctorCount"`
	IsActive    bool   `json:"isActive"`
}

// AdminDoctorDTO matches frontend MasterDoctorRecord.
type AdminDoctorDTO struct {
	ID             string `json:"id"`
	Initials       string `json:"initials"`
	FullName       string `json:"fullName"`
	PolyclinicName string `json:"polyclinicName"`
	RoomNumber     string `json:"roomNumber"`
	Specialization string `json:"specialization"`
	Username       string `json:"username"`
	IsActive       bool   `json:"isActive"`
}

// AdminScheduleDTO matches frontend MasterScheduleRecord.
type AdminScheduleDTO struct {
	ID              string `json:"id"`
	DoctorInitials  string `json:"doctorInitials"`
	DoctorName      string `json:"doctorName"`
	Specialization  string `json:"specialization"`
	PolyclinicName  string `json:"polyclinicName"`
	RoomShort       string `json:"roomShort"`
	PracticeDate    string `json:"practiceDate"`
	SessionName     string `json:"sessionName"`
	TimeRange       string `json:"timeRange"`
	BookingClosesAt int64  `json:"bookingClosesAt,omitempty"`
	BookingClosed   bool   `json:"bookingClosed,omitempty"`
	UMUMBooked      int    `json:"umumBooked"`
	UMUMTotal       int    `json:"umumTotal"`
	VIPBooked       int    `json:"vipBooked"`
	VIPTotal        int    `json:"vipTotal"`
	IsActive        bool   `json:"isActive"`
	RepeatWeekly    bool   `json:"repeatWeekly"`
}

type AdminRepository struct {
	pool   *pgxpool.Pool
	hasher domain.PasswordHasher
}

func NewAdminRepository(pool *pgxpool.Pool, hasher domain.PasswordHasher) *AdminRepository {
	return &AdminRepository{pool: pool, hasher: hasher}
}

// --- USERS ---

var ErrCounterOccupied = errors.New("loket ini sudah ditugaskan ke petugas aktif lain")

func counterAssignmentError(err error) error {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" && pgErr.ConstraintName == "idx_users_active_counter" {
		return ErrCounterOccupied
	}
	return err
}

func (r *AdminRepository) ListUsers(ctx context.Context) ([]AdminUserDTO, error) {
	const query = `
		SELECT u.uid, u.username, COALESCE(u.email, ''), u.full_name, u.role, u.polyclinic_id, COALESCE(p.name, ''), u.is_active, u.created_at,
		       COALESCE(u.counter_number, '')
		FROM users u
		LEFT JOIN polyclinics p ON p.id = u.polyclinic_id AND p.is_deleted = FALSE
		WHERE u.is_deleted = FALSE
		ORDER BY u.id DESC`
	rows, err := r.pool.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	res := make([]AdminUserDTO, 0)
	for rows.Next() {
		var item AdminUserDTO
		var role string
		var createdAt time.Time
		if err := rows.Scan(&item.ID, &item.Username, &item.Email, &item.FullName, &role, &item.PolyclinicID, &item.PolyclinicName, &item.IsActive, &createdAt, &item.CounterNumber); err != nil {
			return nil, err
		}
		item.Role = domain.UserRole(role)
		item.Subtitle = item.accessSubtitle()
		item.LastLoginLabel = createdAt.Local().Format("02 Jan 2006")
		res = append(res, item)
	}
	return res, rows.Err()
}

func (r *AdminRepository) CreateUser(ctx context.Context, req AdminUserDTO) (*AdminUserDTO, error) {
	username := strings.ToLower(strings.TrimPrefix(strings.TrimSpace(req.Username), "@"))
	if len(req.Password) < 8 || len(req.Password) > 72 {
		return nil, fmt.Errorf("kata sandi harus antara 8 dan 72 byte")
	}
	hashed, err := r.hasher.Hash(req.Password)
	if err != nil {
		return nil, err
	}
	uid := uuid.NewString()
	var emailPtr *string
	if e := strings.ToLower(strings.TrimSpace(req.Email)); e != "" {
		emailPtr = &e
	}
	role := req.Role
	if !role.IsValid() {
		role = domain.RoleUser
	}
	req.Role = role
	if err := req.validateCounterAssignment(); err != nil {
		return nil, err
	}
	if role == domain.RolePetugasLoket && req.CounterNumber == "" {
		req.CounterNumber = domain.CounterOne
	}
	var poliID *int64
	if role == domain.RolePerawat && req.PolyclinicID != nil && *req.PolyclinicID > 0 {
		poliID = req.PolyclinicID
	}

	const query = `
		INSERT INTO users (uid, username, email, password, full_name, role, polyclinic_id, is_active, counter_number)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NULLIF($9, ''))
		RETURNING created_at`
	var createdAt time.Time
	if err := r.pool.QueryRow(ctx, query, uid, username, emailPtr, hashed, strings.TrimSpace(req.FullName), string(role), poliID, req.IsActive, req.CounterNumber).Scan(&createdAt); err != nil {
		return nil, counterAssignmentError(err)
	}

	req.ID = uid
	req.Username = username
	req.Role = role
	req.PolyclinicID = poliID
	req.Password = ""
	req.Subtitle = req.accessSubtitle()
	req.LastLoginLabel = createdAt.Local().Format("02 Jan 2006")
	return &req, nil
}

func (r *AdminRepository) UpdateUser(ctx context.Context, uid string, req AdminUserDTO) (*AdminUserDTO, error) {
	if err := req.validateCounterAssignment(); err != nil {
		return nil, err
	}
	username := strings.ToLower(strings.TrimPrefix(strings.TrimSpace(req.Username), "@"))
	var emailPtr *string
	if e := strings.ToLower(strings.TrimSpace(req.Email)); e != "" {
		emailPtr = &e
	}
	var poliID *int64
	if req.Role == domain.RolePerawat && req.PolyclinicID != nil && *req.PolyclinicID > 0 {
		poliID = req.PolyclinicID
	}

	var passwordHash *string
	if len(req.Password) >= 8 {
		hashed, err := r.hasher.Hash(req.Password)
		if err != nil {
			return nil, err
		}
		passwordHash = &hashed
	}
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	if err := protectLastActiveAdmin(ctx, tx, uid, req.Role == domain.RoleAdmin && req.IsActive); err != nil {
		return nil, err
	}
	const query = `
		UPDATE users SET username = $1, email = $2, password = COALESCE($3, password), full_name = $4,
		    auth_version = auth_version + CASE WHEN $3 IS NULL THEN 0 ELSE 1 END,
		    role = $5::varchar, polyclinic_id = $6, is_active = $7, updated_at = NOW(),
		    counter_number = CASE WHEN $5::varchar = 'PETUGAS_LOKET' THEN COALESCE(NULLIF($8, ''), counter_number, 'Loket 1') END
		WHERE uid = $9 AND is_deleted = FALSE
		RETURNING created_at, COALESCE(counter_number, '')`
	var createdAt time.Time
	if err := tx.QueryRow(ctx, query, username, emailPtr, passwordHash, strings.TrimSpace(req.FullName),
		string(req.Role), poliID, req.IsActive, req.CounterNumber, uid).Scan(&createdAt, &req.CounterNumber); err != nil {
		return nil, counterAssignmentError(err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	req.ID = uid
	req.Username = username
	req.PolyclinicID = poliID
	req.Password = ""
	req.Subtitle = req.accessSubtitle()
	req.LastLoginLabel = createdAt.Local().Format("02 Jan 2006")
	return &req, nil
}

func (u *AdminUserDTO) validateCounterAssignment() error {
	if u.Role != domain.RolePetugasLoket {
		u.CounterNumber = ""
	} else if u.CounterNumber != "" && !domain.ValidCounterNumber(u.CounterNumber) {
		return errors.New("petugas harus ditugaskan ke Loket 1 atau Loket 2")
	}
	return nil
}

func (u AdminUserDTO) accessSubtitle() string {
	if u.Role == domain.RolePetugasLoket && u.CounterNumber != "" {
		return u.CounterNumber
	}
	if u.Role == domain.RolePerawat && u.PolyclinicName != "" {
		return "Akses Poli: " + u.PolyclinicName
	}
	return roleSubtitle(u.Role)
}

func (r *AdminRepository) UpdateOwnProfile(ctx context.Context, user *domain.AuthenticatedUser, fullName, email, password string, identity *domain.PatientIdentity) error {
	var hash *string
	if password != "" {
		value, err := r.hasher.Hash(password)
		if err != nil {
			return err
		}
		hash = &value
	}
	if identity == nil {
		return r.pool.QueryRow(ctx, `
			UPDATE users SET full_name = $1, email = NULLIF($2, ''), password = COALESCE($3, password), updated_at = NOW(),
			                 auth_version = auth_version + CASE WHEN $3 IS NULL THEN 0 ELSE 1 END
			WHERE uid = $4 AND is_active = TRUE AND is_deleted = FALSE
			RETURNING full_name, email, auth_version`, fullName, email, hash, user.UID).Scan(&user.FullName, &user.Email, &user.AuthVersion)
	}
	err := r.pool.QueryRow(ctx, `
		UPDATE users SET full_name = $1, email = NULLIF($2, ''), password = COALESCE($3, password), updated_at = NOW(),
		                 auth_version = auth_version + CASE WHEN $3 IS NULL THEN 0 ELSE 1 END,
		                 patient_nik = $5, patient_birth_date = $6::text::date, patient_gender = $7, patient_phone = $8, patient_address = $9
		WHERE uid = $4 AND is_active = TRUE AND is_deleted = FALSE
		RETURNING full_name, email, auth_version`, fullName, email, hash, user.UID,
		identity.NIK, identity.BirthDate, identity.Gender, identity.Phone, identity.Address).Scan(&user.FullName, &user.Email, &user.AuthVersion)
	if err == nil {
		user.PatientIdentity = identity
	}
	return err
}

var ErrLastActiveAdmin = errors.New("admin aktif terakhir harus tetap aktif dengan peran Admin")

func (r *AdminRepository) HasActiveAdmin(ctx context.Context) (bool, error) {
	var exists bool
	err := r.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM users WHERE role = 'ADMIN' AND is_active AND NOT is_deleted)`).Scan(&exists)
	return exists, err
}

func protectLastActiveAdmin(ctx context.Context, tx pgx.Tx, uid string, remainsAdmin bool) error {
	// Serialize status and role changes so two requests cannot remove the last two admins together.
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(237711, 1)`); err != nil {
		return err
	}
	if remainsAdmin {
		return nil
	}
	var lastAdmin bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (
		SELECT 1 FROM users u WHERE u.uid = $1 AND u.role = 'ADMIN' AND u.is_active AND NOT u.is_deleted
		AND NOT EXISTS (SELECT 1 FROM users other WHERE other.id <> u.id AND other.role = 'ADMIN'
			AND other.is_active AND NOT other.is_deleted)
	)`, uid).Scan(&lastAdmin); err != nil {
		return err
	}
	if lastAdmin {
		return ErrLastActiveAdmin
	}
	return nil
}

func (r *AdminRepository) ToggleUserStatus(ctx context.Context, uid string) (bool, string, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return false, "", err
	}
	defer tx.Rollback(ctx)
	if err := protectLastActiveAdmin(ctx, tx, uid, false); err != nil {
		return false, "", err
	}
	const query = `
		UPDATE users SET is_active = NOT is_active, updated_at = NOW(),
		    counter_number = CASE WHEN role = 'PETUGAS_LOKET' AND NOT is_active
		                          THEN COALESCE(counter_number, 'Loket 1') ELSE counter_number END
	WHERE uid = $1 AND is_deleted = FALSE RETURNING is_active, COALESCE(counter_number, '')`
	var active bool
	var counter string
	if err := tx.QueryRow(ctx, query, uid).Scan(&active, &counter); err != nil {
		return false, "", counterAssignmentError(err)
	}
	return active, counter, tx.Commit(ctx)
}

// --- PATIENTS ---

func (r *AdminRepository) ListPatients(ctx context.Context) ([]AdminPatientDTO, error) {
	const query = `
		SELECT p.uid, p.medical_record_no, p.full_name, p.nik, pc.code, p.gender,
		       TO_CHAR(p.date_of_birth, 'YYYY-MM-DD'), p.phone, p.address
		FROM patients p
		JOIN patient_categories pc ON pc.id = p.category_id
		WHERE p.is_deleted = FALSE
		ORDER BY p.id DESC`
	rows, err := r.pool.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	res := make([]AdminPatientDTO, 0)
	for rows.Next() {
		var item AdminPatientDTO
		if err := rows.Scan(&item.ID, &item.MedicalRecordNo, &item.FullName, &item.NIK, &item.Category, &item.Gender, &item.BirthDate, &item.Phone, &item.Address); err != nil {
			return nil, err
		}
		res = append(res, item)
	}
	return res, rows.Err()
}

func (r *AdminRepository) CreatePatient(ctx context.Context, req AdminPatientDTO) (*AdminPatientDTO, error) {
	catID, err := r.getCategoryID(ctx, req.Category)
	if err != nil {
		return nil, err
	}
	uid := uuid.NewString()
	gender := normalizeGender(req.Gender)
	dob, err := parsePatientBirthDate(req.BirthDate)
	if err != nil {
		return nil, err
	}

	const query = `
		INSERT INTO patients (uid, category_id, nik, full_name, medical_record_no, address, gender, date_of_birth, phone)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8::date, $9)`
	if _, err := r.pool.Exec(ctx, query, uid, catID, strings.TrimSpace(req.NIK), strings.TrimSpace(req.FullName), strings.TrimSpace(req.MedicalRecordNo), strings.TrimSpace(req.Address), gender, dob, strings.TrimSpace(req.Phone)); err != nil {
		return nil, err
	}
	req.ID = uid
	req.Gender = gender
	req.BirthDate = dob
	return &req, nil
}

func (r *AdminRepository) UpdatePatient(ctx context.Context, uid string, req AdminPatientDTO) (*AdminPatientDTO, error) {
	catID, err := r.getCategoryID(ctx, req.Category)
	if err != nil {
		return nil, err
	}
	gender := normalizeGender(req.Gender)
	dob, err := parsePatientBirthDate(req.BirthDate)
	if err != nil {
		return nil, err
	}
	const query = `
		UPDATE patients
		SET category_id = $1, nik = $2, full_name = $3, medical_record_no = $4, address = $5, gender = $6, date_of_birth = $7::date, phone = $8, updated_at = NOW()
		WHERE uid = $9 AND is_deleted = FALSE`
	if _, err := r.pool.Exec(ctx, query, catID, strings.TrimSpace(req.NIK), strings.TrimSpace(req.FullName), strings.TrimSpace(req.MedicalRecordNo), strings.TrimSpace(req.Address), gender, dob, strings.TrimSpace(req.Phone), uid); err != nil {
		return nil, err
	}
	req.ID = uid
	req.Gender = gender
	req.BirthDate = dob
	return &req, nil
}

// --- POLYCLINICS ---

func (r *AdminRepository) ListPolyclinics(ctx context.Context) ([]AdminPolyclinicDTO, error) {
	const query = `
		SELECT p.id, p.code, p.name, p.description, p.room_number, p.floor, p.is_active,
		       COUNT(d.id) FILTER (WHERE d.is_deleted = FALSE)
		FROM polyclinics p
		LEFT JOIN doctors d ON d.polyclinic_id = p.id
		WHERE p.is_deleted = FALSE
		GROUP BY p.id
		ORDER BY p.id DESC`
	rows, err := r.pool.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	res := make([]AdminPolyclinicDTO, 0)
	for rows.Next() {
		var item AdminPolyclinicDTO
		if err := rows.Scan(&item.ID, &item.Code, &item.Name, &item.Description, &item.RoomNumber, &item.Floor, &item.IsActive, &item.DoctorCount); err != nil {
			return nil, err
		}
		res = append(res, item)
	}
	return res, rows.Err()
}

func (r *AdminRepository) CreatePolyclinic(ctx context.Context, req AdminPolyclinicDTO) (*AdminPolyclinicDTO, error) {
	uid := uuid.NewString()
	const query = `
		INSERT INTO polyclinics (uid, code, name, room_number, description, floor, is_active)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		RETURNING id`
	if err := r.pool.QueryRow(ctx, query, uid, strings.ToUpper(strings.TrimSpace(req.Code)), strings.TrimSpace(req.Name), strings.TrimSpace(req.RoomNumber), strings.TrimSpace(req.Description), strings.TrimSpace(req.Floor), req.IsActive).Scan(&req.ID); err != nil {
		return nil, err
	}
	return &req, nil
}

func (r *AdminRepository) UpdatePolyclinic(ctx context.Context, id int64, req AdminPolyclinicDTO) (*AdminPolyclinicDTO, error) {
	const query = `
		UPDATE polyclinics
		SET code = $1, name = $2, room_number = $3, description = $4, floor = $5, is_active = $6, updated_at = NOW()
		WHERE id = $7 AND is_deleted = FALSE`
	if _, err := r.pool.Exec(ctx, query, strings.ToUpper(strings.TrimSpace(req.Code)), strings.TrimSpace(req.Name), strings.TrimSpace(req.RoomNumber), strings.TrimSpace(req.Description), strings.TrimSpace(req.Floor), req.IsActive, id); err != nil {
		return nil, err
	}
	req.ID = id
	return &req, nil
}

func (r *AdminRepository) TogglePolyclinicStatus(ctx context.Context, id int64) (bool, error) {
	const query = `UPDATE polyclinics SET is_active = NOT is_active, updated_at = NOW() WHERE id = $1 AND is_deleted = FALSE RETURNING is_active`
	var active bool
	err := r.pool.QueryRow(ctx, query, id).Scan(&active)
	return active, err
}

// --- DOCTORS ---

func (r *AdminRepository) ListDoctors(ctx context.Context) ([]AdminDoctorDTO, error) {
	const query = `
		SELECT d.uid, d.initials, d.full_name, COALESCE(p.name, ''), COALESCE(p.room_number, ''), d.specialization, u.username, d.is_active
		FROM doctors d
		JOIN users u ON u.id = d.user_id
		LEFT JOIN polyclinics p ON p.id = d.polyclinic_id
		WHERE d.is_deleted = FALSE
		ORDER BY d.id DESC`
	rows, err := r.pool.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	res := make([]AdminDoctorDTO, 0)
	for rows.Next() {
		var item AdminDoctorDTO
		if err := rows.Scan(&item.ID, &item.Initials, &item.FullName, &item.PolyclinicName, &item.RoomNumber, &item.Specialization, &item.Username, &item.IsActive); err != nil {
			return nil, err
		}
		res = append(res, item)
	}
	return res, rows.Err()
}

func (r *AdminRepository) CreateDoctor(ctx context.Context, req AdminDoctorDTO) (*AdminDoctorDTO, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	username := strings.ToLower(strings.TrimPrefix(strings.TrimSpace(req.Username), "@"))
	if username == "" {
		username = "dr." + strings.ToLower(strings.TrimSpace(req.Initials))
	}

	var userID int64
	err = tx.QueryRow(ctx, `SELECT id FROM users WHERE LOWER(username) = $1 AND is_deleted = FALSE`, username).Scan(&userID)
	if errors.Is(err, pgx.ErrNoRows) {
		hashed, hashErr := r.hasher.Hash(uuid.NewString())
		if hashErr != nil {
			return nil, hashErr
		}
		err = tx.QueryRow(ctx, `
			INSERT INTO users (uid, username, password, full_name, role, is_active)
			VALUES ($1, $2, $3, $4, 'DOKTER', $5)
			RETURNING id`,
			uuid.NewString(), username, hashed, strings.TrimSpace(req.FullName), req.IsActive,
		).Scan(&userID)
	}
	if err != nil {
		return nil, err
	}

	var poliID *int64
	if strings.TrimSpace(req.PolyclinicName) != "" {
		var pid int64
		var poliActive bool
		if err := tx.QueryRow(ctx, `SELECT id, is_active FROM polyclinics WHERE LOWER(name) = LOWER($1) AND is_deleted = FALSE LIMIT 1`, strings.TrimSpace(req.PolyclinicName)).Scan(&pid, &poliActive); err != nil {
			return nil, fmt.Errorf("poliklinik tidak ditemukan")
		}
		if !poliActive {
			return nil, fmt.Errorf("poliklinik %q sedang nonaktif dan tidak dapat dipilih", req.PolyclinicName)
		}
		poliID = &pid
	}

	uid := uuid.NewString()
	initials := strings.ToUpper(strings.TrimSpace(req.Initials))
	if _, err := tx.Exec(ctx, `
		INSERT INTO doctors (uid, user_id, polyclinic_id, initials, full_name, specialization, is_active)
		VALUES ($1, $2, $3, $4, $5, $6, $7)`,
		uid, userID, poliID, initials, strings.TrimSpace(req.FullName), strings.TrimSpace(req.Specialization), req.IsActive,
	); err != nil {
		return nil, err
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}

	req.ID = uid
	req.Initials = initials
	req.Username = username
	return &req, nil
}

func (r *AdminRepository) UpdateDoctor(ctx context.Context, uid string, req AdminDoctorDTO) (*AdminDoctorDTO, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	var poliID *int64
	if strings.TrimSpace(req.PolyclinicName) != "" {
		var pid int64
		if err := tx.QueryRow(ctx, `SELECT id FROM polyclinics WHERE LOWER(name) = LOWER($1) AND is_deleted = FALSE LIMIT 1`, strings.TrimSpace(req.PolyclinicName)).Scan(&pid); err == nil {
			poliID = &pid
		}
	}
	initials := strings.ToUpper(strings.TrimSpace(req.Initials))
	const query = `
		UPDATE doctors
		SET initials = $1, full_name = $2, specialization = $3, polyclinic_id = $4, is_active = $5, updated_at = NOW()
		WHERE uid = $6 AND is_deleted = FALSE RETURNING user_id`
	var userID int64
	if err := tx.QueryRow(ctx, query, initials, strings.TrimSpace(req.FullName), strings.TrimSpace(req.Specialization), poliID, req.IsActive, uid).Scan(&userID); err != nil {
		return nil, err
	}
	username := strings.ToLower(strings.TrimPrefix(strings.TrimSpace(req.Username), "@"))
	if username != "" && (len(username) < 3 || len(username) > 50 || strings.ContainsAny(username, "@ \t\r\n")) {
		return nil, errors.New("username dokter harus 3–50 karakter tanpa spasi atau tanda @")
	}
	err = tx.QueryRow(ctx, `UPDATE users SET username = COALESCE(NULLIF($1, ''), username), updated_at = NOW()
		WHERE id = $2 AND NOT is_deleted AND ($1 IN ('', username) OR role = 'DOKTER') RETURNING username`, username, userID).Scan(&req.Username)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errors.New("username hanya bisa diubah untuk akun dokter yang masih terdaftar")
	}
	var conflict *pgconn.PgError
	if errors.As(err, &conflict) && conflict.Code == "23505" {
		return nil, errors.New("username dokter sudah digunakan")
	}
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	req.ID = uid
	req.Initials = initials
	return &req, nil
}

func (r *AdminRepository) ToggleDoctorStatus(ctx context.Context, uid string) (bool, error) {
	const query = `UPDATE doctors SET is_active = NOT is_active, updated_at = NOW() WHERE uid = $1 AND is_deleted = FALSE RETURNING is_active`
	var active bool
	err := r.pool.QueryRow(ctx, query, uid).Scan(&active)
	return active, err
}

// --- SCHEDULES & QUOTAS ---

var errSundayPractice = errors.New("Hari Minggu libur praktik. Pilih Senin sampai Sabtu.")

func practiceDateForAdmin(raw string) (string, error) {
	date, err := bookingDate(raw)
	if err != nil {
		return "", fmt.Errorf("tanggal praktik tidak valid")
	}
	parsed, _ := time.Parse(time.DateOnly, date)
	if parsed.Weekday() == time.Sunday {
		return "", errSundayPractice
	}
	return date, nil
}

var errQuotaBelowBookings = errors.New("kuota tidak boleh lebih kecil dari jumlah booking yang sudah terisi")

const scheduleHasBookings = `EXISTS (
	SELECT 1 FROM bookings b WHERE b.schedule_id = s.id AND NOT b.is_deleted AND b.booking_status <> 'CANCELLED'
)`

func (r *AdminRepository) ListSchedules(ctx context.Context, bookableOnly bool) ([]AdminScheduleDTO, error) {
	const query = `
		SELECT s.uid, d.initials, d.full_name, d.specialization, p.name, p.room_number,
		       TO_CHAR(s.practice_date, 'YYYY-MM-DD'),
		       TO_CHAR(s.start_time, 'HH24:MI'), TO_CHAR(s.end_time, 'HH24:MI'),
		       s.is_active, s.booking_closed, ` + scheduleClosesAtMillis + `,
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
		    AND d.polyclinic_id = s.polyclinic_id AND s.end_time > s.start_time))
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
			&item.PracticeDate, &startHM, &endHM, &item.IsActive, &item.BookingClosed, &item.BookingClosesAt,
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

func (r *AdminRepository) CreateSchedule(ctx context.Context, req AdminScheduleDTO) (*AdminScheduleDTO, error) {
	date, err := practiceDateForAdmin(req.PracticeDate)
	if err != nil {
		return nil, err
	}
	items, err := r.createSchedules(ctx, req, []string{date})
	if err != nil {
		return nil, err
	}
	return &items[0], nil
}

func (r *AdminRepository) CreateScheduleRange(ctx context.Context, req AdminScheduleDTO, endDate string) ([]AdminScheduleDTO, error) {
	start, startErr := time.Parse(time.DateOnly, strings.TrimSpace(req.PracticeDate))
	end, endErr := time.Parse(time.DateOnly, strings.TrimSpace(endDate))
	if startErr != nil || endErr != nil || end.Before(start) || end.After(start.AddDate(0, 0, 6)) {
		return nil, fmt.Errorf("periode jadwal harus antara satu dan tujuh hari")
	}
	dates := make([]string, 0, 7)
	for date := start; !date.After(end); date = date.AddDate(0, 0, 1) {
		if date.Weekday() != time.Sunday {
			dates = append(dates, date.Format(time.DateOnly))
		}
	}
	if len(dates) == 0 {
		return nil, errSundayPractice
	}
	return r.createSchedules(ctx, req, dates)
}

// SaveScheduleDates applies one doctor's session and quota to the selected dates.
func (r *AdminRepository) SaveScheduleDates(ctx context.Context, uid string, req AdminScheduleDTO, selected []string) ([]AdminScheduleDTO, error) {
	if len(selected) == 0 {
		return nil, fmt.Errorf("pilih setidaknya satu tanggal praktik")
	}
	if req.UMUMTotal < 0 || req.UMUMTotal > 100 || req.VIPTotal < 0 || req.VIPTotal > 50 {
		return nil, fmt.Errorf("kuota UMUM harus 0–100 dan kuota VIP 0–50")
	}
	dates := make([]string, 0, len(selected))
	seen := make(map[string]bool, len(selected))
	for _, raw := range selected {
		date, err := practiceDateForAdmin(raw)
		if err != nil {
			return nil, err
		}
		if !seen[date] {
			seen[date] = true
			dates = append(dates, date)
		}
	}
	slices.Sort(dates)
	req.UMUMBooked, req.VIPBooked = 0, 0
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	if uid == "" {
		items, err := createSchedulesInTx(ctx, tx, req, dates)
		if err != nil {
			return nil, err
		}
		if req.RepeatWeekly {
			if err := applyWeeklyRules(ctx, tx, items); err != nil {
				return nil, err
			}
		}
		if err := tx.Commit(ctx); err != nil {
			return nil, err
		}
		return items, nil
	}

	var scheduleID, doctorID, poliID int64
	if err := tx.QueryRow(ctx, `
		SELECT s.id, d.id, p.id, d.initials, d.full_name, d.specialization, p.name, p.room_number
		FROM schedules s JOIN doctors d ON d.id=s.doctor_id JOIN polyclinics p ON p.id=s.polyclinic_id
		WHERE s.uid=$1 AND NOT s.is_deleted FOR UPDATE OF d`, uid,
	).Scan(&scheduleID, &doctorID, &poliID, &req.DoctorInitials, &req.DoctorName, &req.Specialization, &req.PolyclinicName, &req.RoomShort); err != nil {
		return nil, err
	}
	var originalDate string
	if err := tx.QueryRow(ctx, `SELECT practice_date::text FROM schedules WHERE id=$1 FOR UPDATE`, scheduleID).Scan(&originalDate); err != nil {
		return nil, err
	}
	dateToUpdate := originalDate
	if !seen[originalDate] {
		var booked bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM bookings WHERE schedule_id=$1 AND NOT is_deleted AND booking_status<>'CANCELLED')`, scheduleID).Scan(&booked); err != nil {
			return nil, err
		}
		if booked {
			// An omitted booked slot stays in place. Save the selection as additional slots.
			dateToUpdate = ""
		} else {
			dateToUpdate = dates[0]
		}
	}
	items := make([]AdminScheduleDTO, 0, len(dates))
	if dateToUpdate != "" {
		req.PracticeDate = dateToUpdate
		updated, err := updateSchedule(ctx, tx, uid, req, doctorID)
		if err != nil {
			return nil, err
		}
		items = append(items, *updated)
	}
	if len(dates) > len(items) {
		umumCatID, vipCatID, err := scheduleCategoryIDs(ctx, tx)
		if err != nil {
			return nil, err
		}
		startHM, endHM, err := parseTimeRange(req.TimeRange, req.SessionName)
		if err != nil {
			return nil, err
		}
		for _, date := range dates {
			if date == dateToUpdate {
				continue
			}
			item := req
			item.PracticeDate = date
			if err := insertScheduleWithQuotas(ctx, tx, &item, doctorID, poliID, umumCatID, vipCatID, startHM, endHM); err != nil {
				return nil, err
			}
			items = append(items, item)
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return items, nil
}

// RepeatScheduleWeek copies active slots into the following week with fresh quotas.
func (r *AdminRepository) RepeatScheduleWeek(ctx context.Context, startDate string) ([]AdminScheduleDTO, error) {
	start, err := time.Parse(time.DateOnly, strings.TrimSpace(startDate))
	if err != nil {
		return nil, fmt.Errorf("tanggal awal minggu tidak valid")
	}
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	rows, err := tx.Query(ctx, `
		SELECT s.uid,d.id,p.id,d.initials,d.full_name,d.specialization,p.name,p.room_number,
		       s.practice_date::text,TO_CHAR(s.start_time,'HH24:MI'),TO_CHAR(s.end_time,'HH24:MI'),
		       qu.category_id,qv.category_id,qu.total_quota,qv.total_quota
		FROM schedules s JOIN doctors d ON d.id=s.doctor_id JOIN polyclinics p ON p.id=s.polyclinic_id
		JOIN schedule_quotas qu ON qu.schedule_id=s.id AND qu.patient_type='UMUM' AND NOT qu.is_deleted AND qu.is_active
		JOIN schedule_quotas qv ON qv.schedule_id=s.id AND qv.patient_type='VIP' AND NOT qv.is_deleted AND qv.is_active
		WHERE s.practice_date BETWEEN $1::date AND $1::date+6
		  AND EXTRACT(ISODOW FROM s.practice_date) <> 7
	  AND s.is_active AND NOT s.is_deleted AND NOT s.booking_closed AND d.is_active AND NOT d.is_deleted AND p.is_active AND NOT p.is_deleted
		ORDER BY d.id,s.practice_date,s.start_time
		FOR UPDATE OF s,d,p,qu,qv`, start.Format(time.DateOnly))
	if err != nil {
		return nil, err
	}
	type slot struct {
		item                              AdminScheduleDTO
		doctorID, poliID, umumCat, vipCat int64
		start, end                        string
	}
	var source []slot
	for rows.Next() {
		var s slot
		if err = rows.Scan(&s.item.ID, &s.doctorID, &s.poliID, &s.item.DoctorInitials, &s.item.DoctorName, &s.item.Specialization, &s.item.PolyclinicName, &s.item.RoomShort, &s.item.PracticeDate, &s.start, &s.end, &s.umumCat, &s.vipCat, &s.item.UMUMTotal, &s.item.VIPTotal); err != nil {
			rows.Close()
			return nil, err
		}
		source = append(source, s)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return nil, err
	}
	if len(source) == 0 {
		return nil, fmt.Errorf("belum ada jadwal aktif pada minggu ini")
	}
	added := make([]AdminScheduleDTO, 0, len(source))
	for _, s := range source {
		date, err := time.Parse(time.DateOnly, s.item.PracticeDate)
		if err != nil {
			return nil, err
		}
		s.item.PracticeDate = date.AddDate(0, 0, 7).Format(time.DateOnly)
		var exists bool
		if err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM schedules WHERE doctor_id=$1 AND practice_date=$2::date AND start_time=$3::time AND NOT is_deleted)`, s.doctorID, s.item.PracticeDate, s.start).Scan(&exists); err != nil {
			return nil, err
		}
		if exists {
			continue
		}
		s.item.IsActive = true
		if err = insertScheduleWithQuotas(ctx, tx, &s.item, s.doctorID, s.poliID, s.umumCat, s.vipCat, s.start, s.end); err != nil {
			return nil, err
		}
		added = append(added, s.item)
	}
	if err = tx.Commit(ctx); err != nil {
		return nil, err
	}
	return added, nil
}

func (r *AdminRepository) createSchedules(ctx context.Context, req AdminScheduleDTO, dates []string) ([]AdminScheduleDTO, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	items, err := createSchedulesInTx(ctx, tx, req, dates)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return items, nil
}

func createSchedulesInTx(ctx context.Context, tx pgx.Tx, req AdminScheduleDTO, dates []string) ([]AdminScheduleDTO, error) {
	var doctorID, poliID int64
	var doctorActive bool
	if err := tx.QueryRow(ctx, `SELECT id, COALESCE(polyclinic_id, 0), is_active FROM doctors WHERE UPPER(initials) = UPPER($1) AND is_deleted = FALSE LIMIT 1 FOR UPDATE`, strings.TrimSpace(req.DoctorInitials)).Scan(&doctorID, &poliID, &doctorActive); err != nil {
		return nil, fmt.Errorf("dokter tidak ditemukan: %w", err)
	}
	if !doctorActive {
		return nil, fmt.Errorf("dokter sedang nonaktif dan tidak dapat ditambahkan ke jadwal")
	}
	var err error
	req.PolyclinicName, req.RoomShort, err = findPracticeClinic(ctx, tx, poliID, req.PolyclinicName)
	if err != nil {
		return nil, err
	}

	startHM, endHM, err := parseTimeRange(req.TimeRange, req.SessionName)
	if err != nil {
		return nil, err
	}
	umumCatID, vipCatID, err := scheduleCategoryIDs(ctx, tx)
	if err != nil {
		return nil, err
	}
	items := make([]AdminScheduleDTO, 0, len(dates))
	for _, date := range dates {
		item := req
		item.PracticeDate = date
		if err := insertScheduleWithQuotas(ctx, tx, &item, doctorID, poliID, umumCatID, vipCatID, startHM, endHM); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, nil
}

func findPracticeClinic(ctx context.Context, tx pgx.Tx, assignedID int64, requestedName string) (name, room string, err error) {
	err = tx.QueryRow(ctx, `SELECT name, room_number FROM polyclinics WHERE id = $1 AND is_active AND NOT is_deleted
		AND ($2 = '' OR LOWER(name) = LOWER($2))`, assignedID, strings.TrimSpace(requestedName)).Scan(&name, &room)
	if errors.Is(err, pgx.ErrNoRows) {
		err = errors.New("pilih poliklinik aktif tempat dokter ditugaskan")
	}
	return name, room, err
}

func scheduleCategoryIDs(ctx context.Context, tx pgx.Tx) (int64, int64, error) {
	var umum, vip int64
	if err := tx.QueryRow(ctx, `
		SELECT umum.id, vip.id FROM patient_categories umum CROSS JOIN patient_categories vip
		WHERE umum.code = 'UMUM' AND vip.code = 'VIP' AND NOT umum.is_deleted AND NOT vip.is_deleted`,
	).Scan(&umum, &vip); err != nil {
		return 0, 0, fmt.Errorf("kategori kuota praktik belum tersedia: %w", err)
	}
	return umum, vip, nil
}

var ErrScheduleConflict = errors.New("Jadwal sudah ada")

func checkScheduleSlot(ctx context.Context, tx pgx.Tx, doctorID int64, date, startHM, endHM, excludedUID string) error {
	var duplicateExists bool
	if err := tx.QueryRow(ctx, `
		SELECT EXISTS(
			SELECT 1 FROM schedules s
			WHERE doctor_id = $1
			  AND practice_date = $2::date
			  AND start_time < $4::time AND end_time > $3::time
			  AND uid <> $5
			  AND is_deleted = FALSE
			  AND (NOT s.booking_closed OR `+scheduleHasBookings+`)
		)`, doctorID, date, startHM, endHM, excludedUID).Scan(&duplicateExists); err != nil {
		return err
	}
	if duplicateExists {
		return fmt.Errorf("%w dan waktunya berbenturan dengan %s pukul %s–%s WIB.", ErrScheduleConflict, date, startHM, endHM)
	}
	return nil
}

func insertScheduleWithQuotas(ctx context.Context, tx pgx.Tx, req *AdminScheduleDTO, doctorID, poliID, umumCatID, vipCatID int64, startHM, endHM string) error {
	if err := checkScheduleSlot(ctx, tx, doctorID, req.PracticeDate, startHM, endHM, ""); err != nil {
		return err
	}
	uid := uuid.NewString()
	var scheduleID int64
	if err := tx.QueryRow(ctx, `
		INSERT INTO schedules (uid, doctor_id, polyclinic_id, practice_date, start_time, end_time, is_active)
		VALUES ($1, $2, $3, $4::date, $5::time, $6::time, $7)
		RETURNING id, booking_closed`,
		uid, doctorID, poliID, req.PracticeDate, startHM, endHM, req.IsActive,
	).Scan(&scheduleID, &req.BookingClosed); err != nil {
		return err
	}

	umumRem := max(0, req.UMUMTotal-req.UMUMBooked)
	vipRem := max(0, req.VIPTotal-req.VIPBooked)

	if _, err := tx.Exec(ctx, `
		INSERT INTO schedule_quotas (uid, schedule_id, category_id, patient_type, total_quota, booked_count, remaining_quota, is_active)
		VALUES ($1, $2, $3, 'UMUM', $4, $5, $6, $7),
		       ($8, $2, $9, 'VIP', $10, $11, $12, $7)`,
		uuid.NewString(), scheduleID, umumCatID, req.UMUMTotal, req.UMUMBooked, umumRem, req.IsActive,
		uuid.NewString(), vipCatID, req.VIPTotal, req.VIPBooked, vipRem,
	); err != nil {
		return err
	}

	req.ID = uid
	req.TimeRange = fmt.Sprintf("%s - %s WIB", startHM, endHM)
	req.SessionName = inferSessionName(startHM)
	return nil
}

func (r *AdminRepository) UpdateSchedule(ctx context.Context, uid string, req AdminScheduleDTO) (*AdminScheduleDTO, error) {
	practiceDate, err := practiceDateForAdmin(req.PracticeDate)
	if err != nil {
		return nil, err
	}
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	var doctorID int64
	if err := tx.QueryRow(ctx, `
		SELECT d.id FROM schedules s JOIN doctors d ON d.id = s.doctor_id
		WHERE s.uid = $1 AND s.is_deleted = FALSE FOR UPDATE OF d`, uid,
	).Scan(&doctorID); err != nil {
		return nil, err
	}
	req.PracticeDate = practiceDate
	updated, err := updateSchedule(ctx, tx, uid, req, doctorID)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return updated, nil
}

func updateSchedule(ctx context.Context, tx pgx.Tx, uid string, req AdminScheduleDTO, doctorID int64) (*AdminScheduleDTO, error) {
	startHM, endHM, err := parseTimeRange(req.TimeRange, req.SessionName)
	if err != nil {
		return nil, err
	}
	var timeChanged, booked bool
	if err := tx.QueryRow(ctx, `SELECT (s.practice_date, s.start_time, s.end_time) IS DISTINCT FROM ($2::date, $3::time, $4::time),
		`+scheduleHasBookings+` FROM schedules s WHERE s.uid = $1 AND NOT s.is_deleted FOR UPDATE OF s`,
		uid, req.PracticeDate, startHM, endHM).Scan(&timeChanged, &booked); err != nil {
		return nil, err
	}
	if timeChanged && booked {
		return nil, errors.New("waktu praktik tidak bisa diubah karena sudah ada tiket. Atur jadwal pengganti untuk memindahkan pasien")
	}
	if timeChanged {
		if err := checkScheduleSlot(ctx, tx, doctorID, req.PracticeDate, startHM, endHM, uid); err != nil {
			return nil, err
		}
	}
	var scheduleID int64
	if err := tx.QueryRow(ctx, `
		UPDATE schedules
		SET practice_date = $1::date, start_time = $2::time, end_time = $3::time, is_active = $4, updated_at = NOW()
		WHERE uid = $5 AND is_deleted = FALSE
		RETURNING id, booking_closed`,
		req.PracticeDate, startHM, endHM, req.IsActive, uid,
	).Scan(&scheduleID, &req.BookingClosed); err != nil {
		return nil, err
	}

	if _, err := tx.Exec(ctx, `
		UPDATE schedule_quotas
		SET total_quota = CASE WHEN patient_type = 'UMUM' THEN $1::int ELSE $2::int END,
		    remaining_quota = GREATEST((CASE WHEN patient_type = 'UMUM' THEN $1::int ELSE $2::int END) - booked_count, 0),
		    is_active = $3,
		    updated_at = NOW()
		WHERE schedule_id = $4 AND is_deleted = FALSE`,
		req.UMUMTotal, req.VIPTotal, req.IsActive, scheduleID,
	); err != nil {
		return nil, err
	}

	if err := tx.QueryRow(ctx, `
		SELECT COALESCE(MAX(booked_count) FILTER(WHERE patient_type='UMUM'),0),
		       COALESCE(MAX(booked_count) FILTER(WHERE patient_type='VIP'),0)
		FROM schedule_quotas WHERE schedule_id=$1 AND NOT is_deleted`, scheduleID,
	).Scan(&req.UMUMBooked, &req.VIPBooked); err != nil {
		return nil, err
	}
	if req.UMUMTotal < req.UMUMBooked || req.VIPTotal < req.VIPBooked {
		return nil, errQuotaBelowBookings
	}
	req.ID = uid
	req.TimeRange = fmt.Sprintf("%s - %s WIB", startHM, endHM)
	req.SessionName = inferSessionName(startHM)
	return &req, nil
}

func (r *AdminRepository) ToggleScheduleStatus(ctx context.Context, uid string) (bool, error) {
	const query = `UPDATE schedules SET is_active = NOT is_active, updated_at = NOW() WHERE uid = $1 AND is_deleted = FALSE RETURNING is_active`
	var active bool
	err := r.pool.QueryRow(ctx, query, uid).Scan(&active)
	return active, err
}

// ReleaseVIPQuota transfers all unused VIP quota slots into the UMUM quota for a schedule.
func (r *AdminRepository) ReleaseVIPQuota(ctx context.Context, scheduleUID string) (int, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback(ctx)

	var scheduleID int64
	if err := tx.QueryRow(ctx, `SELECT id FROM schedules WHERE uid = $1 AND is_active AND NOT is_deleted AND NOT booking_closed FOR UPDATE`, scheduleUID).Scan(&scheduleID); err != nil {
		return 0, fmt.Errorf("jadwal aktif tidak ditemukan")
	}

	var vipBooked, vipRemaining int
	if err := tx.QueryRow(ctx, `
		SELECT booked_count, remaining_quota
		FROM schedule_quotas
		WHERE schedule_id = $1 AND patient_type = 'VIP' AND is_active AND NOT is_deleted
		FOR UPDATE`, scheduleID).Scan(&vipBooked, &vipRemaining); err != nil {
		return 0, fmt.Errorf("kuota VIP jadwal tidak ditemukan")
	}
	if vipRemaining <= 0 {
		return 0, fmt.Errorf("tidak ada sisa kuota VIP yang bisa dialihkan")
	}

	if _, err := tx.Exec(ctx, `
		UPDATE schedule_quotas
		SET total_quota = $1, remaining_quota = 0, updated_at = NOW()
		WHERE schedule_id = $2 AND patient_type = 'VIP' AND is_deleted = FALSE`,
		vipBooked, scheduleID); err != nil {
		return 0, err
	}

	updated, err := tx.Exec(ctx, `
		UPDATE schedule_quotas
		SET total_quota = total_quota + $1, remaining_quota = remaining_quota + $1, updated_at = NOW()
		WHERE schedule_id = $2 AND patient_type = 'UMUM' AND is_active AND NOT is_deleted`, vipRemaining, scheduleID)
	if err != nil {
		return 0, err
	}
	if updated.RowsAffected() != 1 {
		return 0, fmt.Errorf("pengalihan gagal karena kuota UMUM tidak aktif atau tidak tersedia")
	}

	if err := tx.Commit(ctx); err != nil {
		return 0, err
	}
	return vipRemaining, nil
}

func (r *AdminRepository) getCategoryID(ctx context.Context, code string) (int64, error) {
	clean := "UMUM"
	if strings.EqualFold(strings.TrimSpace(code), "VIP") {
		clean = "VIP"
	}
	var id int64
	err := r.pool.QueryRow(ctx, `SELECT id FROM patient_categories WHERE code = $1 AND is_deleted = FALSE LIMIT 1`, clean).Scan(&id)
	return id, err
}

func roleSubtitle(role domain.UserRole) string {
	switch role {
	case domain.RoleAdmin:
		return "Administrator Sistem"
	case domain.RolePetugasLoket:
		return "Petugas Loket Pendaftaran"
	case domain.RolePerawat:
		return "Perawat Poliklinik"
	case domain.RoleDokter:
		return "Dokter Spesialis"
	default:
		return "Pengguna Sistem"
	}
}

func normalizeGender(raw string) string {
	upper := strings.ToUpper(strings.TrimSpace(raw))
	if strings.HasPrefix(upper, "P") {
		return "P"
	}
	return "L"
}

func parsePatientBirthDate(raw string) (string, error) {
	clean := strings.TrimSpace(raw)
	for _, layout := range []string{time.DateOnly, "02/01/2006"} {
		date, err := time.Parse(layout, clean)
		if err == nil && date.Year() > 0 && date.Format(time.DateOnly) <= time.Now().In(wib).Format(time.DateOnly) {
			return date.Format(time.DateOnly), nil
		}
	}
	return "", errors.New("tanggal lahir tidak valid atau melebihi tanggal hari ini")
}

func parseTimeRange(timeRange, sessionName string) (string, string, error) {
	if strings.TrimSpace(timeRange) == "" {
		switch strings.ToUpper(sessionName) {
		case "SIANG":
			return "13:00", "16:00", nil
		case "SORE":
			return "16:30", "19:30", nil
		default:
			return "08:00", "12:00", nil
		}
	}
	clean := strings.NewReplacer("WIB", "", "–", "-", "—", "-").Replace(strings.ToUpper(timeRange))
	start, end, found := strings.Cut(clean, "-")
	start, end = strings.TrimSpace(start), strings.TrimSpace(end)
	from, fromErr := time.Parse("15:04", start)
	until, endErr := time.Parse("15:04", end)
	if !found || fromErr != nil || (end != "24:00" && (endErr != nil || !until.After(from))) {
		return "", "", errors.New("jam selesai praktik harus lebih akhir dari jam mulai")
	}
	start = from.Format("15:04")
	if end != "24:00" {
		end = until.Format("15:04")
	}
	return start, end, nil
}

func inferSessionName(startHM string) string {
	if startHM >= "16:00" {
		return "SORE"
	}
	if startHM >= "12:00" {
		return "SIANG"
	}
	return "PAGI"
}
