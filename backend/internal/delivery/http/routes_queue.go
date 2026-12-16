package http

import (
	"github.com/gin-gonic/gin"

	"rs-prima-backend/internal/delivery/http/handler"
	"rs-prima-backend/internal/domain"
)

func registerQueueRoutes(
	routes *gin.RouterGroup,
	requireAuth, limitReads gin.HandlerFunc,
	queue *handler.QueueHandler,
	admin *handler.AdminHandler,
) {
	reads := routes.Group("", limitReads, requireAuth)
	allUsers := reads.Group("", allowRoles(domain.RoleAdmin, domain.RolePetugasLoket,
		domain.RolePerawat, domain.RoleDokter, domain.RoleUser))
	if admin != nil {
		registerRead(allUsers, "/schedules", admin.ListBookableSchedules)
	}
	if queue == nil {
		return
	}

	registerRead(allUsers, "/state", queue.GetState)
	loketReads := reads.Group("/bookings", allowRoles(domain.RoleAdmin, domain.RolePetugasLoket))
	registerRead(loketReads, "/lookup", queue.LookupBooking)
	registerRead(loketReads, "/history", queue.SearchBookingHistory)
	nurseReads := reads.Group("", allowRoles(domain.RoleAdmin, domain.RolePerawat))
	registerRead(nurseReads, "/calls", queue.ListCallLogs)
	tvReads := reads.Group("", allowRoles(domain.RoleAdmin, domain.RoleDokter, domain.RolePerawat))
	registerRead(tvReads, "/tv", queue.ListTVRooms)

	authenticated := routes.Group("", requireAuth)
	bookings := authenticated.Group("/bookings")

	selfService := bookings.Group("/:uid/reschedule", allowRoles(domain.RoleUser))
	registerRead(selfService, "", queue.PatientReschedule)
	selfService.POST("", serveHTTP(queue.PatientReschedule))

	booking := bookings.Group("", allowRoles(domain.RoleAdmin, domain.RolePetugasLoket, domain.RoleUser))
	booking.POST("", serveHTTP(queue.CreateBooking))
	booking.POST("/:uid/cancel", serveHTTP(queue.Cancel))

	loket := bookings.Group("/:uid", allowRoles(domain.RoleAdmin, domain.RolePetugasLoket))
	registerRead(loket, "/checkin/master-patient", queue.CheckInMasterPatient)
	loket.POST("/checkin", serveHTTP(queue.CheckIn))
	loket.POST("/transfer-counter", serveHTTP(queue.TransferCounter))

	nurse := authenticated.Group("", allowRoles(domain.RoleAdmin, domain.RolePerawat))
	nurse.POST("/polyclinics/:id/call-next", serveHTTP(queue.CallNext))
	nurse.POST("/bookings/:uid/call", serveHTTP(queue.Call))
	nurse.POST("/bookings/:uid/done", serveHTTP(queue.Done))
}
