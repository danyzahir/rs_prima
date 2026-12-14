package domain

import "time"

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
