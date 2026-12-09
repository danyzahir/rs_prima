package http

import (
	"net/http"
	"time"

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
	passwordResetHandler *handler.PasswordResetHandler,
) http.Handler {
	mux := http.NewServeMux()
	requireAuth := authHandler.RequireAuth(tokens)
	limitQueueReads := middleware.LimitQueueReads(8, 5*time.Second)
	registerProtected := func(wrap func(http.Handler) http.Handler, roles ...domain.UserRole) func(string, http.HandlerFunc) {
		requireRole := middleware.RequireRoles(roles...)
		return func(pattern string, fn http.HandlerFunc) {
			route := requireAuth(requireRole(fn))
			if wrap != nil {
				route = wrap(route)
			}
			mux.Handle(pattern, route)
		}
	}
	protected := func(roles ...domain.UserRole) func(string, http.HandlerFunc) {
		return registerProtected(nil, roles...)
	}
	admin := protected(domain.RoleAdmin)
	loket := protected(domain.RoleAdmin, domain.RolePetugasLoket)
	allUsers := protected(domain.RoleAdmin, domain.RolePetugasLoket, domain.RolePerawat, domain.RoleDokter, domain.RoleUser)
	queueReads := registerProtected(limitQueueReads, domain.RoleAdmin, domain.RolePetugasLoket, domain.RolePerawat, domain.RoleDokter, domain.RoleUser)
	booking := protected(domain.RoleAdmin, domain.RolePetugasLoket, domain.RoleUser)
	call := protected(domain.RoleAdmin, domain.RolePerawat)

	mux.HandleFunc("GET /api/v1/health", healthHandler.Check)

	// Authentication routes (JWT via HttpOnly cookie + Bearer support)
	mux.HandleFunc("POST /api/v1/auth/login", authHandler.Login)
	mux.HandleFunc("POST /api/v1/auth/register", authHandler.Register)
	if passwordResetHandler != nil {
		mux.HandleFunc("POST /api/v1/auth/forgot-password", passwordResetHandler.Request)
		mux.HandleFunc("POST /api/v1/auth/reset-password", passwordResetHandler.Confirm)
	}
	mux.HandleFunc("POST /api/v1/auth/refresh", authHandler.Refresh)
	mux.HandleFunc("POST /api/v1/auth/logout", authHandler.Logout)
	mux.Handle("GET /api/v1/auth/me", requireAuth(http.HandlerFunc(authHandler.Me)))

	if adminHandler != nil {
		queueReads("GET /api/v1/queue/schedules", adminHandler.ListBookableSchedules)
		allUsers("PUT /api/v1/auth/profile", adminHandler.UpdateOwnProfile)
		admin("GET /api/v1/admin/users", adminHandler.ListUsers)
		admin("POST /api/v1/admin/users", adminHandler.CreateUser)
		admin("PUT /api/v1/admin/users/{uid}", adminHandler.UpdateUser)
		admin("PATCH /api/v1/admin/users/{uid}/toggle", adminHandler.ToggleUser)

		admin("GET /api/v1/admin/patients", adminHandler.ListPatients)
		admin("POST /api/v1/admin/patients", adminHandler.CreatePatient)
		admin("PUT /api/v1/admin/patients/{uid}", adminHandler.UpdatePatient)

		admin("GET /api/v1/admin/polyclinics", adminHandler.ListPolyclinics)
		admin("POST /api/v1/admin/polyclinics", adminHandler.CreatePolyclinic)
		admin("PUT /api/v1/admin/polyclinics/{id}", adminHandler.UpdatePolyclinic)
		admin("PATCH /api/v1/admin/polyclinics/{id}/toggle", adminHandler.TogglePolyclinic)

		admin("GET /api/v1/admin/doctors", adminHandler.ListDoctors)
		admin("POST /api/v1/admin/doctors", adminHandler.CreateDoctor)
		admin("PUT /api/v1/admin/doctors/{uid}", adminHandler.UpdateDoctor)
		admin("PATCH /api/v1/admin/doctors/{uid}/toggle", adminHandler.ToggleDoctor)

		admin("GET /api/v1/admin/schedules", adminHandler.ListSchedules)
		admin("POST /api/v1/admin/schedules", adminHandler.CreateSchedule)
		admin("POST /api/v1/admin/schedules/range", adminHandler.CreateScheduleRange)
		admin("POST /api/v1/admin/schedules/repeat-week", adminHandler.RepeatScheduleWeek)
		admin("POST /api/v1/admin/schedules/weekly-pattern", adminHandler.SaveWeeklyPattern)
		admin("POST /api/v1/admin/schedules/dates", adminHandler.SaveScheduleDates)
		admin("PUT /api/v1/admin/schedules/{uid}/dates", adminHandler.SaveScheduleDates)
		admin("PUT /api/v1/admin/schedules/{uid}", adminHandler.UpdateSchedule)
		admin("PATCH /api/v1/admin/schedules/{uid}/toggle", adminHandler.ToggleSchedule)
		admin("POST /api/v1/admin/schedules/{uid}/release-vip", adminHandler.ReleaseVIPQuota)
	}

	if queueHandler != nil {
		queueReads("GET /api/v1/queue/state", queueHandler.GetState)
		loketReads := registerProtected(limitQueueReads, domain.RoleAdmin, domain.RolePetugasLoket)
		loketReads("GET /api/v1/queue/bookings/lookup", queueHandler.LookupBooking)
		loketReads("GET /api/v1/queue/bookings/history", queueHandler.SearchBookingHistory)
		booking("POST /api/v1/queue/bookings", queueHandler.CreateBooking)
		loket("GET /api/v1/queue/bookings/{uid}/checkin/master-patient", queueHandler.CheckInMasterPatient)
		loket("POST /api/v1/queue/bookings/{uid}/checkin", queueHandler.CheckIn)
		loket("POST /api/v1/queue/bookings/{uid}/transfer-counter", queueHandler.TransferCounter)
		booking("POST /api/v1/queue/bookings/{uid}/cancel", queueHandler.Cancel)
		patient := protected(domain.RoleUser)
		patient("GET /api/v1/queue/bookings/{uid}/reschedule", queueHandler.PatientReschedule)
		patient("POST /api/v1/queue/bookings/{uid}/reschedule", queueHandler.PatientReschedule)
		registerProtected(limitQueueReads, domain.RoleAdmin, domain.RolePerawat)("GET /api/v1/queue/calls", queueHandler.ListCallLogs)
		registerProtected(limitQueueReads, domain.RoleAdmin, domain.RoleDokter, domain.RolePerawat)("GET /api/v1/queue/tv", queueHandler.ListTVRooms)
		call("POST /api/v1/queue/polyclinics/{id}/call-next", queueHandler.CallNext)
		call("POST /api/v1/queue/bookings/{uid}/call", queueHandler.Call)
		call("POST /api/v1/queue/bookings/{uid}/done", queueHandler.Done)
	}

	return middleware.CORS(frontendOrigin, mux)
}
