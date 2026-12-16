package http

import (
	"github.com/gin-gonic/gin"

	"rs-prima-backend/internal/delivery/http/handler"
)

func registerAdminRoutes(routes *gin.RouterGroup, admin *handler.AdminHandler) {
	users := routes.Group("/users")
	registerRead(users, "", admin.ListUsers)
	users.POST("", serveHTTP(admin.CreateUser))
	users.PUT("/:uid", serveHTTP(admin.UpdateUser))
	users.PATCH("/:uid/toggle", serveHTTP(admin.ToggleUser))

	patients := routes.Group("/patients")
	registerRead(patients, "", admin.ListPatients)
	patients.POST("", serveHTTP(admin.CreatePatient))
	patients.PUT("/:uid", serveHTTP(admin.UpdatePatient))

	polyclinics := routes.Group("/polyclinics")
	registerRead(polyclinics, "", admin.ListPolyclinics)
	polyclinics.POST("", serveHTTP(admin.CreatePolyclinic))
	polyclinics.PUT("/:id", serveHTTP(admin.UpdatePolyclinic))
	polyclinics.PATCH("/:id/toggle", serveHTTP(admin.TogglePolyclinic))

	doctors := routes.Group("/doctors")
	registerRead(doctors, "", admin.ListDoctors)
	doctors.POST("", serveHTTP(admin.CreateDoctor))
	doctors.PUT("/:uid", serveHTTP(admin.UpdateDoctor))
	doctors.PATCH("/:uid/toggle", serveHTTP(admin.ToggleDoctor))

	schedules := routes.Group("/schedules")
	registerRead(schedules, "", admin.ListSchedules)
	schedules.POST("", serveHTTP(admin.CreateSchedule))
	schedules.POST("/range", serveHTTP(admin.CreateScheduleRange))
	schedules.POST("/repeat-week", serveHTTP(admin.RepeatScheduleWeek))
	schedules.POST("/weekly-pattern", serveHTTP(admin.SaveWeeklyPattern))
	schedules.POST("/dates", serveHTTP(admin.SaveScheduleDates))
	schedules.PUT("/:uid/dates", serveHTTP(admin.SaveScheduleDates))
	schedules.PUT("/:uid", serveHTTP(admin.UpdateSchedule))
	schedules.PATCH("/:uid/toggle", serveHTTP(admin.ToggleSchedule))
	schedules.POST("/:uid/release-vip", serveHTTP(admin.ReleaseVIPQuota))
}
