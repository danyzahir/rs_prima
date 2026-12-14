package domain

import "time"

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
