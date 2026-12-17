package handler

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"rs-prima-backend/internal/delivery/http/middleware"
	"rs-prima-backend/internal/domain"
	"rs-prima-backend/internal/pkg/response"
	"rs-prima-backend/internal/pkg/security"
)

const maxAuthBodyBytes = 16 * 1024 // 16 KB

// AuthHandler handles HTTP authentication endpoints.
type AuthHandler struct {
	usecase       domain.AuthUsecase
	accessTTL     time.Duration
	refreshTTL    time.Duration
	cookieSecure  bool
	verifyCaptcha func(context.Context, string, string) error
	registerLimit authLimiter
}

// NewAuthHandler creates a new AuthHandler.
func NewAuthHandler(
	usecase domain.AuthUsecase,
	accessTTL time.Duration,
	refreshTTL time.Duration,
	cookieSecure bool,
	verifyCaptcha func(context.Context, string, string) error,
) *AuthHandler {
	return &AuthHandler{
		usecase:       usecase,
		accessTTL:     accessTTL,
		refreshTTL:    refreshTTL,
		cookieSecure:  cookieSecure,
		verifyCaptcha: verifyCaptcha,
	}
}

type authPayload struct {
	User         domain.AuthenticatedUser `json:"user"`
	RedirectPath string                   `json:"redirectPath"`
	AccessToken  string                   `json:"accessToken"`
}

// Login handles POST /api/v1/auth/login.
func (h *AuthHandler) Login(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxAuthBodyBytes)
	var req domain.LoginRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "format JSON tidak valid")
		return
	}

	if len(strings.TrimSpace(req.Identifier)) < 3 || len(req.Identifier) > 120 {
		response.Error(w, http.StatusBadRequest, "masukkan email atau username antara 3-120 karakter")
		return
	}
	if len(req.Password) < 8 || len(req.Password) > 128 {
		response.Error(w, http.StatusBadRequest, "kata sandi harus antara 8-128 karakter")
		return
	}

	result, err := h.usecase.Login(r.Context(), req)
	if err != nil {
		h.writeAuthError(w, err)
		return
	}

	h.setAuthCookies(w, result.Tokens)
	response.Success(w, http.StatusOK, "login berhasil", authPayload{
		User:         result.User,
		RedirectPath: result.RedirectPath,
		AccessToken:  result.Tokens.AccessToken,
	})
}

// Register handles POST /api/v1/auth/register.
func (h *AuthHandler) Register(w http.ResponseWriter, r *http.Request) {
	peerIP, key := authClient(r.RemoteAddr)
	if !allowAuthAttempt(w, &h.registerLimit, key) {
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, maxAuthBodyBytes)
	var payload struct {
		domain.RegisterRequest
		CaptchaToken string `json:"captchaToken"`
	}
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		response.Error(w, http.StatusBadRequest, "format JSON tidak valid")
		return
	}

	req := payload.RegisterRequest
	if len(strings.TrimSpace(req.Username)) < 3 || len(req.Username) > 50 {
		response.Error(w, http.StatusBadRequest, "username harus antara 3-50 karakter")
		return
	}
	if len(strings.TrimSpace(req.FullName)) < 2 || len(req.FullName) > 150 {
		response.Error(w, http.StatusBadRequest, "nama lengkap harus antara 2-150 karakter")
		return
	}
	if len(req.Password) < 8 || len(req.Password) > 128 {
		response.Error(w, http.StatusBadRequest, "kata sandi minimal 8 karakter dan maksimal 128 karakter")
		return
	}

	token := strings.TrimSpace(payload.CaptchaToken)
	if token == "" || len(token) > 2048 {
		response.Error(w, http.StatusBadRequest, "selesaikan verifikasi CAPTCHA sebelum mendaftar")
		return
	}
	if h.verifyCaptcha == nil {
		response.Error(w, http.StatusServiceUnavailable, "layanan verifikasi CAPTCHA sedang tidak tersedia")
		return
	}
	if err := h.verifyCaptcha(r.Context(), token, peerIP); err != nil {
		if errors.Is(err, security.ErrCaptchaInvalid) {
			response.Error(w, http.StatusBadRequest, "verifikasi CAPTCHA tidak valid atau sudah kedaluwarsa")
		} else {
			response.Error(w, http.StatusServiceUnavailable, "layanan verifikasi CAPTCHA sedang tidak tersedia")
		}
		return
	}

	result, err := h.usecase.Register(r.Context(), req)
	if err != nil {
		h.writeAuthError(w, err)
		return
	}

	h.setAuthCookies(w, result.Tokens)
	response.Success(w, http.StatusCreated, "registrasi berhasil", authPayload{
		User:         result.User,
		RedirectPath: result.RedirectPath,
		AccessToken:  result.Tokens.AccessToken,
	})
}

// Refresh handles POST /api/v1/auth/refresh.
func (h *AuthHandler) Refresh(w http.ResponseWriter, r *http.Request) {
	refreshToken := ""
	if cookie, err := r.Cookie(middleware.RefreshCookieName); err == nil {
		refreshToken = strings.TrimSpace(cookie.Value)
	}

	if refreshToken == "" {
		r.Body = http.MaxBytesReader(w, r.Body, maxAuthBodyBytes)
		var body struct {
			RefreshToken string `json:"refreshToken"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err == nil {
			refreshToken = strings.TrimSpace(body.RefreshToken)
		}
	}

	if refreshToken == "" {
		response.Error(w, http.StatusUnauthorized, "refresh token tidak ditemukan")
		return
	}

	result, err := h.usecase.Refresh(r.Context(), refreshToken)
	if err != nil {
		h.writeAuthError(w, err)
		return
	}

	h.setAuthCookies(w, result.Tokens)
	response.Success(w, http.StatusOK, "token berhasil diperbarui", authPayload{
		User:         result.User,
		RedirectPath: result.RedirectPath,
		AccessToken:  result.Tokens.AccessToken,
	})
}

// Logout handles POST /api/v1/auth/logout.
func (h *AuthHandler) Logout(w http.ResponseWriter, r *http.Request) {
	h.clearAuthCookies(w)
	response.Success(w, http.StatusOK, "logout berhasil", nil)
}

// Me handles GET /api/v1/auth/me.
func (h *AuthHandler) RequireAuth(tokens domain.TokenService) func(http.Handler) http.Handler {
	return middleware.RequireAuth(tokens, h.usecase.GetCurrentUser)
}

func (h *AuthHandler) Me(w http.ResponseWriter, r *http.Request) {
	user, ok := middleware.UserFromContext(r.Context())
	if !ok {
		response.Error(w, http.StatusUnauthorized, "autentikasi diperlukan")
		return
	}

	response.Success(w, http.StatusOK, "data pengguna terautentikasi", map[string]any{
		"user":         user,
		"redirectPath": user.Role.RedirectPath(),
	})
}

func (h *AuthHandler) setAuthCookies(w http.ResponseWriter, tokens domain.TokenPair) {
	http.SetCookie(w, &http.Cookie{
		Name:     middleware.AccessCookieName,
		Value:    tokens.AccessToken,
		Path:     "/",
		MaxAge:   int(h.accessTTL.Seconds()),
		HttpOnly: true,
		Secure:   h.cookieSecure,
		SameSite: http.SameSiteLaxMode,
	})

	http.SetCookie(w, &http.Cookie{
		Name:     middleware.RefreshCookieName,
		Value:    tokens.RefreshToken,
		Path:     "/api/v1/auth",
		MaxAge:   int(h.refreshTTL.Seconds()),
		HttpOnly: true,
		Secure:   h.cookieSecure,
		SameSite: http.SameSiteLaxMode,
	})
}

func (h *AuthHandler) clearAuthCookies(w http.ResponseWriter) {
	http.SetCookie(w, &http.Cookie{
		Name:     middleware.AccessCookieName,
		Value:    "",
		Path:     "/",
		MaxAge:   -1,
		HttpOnly: true,
		Secure:   h.cookieSecure,
		SameSite: http.SameSiteLaxMode,
	})

	http.SetCookie(w, &http.Cookie{
		Name:     middleware.RefreshCookieName,
		Value:    "",
		Path:     "/api/v1/auth",
		MaxAge:   -1,
		HttpOnly: true,
		Secure:   h.cookieSecure,
		SameSite: http.SameSiteLaxMode,
	})
}

func (h *AuthHandler) writeAuthError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, domain.ErrInvalidCredentials), errors.Is(err, domain.ErrInvalidToken):
		response.Error(w, http.StatusUnauthorized, err.Error())
	case errors.Is(err, domain.ErrAccountInactive):
		response.Error(w, http.StatusForbidden, err.Error())
	case errors.Is(err, domain.ErrAccountExists):
		response.Error(w, http.StatusConflict, err.Error())
	case errors.Is(err, domain.ErrInvalidRole), errors.Is(err, domain.ErrInvalidPatientIdentity), errors.Is(err, domain.ErrInvalidPatientGender):
		response.Error(w, http.StatusBadRequest, err.Error())
	case errors.Is(err, domain.ErrUserNotFound):
		response.Error(w, http.StatusNotFound, err.Error())
	default:
		response.Error(w, http.StatusInternalServerError, "terjadi kesalahan pada server")
	}
}
