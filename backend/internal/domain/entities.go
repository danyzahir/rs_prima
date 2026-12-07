package domain

import "time"

// UserRole represents system user roles aligned with users.role and frontend UserRoleSchema.
type UserRole string

const (
	CounterOne = "Loket 1"
	CounterTwo = "Loket 2"
)

func ValidCounterNumber(value string) bool {
	return value == CounterOne || value == CounterTwo
}

const (
	RoleAdmin        UserRole = "ADMIN"
	RolePetugasLoket UserRole = "PETUGAS_LOKET"
	RolePerawat      UserRole = "PERAWAT"
	RoleDokter       UserRole = "DOKTER"
	RoleUser         UserRole = "USER"
)

// IsValid checks whether the role is one of the supported system roles.
func (r UserRole) IsValid() bool {
	switch r {
	case RoleAdmin, RolePetugasLoket, RolePerawat, RoleDokter, RoleUser:
		return true
	default:
		return false
	}
}

// RedirectPath returns the default frontend route after authentication for each role.
func (r UserRole) RedirectPath() string {
	switch r {
	case RoleAdmin:
		return "/admin/dashboard"
	case RolePerawat:
		return "/antrean/tts"
	case RolePetugasLoket:
		return "/loket/booking"
	case RoleDokter:
		return "/antrean/tv"
	case RoleUser:
		return "/user"
	default:
		return "/"
	}
}

// PatientCategory maps to table `patient_categories` (Zona 1).
type PatientCategory struct {
	ID          int64     `json:"id"`
	UID         string    `json:"uid"`
	Code        string    `json:"code"`
	Name        string    `json:"name"`
	IsVIP       bool      `json:"is_vip"`
	Description *string   `json:"description,omitempty"`
	IsDeleted   bool      `json:"is_deleted"`
	CreatedAt   time.Time `json:"created_at"`
	UpdatedAt   time.Time `json:"updated_at"`
}

// User maps to table `users` (Zona 1).
type User struct {
	ID              int64           `json:"id"`
	UID             string          `json:"uid"`
	Username        string          `json:"username"`
	Email           *string         `json:"email"`
	Password        string          `json:"-"`
	AuthVersion     int64           `json:"-"`
	FullName        string          `json:"full_name"`
	Role            UserRole        `json:"role"`
	PolyclinicID    *int64          `json:"polyclinic_id,omitempty"`
	PolyclinicName  string          `json:"polyclinic_name,omitempty"`
	CounterNumber   string          `json:"counter_number,omitempty"`
	PatientIdentity PatientIdentity `json:"-"`
	IsActive        bool            `json:"is_active"`
	IsDeleted       bool            `json:"is_deleted"`
	CreatedAt       time.Time       `json:"created_at"`
	UpdatedAt       time.Time       `json:"updated_at"`
}

// Polyclinic maps to table `polyclinics` (Zona 1).
type Polyclinic struct {
	ID         int64     `json:"id"`
	UID        string    `json:"uid"`
	Code       string    `json:"code"`
	Name       string    `json:"name"`
	RoomNumber string    `json:"room_number"`
	IsDeleted  bool      `json:"is_deleted"`
	CreatedAt  time.Time `json:"created_at"`
	UpdatedAt  time.Time `json:"updated_at"`
}

// Patient maps to table `patients` (Zona 2).
type Patient struct {
	ID              int64     `json:"id"`
	UID             string    `json:"uid"`
	CategoryID      int64     `json:"category_id"`
	NIK             string    `json:"nik"`
	FullName        string    `json:"full_name"`
	MedicalRecordNo string    `json:"medical_record_no"`
	Address         string    `json:"address"`
	Gender          string    `json:"gender"`
	DateOfBirth     time.Time `json:"date_of_birth"`
	Phone           string    `json:"phone"`
	IsDeleted       bool      `json:"is_deleted"`
	CreatedAt       time.Time `json:"created_at"`
	UpdatedAt       time.Time `json:"updated_at"`
}

// Doctor maps to table `doctors` (Zona 2).
type Doctor struct {
	ID             int64     `json:"id"`
	UID            string    `json:"uid"`
	UserID         int64     `json:"user_id"`
	Initials       string    `json:"initials"`
	FullName       string    `json:"full_name"`
	Specialization string    `json:"specialization"`
	IsActive       bool      `json:"is_active"`
	IsDeleted      bool      `json:"is_deleted"`
	CreatedAt      time.Time `json:"created_at"`
	UpdatedAt      time.Time `json:"updated_at"`
}

// Schedule maps to table `schedules` (Zona 3).
type Schedule struct {
	ID           int64     `json:"id"`
	UID          string    `json:"uid"`
	DoctorID     int64     `json:"doctor_id"`
	PolyclinicID int64     `json:"polyclinic_id"`
	PracticeDate time.Time `json:"practice_date"`
	StartTime    string    `json:"start_time"`
	EndTime      string    `json:"end_time"`
	IsActive     bool      `json:"is_active"`
	IsDeleted    bool      `json:"is_deleted"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`
}

// ScheduleQuota maps to table `schedule_quotas` (Zona 3).
type ScheduleQuota struct {
	ID             int64     `json:"id"`
	UID            string    `json:"uid"`
	ScheduleID     int64     `json:"schedule_id"`
	CategoryID     int64     `json:"category_id"`
	PatientType    string    `json:"patient_type"`
	TotalQuota     int       `json:"total_quota"`
	BookedCount    int       `json:"booked_count"`
	RemainingQuota int       `json:"remaining_quota"`
	IsActive       bool      `json:"is_active"`
	IsDeleted      bool      `json:"is_deleted"`
	CreatedAt      time.Time `json:"created_at"`
	UpdatedAt      time.Time `json:"updated_at"`
}

// Booking maps to table `bookings` (Zona 3).
type Booking struct {
	ID                 int64     `json:"id"`
	UID                string    `json:"uid"`
	BookingCode        string    `json:"booking_code"`
	PatientID          int64     `json:"patient_id"`
	ScheduleID         int64     `json:"schedule_id"`
	QuotaID            int64     `json:"quota_id"`
	RegisteredByUserID int64     `json:"registered_by_user_id"`
	PatientType        string    `json:"patient_type"`
	Complaint          *string   `json:"complaint,omitempty"`
	BookingStatus      string    `json:"booking_status"`
	BookedAt           time.Time `json:"booked_at"`
	IsDeleted          bool      `json:"is_deleted"`
	CreatedAt          time.Time `json:"created_at"`
	UpdatedAt          time.Time `json:"updated_at"`
}

// Queue maps to table `queues` (Zona 3).
type Queue struct {
	ID                int64      `json:"id"`
	UID               string     `json:"uid"`
	BookingID         int64      `json:"booking_id"`
	ScheduleID        int64      `json:"schedule_id"`
	CheckedInByUserID *int64     `json:"checked_in_by_user_id,omitempty"`
	DoctorInitials    string     `json:"doctor_initials"`
	QueueNumber       int        `json:"queue_number"`
	QueueCode         string     `json:"queue_code"`
	PatientType       string     `json:"patient_type"`
	PriorityLevel     int        `json:"priority_level"`
	CounterNumber     *string    `json:"counter_number,omitempty"`
	CheckInNotes      *string    `json:"check_in_notes,omitempty"`
	Diagnosis         *string    `json:"diagnosis,omitempty"`
	QueueStatus       string     `json:"queue_status"`
	CheckedInAt       *time.Time `json:"checked_in_at,omitempty"`
	CalledAt          *time.Time `json:"called_at,omitempty"`
	CompletedAt       *time.Time `json:"completed_at,omitempty"`
	IsDeleted         bool       `json:"is_deleted"`
	CreatedAt         time.Time  `json:"created_at"`
	UpdatedAt         time.Time  `json:"updated_at"`
}
