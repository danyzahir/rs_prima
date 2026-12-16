package http

import (
	"net/http"
	"net/url"

	"github.com/gin-gonic/gin"

	"rs-prima-backend/internal/delivery/http/middleware"
	"rs-prima-backend/internal/domain"
)

func serveHTTP(handler http.HandlerFunc) gin.HandlerFunc {
	return func(c *gin.Context) {
		for _, param := range c.Params {
			value, err := url.PathUnescape(param.Value)
			if err != nil {
				value = param.Value
			}
			c.Request.SetPathValue(param.Key, value)
		}
		handler(c.Writer, c.Request)
	}
}

func registerRead(group *gin.RouterGroup, path string, handler http.HandlerFunc) {
	serve := serveHTTP(handler)
	group.GET(path, serve)
	group.HEAD(path, serve)
}

// useHTTPMiddleware passes the request context from net/http into Gin's handler chain.
func useHTTPMiddleware(wrap func(http.Handler) http.Handler) gin.HandlerFunc {
	return func(c *gin.Context) {
		continued := false
		next := http.HandlerFunc(func(_ http.ResponseWriter, req *http.Request) {
			continued = true
			c.Request = req
			c.Next()
		})
		wrap(next).ServeHTTP(c.Writer, c.Request)
		if !continued {
			c.Abort()
		}
	}
}

func allowRoles(roles ...domain.UserRole) gin.HandlerFunc {
	return useHTTPMiddleware(middleware.RequireRoles(roles...))
}
