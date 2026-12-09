package middleware

import (
	"context"
	"net/http"
	"time"

	"rs-prima-backend/internal/pkg/response"
)

// LimitQueueReads sheds excess polling work before it can queue for database connections.
func LimitQueueReads(maxConcurrent int, timeout time.Duration) func(http.Handler) http.Handler {
	slots := make(chan struct{}, maxConcurrent)
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			select {
			case slots <- struct{}{}:
				defer func() { <-slots }()
			default:
				w.Header().Set("Retry-After", "5")
				response.Error(w, http.StatusServiceUnavailable, "Antrean sedang sibuk. Coba lagi sebentar.")
				return
			}
			ctx, cancel := context.WithTimeout(r.Context(), timeout)
			defer cancel()
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}
