package middleware

import (
	"context"
	"net/http"
	"strings"

	"rs-prima-backend/internal/domain"
	"rs-prima-backend/internal/pkg/response"
)

type contextKey string

const authClaimsKey contextKey = "auth_claims"

const AccessCookieName = "rs_prima_access_token"
const RefreshCookieName = "rs_prima_refresh_token"

// RequireAuth verifies the JWT access token from HttpOnly cookie or Authorization Bearer header.
func RequireAuth(tokens domain.TokenService) func(http.Handler) http.Handler {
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

			ctx := context.WithValue(r.Context(), authClaimsKey, claims)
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
			claims, ok := ClaimsFromContext(r.Context())
			if !ok {
				response.Error(w, http.StatusUnauthorized, "autentikasi diperlukan")
				return
			}

			if _, permitted := allowed[claims.Role]; !permitted {
				response.Error(w, http.StatusForbidden, "anda tidak memiliki izin mengakses sumber daya ini")
				return
			}

			next.ServeHTTP(w, r)
		})
	}
}

// ClaimsFromContext retrieves verified JWT claims injected by RequireAuth.
func ClaimsFromContext(ctx context.Context) (*domain.TokenClaims, bool) {
	claims, ok := ctx.Value(authClaimsKey).(*domain.TokenClaims)
	return claims, ok && claims != nil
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
