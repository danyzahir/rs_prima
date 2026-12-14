package middleware

import (
	"context"
	"net/http"
	"strings"

	"rs-prima-backend/internal/domain"
	"rs-prima-backend/internal/pkg/response"
)

type contextKey string

const authUserKey contextKey = "auth_user"

const AccessCookieName = "rs_prima_access_token"
const RefreshCookieName = "rs_prima_refresh_token"
const ExpectedAccountHeader = "X-RS-Prima-Account"

// RequireAuth verifies the JWT access token from HttpOnly cookie or Authorization Bearer header.
func RequireAuth(tokens domain.TokenService, lookup func(context.Context, string) (*domain.AuthenticatedUser, error)) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			tokenStr := extractAccessToken(r)
			if tokenStr == "" {
				response.Error(w, http.StatusUnauthorized, "autentikasi diperlukan")
				return
			}

			claims, err := tokens.VerifyAccessToken(tokenStr)
			if err != nil {
				response.Error(w, http.StatusUnauthorized, "token akses tidak valid atau kedaluwarsa")
				return
			}

			user, err := lookup(r.Context(), claims.UserUID)
			if err != nil {
				switch err {
				case domain.ErrAccountInactive:
					response.Error(w, http.StatusForbidden, "akun pengguna tidak aktif")
				case domain.ErrUserNotFound:
					response.Error(w, http.StatusUnauthorized, "sesi pengguna tidak valid")
				default:
					response.Error(w, http.StatusInternalServerError, "gagal memeriksa sesi")
				}
				return
			}

			if user.AuthVersion != claims.AuthVersion {
				response.Error(w, http.StatusUnauthorized, "sesi pengguna tidak berlaku")
				return
			}

			w.Header().Set("Cache-Control", "no-store")
			ctx := context.WithValue(r.Context(), authUserKey, user)
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

// RequireRoles enforces role-based access control on top of RequireAuth.
func RequireRoles(roles ...domain.UserRole) func(http.Handler) http.Handler {
	allowed := make(map[domain.UserRole]struct{}, len(roles))
	for _, role := range roles {
		allowed[role] = struct{}{}
	}

	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			user, ok := UserFromContext(r.Context())
			if !ok {
				response.Error(w, http.StatusUnauthorized, "autentikasi diperlukan")
				return
			}

			if _, permitted := allowed[user.Role]; !permitted {
				response.Error(w, http.StatusForbidden, "anda tidak memiliki izin mengakses sumber daya ini")
				return
			}

			next.ServeHTTP(w, r)
		})
	}
}

// UserFromContext returns the active user loaded for the request.
func UserFromContext(ctx context.Context) (*domain.AuthenticatedUser, bool) {
	user, ok := ctx.Value(authUserKey).(*domain.AuthenticatedUser)
	return user, ok && user != nil
}

func extractAccessToken(r *http.Request) string {
	authHeader := strings.TrimSpace(r.Header.Get("Authorization"))
	if strings.HasPrefix(strings.ToLower(authHeader), "bearer ") {
		return strings.TrimSpace(authHeader[7:])
	}

	cookie, err := r.Cookie(AccessCookieName)
	if err == nil && strings.TrimSpace(cookie.Value) != "" {
		return strings.TrimSpace(cookie.Value)
	}

	return ""
}
