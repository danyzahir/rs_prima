package http

import (
	"github.com/gin-gonic/gin"

	"rs-prima-backend/internal/delivery/http/handler"
	"rs-prima-backend/internal/domain"
)

func registerAuthRoutes(
	routes *gin.RouterGroup,
	requireAuth gin.HandlerFunc,
	auth *handler.AuthHandler,
	passwordReset *handler.PasswordResetHandler,
	admin *handler.AdminHandler,
) {
	routes.POST("/login", serveHTTP(auth.Login))
	routes.POST("/register", serveHTTP(auth.Register))
	routes.POST("/refresh", serveHTTP(auth.Refresh))
	routes.POST("/logout", serveHTTP(auth.Logout))
	if passwordReset != nil {
		routes.POST("/forgot-password", serveHTTP(passwordReset.Request))
		routes.POST("/reset-password", serveHTTP(passwordReset.Confirm))
	}

	session := routes.Group("", requireAuth)
	registerRead(session, "/me", auth.Me)
	if admin != nil {
		session.PUT("/profile", allowRoles(domain.RoleAdmin, domain.RolePetugasLoket,
			domain.RolePerawat, domain.RoleDokter, domain.RoleUser), serveHTTP(admin.UpdateOwnProfile))
	}
}
