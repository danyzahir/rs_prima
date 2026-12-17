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
	authHandler := handler.NewAuthHandler(uc, 15*time.Minute, 24*time.Hour, false, func(_ context.Context, token, _ string) error {
		if token != "verified-test-token" {
			return security.ErrCaptchaInvalid
		}
		return nil
	})
	router := deliveryhttp.NewRouter("http://localhost:3000", tokens, handler.NewHealthHandler(), authHandler, handler.NewAdminHandler(nil), handler.NewQueueHandler(nil), nil)

	limited := handler.NewAuthHandler(nil, 15*time.Minute, 24*time.Hour, false, func(_ context.Context, token, _ string) error {
		if token == "unavailable-test" {
			return security.ErrCaptchaUnavailable
		}
		return security.ErrCaptchaInvalid
	})
	sendRegistration := func(token string) *httptest.ResponseRecorder {
		t.Helper()
		body, err := json.Marshal(map[string]string{
			"username": "test.user", "password": "TestPassword123!", "fullName": "Test User",
			"captchaToken": token,
		})
		if err != nil {
			t.Fatal(err)
		}
		req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/register", bytes.NewReader(body))
		rec := httptest.NewRecorder()
		limited.Register(rec, req)
		return rec
	}
	if result := sendRegistration(""); result.Code != http.StatusBadRequest {
		t.Errorf("registration without a challenge should be rejected: %d", result.Code)
	}
	if result := sendRegistration("unavailable-test"); result.Code != http.StatusServiceUnavailable {
		t.Errorf("registration should fail closed when verification is unavailable: %d", result.Code)
	}
	for i := 0; i < 8; i++ {
		if result := sendRegistration("invalid-test"); result.Code != http.StatusBadRequest {
			t.Fatalf("invalid challenge should not create an account: %d", result.Code)
		}
	}
	if result := sendRegistration("invalid-test"); result.Code != http.StatusTooManyRequests || result.Header().Get("Retry-After") == "" {
		t.Errorf("attempt limit should be enforced with Retry-After: %d", result.Code)
	}

	// 1. Register
	regBody := `{"username":"admin.utama","email":"admin@rsprima.id","password":"Password123!","fullName":"Admin Utama RS","role":"ADMIN","gender":"L","captchaToken":"verified-test-token"}`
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
	if !envelope.Success || envelope.Data.RedirectPath != "/user" {
		t.Fatalf("unexpected /me response: %+v", envelope)
	}

	// 4. Unauthenticated /me should fail with 401
	unauthReq := httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
	unauthRec := httptest.NewRecorder()
	router.ServeHTTP(unauthRec, unauthReq)
	if unauthRec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 Unauthorized, got %d", unauthRec.Code)
	}

	for _, path := range []string{"/api/v1/admin/patients", "/api/v1/queue/state"} {
		req := httptest.NewRequest(http.MethodGet, path, nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		if rec.Code != http.StatusUnauthorized {
			t.Errorf("%s: expected authentication to be required, got %d", path, rec.Code)
		}
	}
	adminReq := httptest.NewRequest(http.MethodGet, "/api/v1/admin/patients", nil)
	adminReq.AddCookie(accessCookie)
	adminRec := httptest.NewRecorder()
	router.ServeHTTP(adminRec, adminReq)
	if adminRec.Code != http.StatusForbidden {
		t.Errorf("patient session should have no admin access, got %d", adminRec.Code)
	}
}
