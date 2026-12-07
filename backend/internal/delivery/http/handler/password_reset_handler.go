package handler

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/mail"
	"strings"

	"rs-prima-backend/internal/pkg/response"
	"rs-prima-backend/internal/usecase"
)

type passwordResetService interface {
	Enqueue(string) bool
	Reset(context.Context, string, string) error
}

type PasswordResetHandler struct {
	service      passwordResetService
	requestLimit authLimiter
	resetLimit   authLimiter
}

func NewPasswordResetHandler(service passwordResetService) *PasswordResetHandler {
	return &PasswordResetHandler{service: service}
}

func (h *PasswordResetHandler) Request(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	_, key := authClient(r.RemoteAddr)
	if !allowAuthAttempt(w, &h.requestLimit, key) {
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxAuthBodyBytes)
	var req struct {
		Email string `json:"email"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "format JSON tidak valid")
		return
	}
	email := strings.ToLower(strings.TrimSpace(req.Email))
	address, err := mail.ParseAddress(email)
	if err != nil || len(email) > 150 || address.Address != email {
		response.Error(w, http.StatusBadRequest, "masukkan alamat email yang valid")
		return
	}
	if !h.service.Enqueue(email) {
		response.Error(w, http.StatusServiceUnavailable, "pengiriman email pemulihan sedang tidak tersedia")
		return
	}
	response.Success(w, http.StatusAccepted, "Jika alamat ini terdaftar, tautan reset akan dikirim ke email Anda.", nil)
}

func (h *PasswordResetHandler) Confirm(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	_, key := authClient(r.RemoteAddr)
	if !allowAuthAttempt(w, &h.resetLimit, key) {
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxAuthBodyBytes)
	var req struct {
		Token    string `json:"token"`
		Password string `json:"password"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "format JSON tidak valid")
		return
	}

	err := h.service.Reset(r.Context(), req.Token, req.Password)
	switch {
	case errors.Is(err, usecase.ErrInvalidResetLink), errors.Is(err, usecase.ErrInvalidNewPassword):
		response.Error(w, http.StatusBadRequest, err.Error())
	case err != nil:
		response.Error(w, http.StatusInternalServerError, "gagal menyimpan kata sandi baru")
	default:
		response.Success(w, http.StatusOK, "kata sandi berhasil diperbarui", nil)
	}
}
