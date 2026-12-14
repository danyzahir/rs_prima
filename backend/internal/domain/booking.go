package domain

import "time"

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
