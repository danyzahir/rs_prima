package http

import (
	"net/http"
	"time"

	"github.com/gin-gonic/gin"

	"rs-prima-backend/internal/delivery/http/handler"
	"rs-prima-backend/internal/delivery/http/middleware"
	"rs-prima-backend/internal/domain"
)

// NewRouter wires all HTTP routes and middlewares using Gin.
func NewRouter(
	frontendOrigin string,
	tokens domain.TokenService,
	healthHandler *handler.HealthHandler,
	authHandler *handler.AuthHandler,
	adminHandler *handler.AdminHandler,
	queueHandler *handler.QueueHandler,
	passwordResetHandler *handler.PasswordResetHandler,
) http.Handler {
	router := gin.New()
	router.HandleMethodNotAllowed = true
	router.RedirectTrailingSlash = false
	router.UseEscapedPath = true
	router.UnescapePathValues = false
	api := router.Group("/api/v1")

	requireAuth := useHTTPMiddleware(authHandler.RequireAuth(tokens))
	limitQueueReads := useHTTPMiddleware(middleware.LimitQueueReads(8, 5*time.Second))

	registerRead(api, "/health", healthHandler.Check)
	registerAuthRoutes(api.Group("/auth"), requireAuth, authHandler, passwordResetHandler, adminHandler)
	if adminHandler != nil {
		public := api.Group("/public")
		registerRead(public, "/practice-hours", adminHandler.PublicPracticeHours)
		registerRead(public, "/practice-overview", adminHandler.PublicPracticeOverview)
		registerAdminRoutes(api.Group("/admin", requireAuth, allowRoles(domain.RoleAdmin)), adminHandler)
	}
	registerQueueRoutes(api.Group("/queue"), requireAuth, limitQueueReads, queueHandler, adminHandler)

	return middleware.CORS(frontendOrigin, router)
}
