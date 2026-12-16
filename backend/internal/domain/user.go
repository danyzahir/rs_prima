package domain

import (
	"context"
	"time"
)

// UserRole represents system user roles aligned with users.role and frontend UserRoleSchema.
type UserRole string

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

// UserRepository defines persistence operations for users.
type UserRepository interface {
	FindByIdentifier(ctx context.Context, identifier string) (*User, error)
	FindByUID(ctx context.Context, uid string) (*User, error)
	Create(ctx context.Context, user *User) error
}
