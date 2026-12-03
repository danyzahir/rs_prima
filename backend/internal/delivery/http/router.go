package http

import (
	"net/http"

	"rs-prima-backend/internal/delivery/http/handler"
	"rs-prima-backend/internal/delivery/http/middleware"
	"rs-prima-backend/internal/domain"
)

// NewRouter wires all HTTP routes and middlewares using Go 1.22+ ServeMux.
func NewRouter(
	frontendOrigin string,
	tokens domain.TokenService,
	healthHandler *handler.HealthHandler,
	authHandler *handler.AuthHandler,
	adminHandler *handler.AdminHandler,
	queueHandler *handler.QueueHandler,
) http.Handler {
	mux := http.NewServeMux()
	requireAuth := middleware.RequireAuth(tokens)

	mux.HandleFunc("GET /api/v1/health", healthHandler.Check)

	// Authentication routes (JWT via HttpOnly cookie + Bearer support)
	mux.HandleFunc("POST /api/v1/auth/login", authHandler.Login)
	mux.HandleFunc("POST /api/v1/auth/register", authHandler.Register)
	mux.HandleFunc("POST /api/v1/auth/refresh", authHandler.Refresh)
	mux.HandleFunc("POST /api/v1/auth/logout", authHandler.Logout)
	mux.Handle("GET /api/v1/auth/me", requireAuth(http.HandlerFunc(authHandler.Me)))

	if adminHandler != nil {
		mux.HandleFunc("GET /api/v1/admin/users", adminHandler.ListUsers)
		mux.HandleFunc("POST /api/v1/admin/users", adminHandler.CreateUser)
		mux.HandleFunc("PUT /api/v1/admin/users/{uid}", adminHandler.UpdateUser)
		mux.HandleFunc("PATCH /api/v1/admin/users/{uid}/toggle", adminHandler.ToggleUser)

		mux.HandleFunc("GET /api/v1/admin/patients", adminHandler.ListPatients)
		mux.HandleFunc("POST /api/v1/admin/patients", adminHandler.CreatePatient)
		mux.HandleFunc("PUT /api/v1/admin/patients/{uid}", adminHandler.UpdatePatient)

		mux.HandleFunc("GET /api/v1/admin/polyclinics", adminHandler.ListPolyclinics)
		mux.HandleFunc("POST /api/v1/admin/polyclinics", adminHandler.CreatePolyclinic)
		mux.HandleFunc("PUT /api/v1/admin/polyclinics/{id}", adminHandler.UpdatePolyclinic)
		mux.HandleFunc("PATCH /api/v1/admin/polyclinics/{id}/toggle", adminHandler.TogglePolyclinic)

		mux.HandleFunc("GET /api/v1/admin/doctors", adminHandler.ListDoctors)
		mux.HandleFunc("POST /api/v1/admin/doctors", adminHandler.CreateDoctor)
		mux.HandleFunc("PUT /api/v1/admin/doctors/{uid}", adminHandler.UpdateDoctor)
		mux.HandleFunc("PATCH /api/v1/admin/doctors/{uid}/toggle", adminHandler.ToggleDoctor)

		mux.HandleFunc("GET /api/v1/admin/schedules", adminHandler.ListSchedules)
		mux.HandleFunc("POST /api/v1/admin/schedules", adminHandler.CreateSchedule)
		mux.HandleFunc("PUT /api/v1/admin/schedules/{uid}", adminHandler.UpdateSchedule)
		mux.HandleFunc("PATCH /api/v1/admin/schedules/{uid}/toggle", adminHandler.ToggleSchedule)
		mux.HandleFunc("POST /api/v1/admin/schedules/{uid}/release-vip", adminHandler.ReleaseVIPQuota)
	}

	if queueHandler != nil {
		mux.HandleFunc("GET /api/v1/queue/state", queueHandler.GetState)
		mux.HandleFunc("POST /api/v1/queue/bookings", queueHandler.CreateBooking)
		mux.HandleFunc("POST /api/v1/queue/bookings/{uid}/checkin", queueHandler.CheckIn)
		mux.HandleFunc("POST /api/v1/queue/bookings/{uid}/cancel", queueHandler.Cancel)
		mux.HandleFunc("POST /api/v1/queue/bookings/{uid}/call", queueHandler.Call)
		mux.HandleFunc("POST /api/v1/queue/bookings/{uid}/done", queueHandler.Done)
	}

	return middleware.CORS(frontendOrigin, mux)
}
