package usecase_test

import (
	"context"
	"strings"
	"testing"
	"time"

	"rs-prima-backend/internal/domain"
	"rs-prima-backend/internal/pkg/security"
	"rs-prima-backend/internal/usecase"
)

type memoryUserRepo struct {
	users map[string]*domain.User
}

func newMemoryUserRepo() *memoryUserRepo {
	return &memoryUserRepo{users: make(map[string]*domain.User)}
}

func (m *memoryUserRepo) FindByIdentifier(_ context.Context, identifier string) (*domain.User, error) {
	clean := strings.ToLower(strings.TrimSpace(identifier))
	for _, u := range m.users {
		if u.IsDeleted {
			continue
		}
		if strings.ToLower(u.Username) == clean || (u.Email != nil && strings.ToLower(*u.Email) == clean) {
			return u, nil
		}
	}
	return nil, nil
}

func (m *memoryUserRepo) FindByUID(_ context.Context, uid string) (*domain.User, error) {
	u, ok := m.users[uid]
	if !ok || u.IsDeleted {
		return nil, nil
	}
	return u, nil
}

func (m *memoryUserRepo) Create(_ context.Context, user *domain.User) error {
	user.ID = int64(len(m.users) + 1)
	m.users[user.UID] = user
	return nil
}

func TestAuthUsecase_RegisterLoginRefreshAndMe(t *testing.T) {
	repo := newMemoryUserRepo()
	hasher := security.NewBcryptHasher()
	tokens := security.NewJWTService(
		"test-access-secret-must-be-at-least-32-chars",
		"test-refresh-secret-must-be-at-least-32-chars",
		15*time.Minute,
		24*time.Hour,
	)
	uc := usecase.NewAuthUsecase(repo, hasher, tokens)
	ctx := context.Background()

	email := "admin.loket@rsprima.id"
	regRes, err := uc.Register(ctx, domain.RegisterRequest{
		Username: "admin.loket",
		Email:    &email,
		Password: "Password123!",
		FullName: "Siti Nurhaliza",
		Gender:   "P",
		Role:     domain.RolePetugasLoket,
	})
	if err != nil {
		t.Fatalf("Register failed: %v", err)
	}
	if regRes.RedirectPath != "/user" {
		t.Fatalf("expected redirectPath /user, got %s", regRes.RedirectPath)
	}
	if regRes.Tokens.AccessToken == "" || regRes.Tokens.RefreshToken == "" {
		t.Fatal("expected non-empty access and refresh tokens")
	}
	currentUser, err := uc.GetCurrentUser(ctx, regRes.User.UID)
	if err != nil || currentUser.PatientIdentity == nil || currentUser.PatientIdentity.Gender != "P" {
		t.Fatalf("registered gender missing from patient profile: %v", err)
	}

	// Login by email
	loginRes, err := uc.Login(ctx, domain.LoginRequest{
		Identifier: "admin.loket@rsprima.id",
		Password:   "Password123!",
	})
	if err != nil {
		t.Fatalf("Login by email failed: %v", err)
	}
	if loginRes.User.Username != "admin.loket" {
		t.Fatalf("expected username admin.loket, got %s", loginRes.User.Username)
	}

	// Login with wrong password
	if _, err := uc.Login(ctx, domain.LoginRequest{
		Identifier: "admin.loket",
		Password:   "WrongPass123",
	}); err != domain.ErrInvalidCredentials {
		t.Fatalf("expected ErrInvalidCredentials, got %v", err)
	}

	// Refresh token
	refreshed, err := uc.Refresh(ctx, loginRes.Tokens.RefreshToken)
	if err != nil {
		t.Fatalf("Refresh failed: %v", err)
	}
	if refreshed.Tokens.AccessToken == "" {
		t.Fatal("expected refreshed access token")
	}

	// Verify GetCurrentUser
	current, err := uc.GetCurrentUser(ctx, regRes.User.UID)
	if err != nil {
		t.Fatalf("GetCurrentUser failed: %v", err)
	}
	if current.Role != domain.RoleUser {
		t.Fatalf("expected role USER, got %s", current.Role)
	}
}

func TestAuthUsecase_InactiveUserRejected(t *testing.T) {
	repo := newMemoryUserRepo()
	hasher := security.NewBcryptHasher()
	tokens := security.NewJWTService(
		"test-access-secret-must-be-at-least-32-chars",
		"test-refresh-secret-must-be-at-least-32-chars",
		15*time.Minute,
		24*time.Hour,
	)
	uc := usecase.NewAuthUsecase(repo, hasher, tokens)
	ctx := context.Background()

	hash, err := hasher.Hash("Password123!")
	if err != nil {
		t.Fatal(err)
	}
	repo.users["uid-inactive"] = &domain.User{
		UID:       "uid-inactive",
		Username:  "nonaktif",
		Password:  hash,
		FullName:  "User Nonaktif",
		Role:      domain.RolePerawat,
		IsActive:  false,
		IsDeleted: false,
	}

	if _, err := uc.Login(ctx, domain.LoginRequest{
		Identifier: "nonaktif",
		Password:   "Password123!",
	}); err != domain.ErrAccountInactive {
		t.Fatalf("expected ErrAccountInactive, got %v", err)
	}
}
