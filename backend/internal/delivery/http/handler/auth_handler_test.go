package handler_test

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	deliveryhttp "rs-prima-backend/internal/delivery/http"
	"rs-prima-backend/internal/delivery/http/handler"
	"rs-prima-backend/internal/delivery/http/middleware"
	"rs-prima-backend/internal/domain"
	"rs-prima-backend/internal/pkg/security"
	"rs-prima-backend/internal/usecase"
)

type stubUserRepo struct {
	users map[string]*domain.User
}

func (s *stubUserRepo) FindByIdentifier(_ context.Context, identifier string) (*domain.User, error) {
	clean := strings.ToLower(strings.TrimSpace(identifier))
	for _, u := range s.users {
		if !u.IsDeleted && (strings.ToLower(u.Username) == clean || (u.Email != nil && strings.ToLower(*u.Email) == clean)) {
			return u, nil
		}
	}
	return nil, nil
}

func (s *stubUserRepo) FindByUID(_ context.Context, uid string) (*domain.User, error) {
	u, ok := s.users[uid]
	if !ok || u.IsDeleted {
		return nil, nil
	}
	return u, nil
}

func (s *stubUserRepo) Create(_ context.Context, user *domain.User) error {
	user.ID = int64(len(s.users) + 1)
	s.users[user.UID] = user
	return nil
}

func TestAuthHTTPFlow(t *testing.T) {
	repo := &stubUserRepo{users: make(map[string]*domain.User)}
	hasher := security.NewBcryptHasher()
	tokens := security.NewJWTService(
		"http-test-access-secret-at-least-32-chars!",
		"http-test-refresh-secret-at-least-32-chars",
		15*time.Minute,
		24*time.Hour,
	)
	uc := usecase.NewAuthUsecase(repo, hasher, tokens)
	authHandler := handler.NewAuthHandler(uc, 15*time.Minute, 24*time.Hour, false)
	router := deliveryhttp.NewRouter("http://localhost:3000", tokens, handler.NewHealthHandler(), authHandler, nil, nil)

	// 1. Register
	regBody := `{"username":"admin.utama","email":"admin@rsprima.id","password":"Password123!","fullName":"Admin Utama RS","role":"ADMIN"}`
	req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/register", bytes.NewBufferString(regBody))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusCreated {
		t.Fatalf("expected 201 Created, got %d: %s", rec.Code, rec.Body.String())
	}

	// 2. Login and verify HttpOnly cookies
	loginBody := `{"identifier":"admin@rsprima.id","password":"Password123!"}`
	loginReq := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", bytes.NewBufferString(loginBody))
	loginReq.Header.Set("Content-Type", "application/json")
	loginRec := httptest.NewRecorder()
	router.ServeHTTP(loginRec, loginReq)

	if loginRec.Code != http.StatusOK {
		t.Fatalf("expected 200 OK, got %d: %s", loginRec.Code, loginRec.Body.String())
	}

	cookies := loginRec.Result().Cookies()
	var accessCookie *http.Cookie
	for _, c := range cookies {
		if c.Name == middleware.AccessCookieName {
			accessCookie = c
		}
	}
	if accessCookie == nil || !accessCookie.HttpOnly {
		t.Fatal("expected HttpOnly access cookie on login")
	}

	// 3. Call protected /api/v1/auth/me using cookie
	meReq := httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
	meReq.AddCookie(accessCookie)
	meRec := httptest.NewRecorder()
	router.ServeHTTP(meRec, meReq)

	if meRec.Code != http.StatusOK {
		t.Fatalf("expected 200 OK on /me, got %d: %s", meRec.Code, meRec.Body.String())
	}

	var envelope struct {
		Success bool `json:"success"`
		Data    struct {
			RedirectPath string `json:"redirectPath"`
		} `json:"data"`
	}
	if err := json.Unmarshal(meRec.Body.Bytes(), &envelope); err != nil {
		t.Fatal(err)
	}
	if !envelope.Success || envelope.Data.RedirectPath != "/admin/dashboard" {
		t.Fatalf("unexpected /me response: %+v", envelope)
	}

	// 4. Unauthenticated /me should fail with 401
	unauthReq := httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
	unauthRec := httptest.NewRecorder()
	router.ServeHTTP(unauthRec, unauthReq)
	if unauthRec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 Unauthorized, got %d", unauthRec.Code)
	}
}
