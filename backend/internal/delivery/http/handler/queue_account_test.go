package handler_test

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	deliveryhttp "rs-prima-backend/internal/delivery/http"
	"rs-prima-backend/internal/delivery/http/handler"
	"rs-prima-backend/internal/delivery/http/middleware"
	"rs-prima-backend/internal/domain"
	"rs-prima-backend/internal/pkg/security"
	"rs-prima-backend/internal/usecase"
)

func TestQueueStateRejectsChangedPatientSession(t *testing.T) {
	tokens := security.NewJWTService("queue-state-test-access-secret-at-least-32", "queue-state-test-refresh-secret-at-least-32", time.Minute, time.Hour)
	current := &domain.User{UID: "patient-current", Username: "patient-current", Role: domain.RoleUser, IsActive: true}
	repo := &stubUserRepo{users: map[string]*domain.User{current.UID: current}}
	auth := handler.NewAuthHandler(usecase.NewAuthUsecase(repo, nil, tokens), time.Minute, time.Hour, false, nil)
	router := deliveryhttp.NewRouter("http://localhost:3000", tokens, handler.NewHealthHandler(), auth, nil, handler.NewQueueHandler(nil), nil)
	pair, err := tokens.GeneratePair(current)
	if err != nil {
		t.Fatal(err)
	}
	request := httptest.NewRequest(http.MethodGet, "/api/v1/queue/state", nil)
	request.AddCookie(&http.Cookie{Name: middleware.AccessCookieName, Value: pair.AccessToken})
	request.Header.Set(middleware.ExpectedAccountHeader, "patient-original")
	response := httptest.NewRecorder()
	router.ServeHTTP(response, request)
	if response.Code != http.StatusForbidden {
		t.Fatalf("queue state with changed account returned %d, want 403", response.Code)
	}
}
