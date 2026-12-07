package domain

import (
	"context"
	"errors"
	"strings"
	"time"
)

var (
	ErrInvalidCredentials     = errors.New("email/username atau kata sandi tidak sesuai")
	ErrAccountInactive        = errors.New("akun pengguna tidak aktif")
	ErrAccountExists          = errors.New("username atau email sudah terdaftar")
	ErrUserNotFound           = errors.New("pengguna tidak ditemukan")
	ErrInvalidToken           = errors.New("token tidak valid atau sudah kedaluwarsa")
	ErrInvalidRole            = errors.New("peran pengguna tidak valid")
	ErrInvalidPatientIdentity = errors.New("NIK atau tanggal lahir pasien tidak valid")
)

type PatientIdentity struct {
	NIK       string `json:"nik"`
	BirthDate string `json:"birthDate"`
	Gender    string `json:"gender"`
	Phone     string `json:"phone"`
	Address   string `json:"address"`
}

func ValidPatientBirthIdentity(nik, birthDate string) bool {
	_, err := time.Parse(time.DateOnly, birthDate)
	today := time.Now().In(time.FixedZone("WIB", 7*60*60)).Format(time.DateOnly)
	return len(nik) == 16 && strings.Trim(nik, "0123456789") == "" &&
		err == nil && len(birthDate) == 10 && birthDate >= "0001-01-01" && birthDate <= today
}

// AuthenticatedUser matches the frontend `AuthenticatedUser` TypeScript interface.
type AuthenticatedUser struct {
	UID             string           `json:"uid"`
	Username        string           `json:"username"`
	Email           *string          `json:"email"`
	FullName        string           `json:"fullName"`
	Role            UserRole         `json:"role"`
	IsActive        bool             `json:"isActive"`
	PolyclinicID    *int64           `json:"polyclinicId,omitempty"`
	PolyclinicName  string           `json:"polyclinicName,omitempty"`
	CounterNumber   string           `json:"counterNumber,omitempty"`
	PatientIdentity *PatientIdentity `json:"patientIdentity,omitempty"`
	AuthVersion     int64            `json:"-"`
}

// LoginRequest is the payload accepted by POST /api/v1/auth/login.
type LoginRequest struct {
	Identifier string `json:"identifier"`
	Password   string `json:"password"`
}

// RegisterRequest is the payload accepted by POST /api/v1/auth/register.
type RegisterRequest struct {
	Username  string   `json:"username"`
	Email     *string  `json:"email"`
	Password  string   `json:"password"`
	FullName  string   `json:"fullName"`
	NIK       string   `json:"nik"`
	BirthDate string   `json:"birthDate"`
	Role      UserRole `json:"role"`
}

// TokenPair holds signed JWT access and refresh tokens.
type TokenPair struct {
	AccessToken  string `json:"accessToken"`
	RefreshToken string `json:"refreshToken"`
}

// AuthResult is returned by Login and Register usecases.
type AuthResult struct {
	User         AuthenticatedUser `json:"user"`
	RedirectPath string            `json:"redirectPath"`
	Tokens       TokenPair         `json:"tokens"`
}

// TokenClaims represents verified JWT claims extracted by TokenService.
type TokenClaims struct {
	UserUID     string
	Username    string
	Role        UserRole
	TokenType   string
	AuthVersion int64
}

// UserRepository defines persistence operations for users.
type UserRepository interface {
	FindByIdentifier(ctx context.Context, identifier string) (*User, error)
	FindByUID(ctx context.Context, uid string) (*User, error)
	Create(ctx context.Context, user *User) error
}

// PasswordHasher abstracts password hashing and constant-time verification.
type PasswordHasher interface {
	Hash(password string) (string, error)
	Verify(password, hash string) bool
}

// TokenService abstracts JWT creation and validation.
type TokenService interface {
	GeneratePair(user *User) (TokenPair, error)
	VerifyAccessToken(tokenStr string) (*TokenClaims, error)
	VerifyRefreshToken(tokenStr string) (*TokenClaims, error)
}

// AuthUsecase defines authentication application workflows.
type AuthUsecase interface {
	Login(ctx context.Context, req LoginRequest) (*AuthResult, error)
	Register(ctx context.Context, req RegisterRequest) (*AuthResult, error)
	Refresh(ctx context.Context, refreshToken string) (*AuthResult, error)
	GetCurrentUser(ctx context.Context, uid string) (*AuthenticatedUser, error)
}
