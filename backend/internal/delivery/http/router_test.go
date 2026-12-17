package http

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"rs-prima-backend/internal/delivery/http/handler"
	"rs-prima-backend/internal/domain"
	"rs-prima-backend/internal/pkg/security"
)

type routeAuthStub struct {
	domain.AuthUsecase
	role domain.UserRole
}

func (a routeAuthStub) GetCurrentUser(_ context.Context, uid string) (*domain.AuthenticatedUser, error) {
	return &domain.AuthenticatedUser{UID: uid, Role: a.role}, nil
}

func TestRouterPreservesAPIContract(t *testing.T) {
	const frontendOrigin = "http://localhost:3000"
	auth := handler.NewAuthHandler(routeAuthStub{}, 0, 0, false, nil)
	router := NewRouter(frontendOrigin, nil, handler.NewHealthHandler(), auth,
		&handler.AdminHandler{}, &handler.QueueHandler{}, &handler.PasswordResetHandler{})

	cases := []struct {
		method, path string
		status       int
	}{
		{http.MethodGet, "/api/v1/health", http.StatusOK},
		{http.MethodHead, "/api/v1/health", http.StatusOK},
		{http.MethodPost, "/api/v1/health", http.StatusMethodNotAllowed},
		{http.MethodOptions, "/api/v1/admin/patients", http.StatusNoContent},
		{http.MethodGet, "/api/v1/admin/patients", http.StatusUnauthorized},
		{http.MethodPost, "/api/v1/admin/patients", http.StatusUnauthorized},
		{http.MethodPut, "/api/v1/admin/patients/test-patient", http.StatusNotFound},
		{http.MethodGet, "/api/v1/queue/bookings/history", http.StatusUnauthorized},
		{http.MethodPost, "/api/v1/queue/bookings/test-ticket/checkin", http.StatusUnauthorized},
		{http.MethodPut, "/api/v1/admin/schedules/test-schedule/dates", http.StatusUnauthorized},
	}
	for _, tc := range cases {
		t.Run(tc.method+" "+tc.path, func(t *testing.T) {
			request := httptest.NewRequest(tc.method, tc.path, nil)
			request.Header.Set("Origin", frontendOrigin)
			recorder := httptest.NewRecorder()
			router.ServeHTTP(recorder, request)
			if recorder.Code != tc.status {
				t.Errorf("got status %d, want %d", recorder.Code, tc.status)
			}
			if recorder.Header().Get("Access-Control-Allow-Origin") != frontendOrigin {
				t.Error("missing CORS header for the frontend")
			}
		})
	}
}

func TestRouterEnforcesGroupRoles(t *testing.T) {
	tokens := security.NewJWTService("router-test-access", "router-test-refresh", time.Minute, time.Hour)
	cases := []struct {
		name, method, path string
		role               domain.UserRole
		status             int
	}{
		{"patient can read session", http.MethodGet, "/api/v1/auth/me", domain.RoleUser, http.StatusOK},
		{"patient cannot read master records", http.MethodGet, "/api/v1/admin/patients", domain.RoleUser, http.StatusForbidden},
		{"admin reaches patient registration", http.MethodPost, "/api/v1/admin/patients", domain.RoleAdmin, http.StatusBadRequest},
		{"admin has no patient edit route", http.MethodPut, "/api/v1/admin/patients/test-patient", domain.RoleAdmin, http.StatusNotFound},
		{"patient cannot check in at counter", http.MethodPost, "/api/v1/queue/bookings/test-ticket/checkin", domain.RoleUser, http.StatusForbidden},
		{"patient cannot read counter history", http.MethodGet, "/api/v1/queue/bookings/history", domain.RoleUser, http.StatusForbidden},
		{"counter staff cannot call queue", http.MethodPost, "/api/v1/queue/bookings/test-ticket/call", domain.RolePetugasLoket, http.StatusForbidden},
		{"staff cannot reschedule as patient", http.MethodPost, "/api/v1/queue/bookings/test-ticket/reschedule", domain.RoleAdmin, http.StatusForbidden},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			auth := handler.NewAuthHandler(routeAuthStub{role: tc.role}, 0, 0, false, nil)
			router := NewRouter("http://localhost:3000", tokens, handler.NewHealthHandler(), auth,
				&handler.AdminHandler{}, &handler.QueueHandler{}, nil)
			pair, err := tokens.GeneratePair(&domain.User{UID: "router-test-user", Role: tc.role})
			if err != nil {
				t.Fatal(err)
			}
			request := httptest.NewRequest(tc.method, tc.path, nil)
			request.Header.Set("Authorization", "Bearer "+pair.AccessToken)
			recorder := httptest.NewRecorder()
			router.ServeHTTP(recorder, request)
			if recorder.Code != tc.status {
				t.Errorf("got status %d, want %d", recorder.Code, tc.status)
			}
		})
	}
}
