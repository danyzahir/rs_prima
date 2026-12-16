package handler

import (
	"encoding/json"
	"errors"
	"net/http"

	"rs-prima-backend/internal/pkg/response"
	"rs-prima-backend/internal/repository/postgres"
)

func (h *AdminHandler) ListUsers(w http.ResponseWriter, r *http.Request) {
	items, err := h.repo.ListUsers(r.Context())
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "gagal mengambil data pengguna")
		return
	}
	response.Success(w, http.StatusOK, "daftar pengguna", items)
}

func (h *AdminHandler) CreateUser(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxAdminBodyBytes)
	var req postgres.AdminUserDTO
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "format JSON tidak valid")
		return
	}
	item, err := h.repo.CreateUser(r.Context(), req)
	if err != nil {
		writeUserSaveError(w, err)
		return
	}
	response.Success(w, http.StatusCreated, "pengguna berhasil ditambahkan", item)
}

func (h *AdminHandler) UpdateUser(w http.ResponseWriter, r *http.Request) {
	uid := r.PathValue("uid")
	r.Body = http.MaxBytesReader(w, r.Body, maxAdminBodyBytes)
	var req postgres.AdminUserDTO
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "format JSON tidak valid")
		return
	}
	item, err := h.repo.UpdateUser(r.Context(), uid, req)
	if err != nil {
		writeUserSaveError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "pengguna berhasil diperbarui", item)
}

func writeUserSaveError(w http.ResponseWriter, err error) {
	status := http.StatusBadRequest
	if errors.Is(err, postgres.ErrCounterOccupied) || errors.Is(err, postgres.ErrLastActiveAdmin) {
		status = http.StatusConflict
	}
	response.Error(w, status, err.Error())
}

func (h *AdminHandler) ToggleUser(w http.ResponseWriter, r *http.Request) {
	uid := r.PathValue("uid")
	active, counter, err := h.repo.ToggleUserStatus(r.Context(), uid)
	if errors.Is(err, postgres.ErrCounterOccupied) || errors.Is(err, postgres.ErrLastActiveAdmin) {
		response.Error(w, http.StatusConflict, err.Error())
		return
	}
	if err != nil {
		response.Error(w, http.StatusNotFound, "pengguna tidak ditemukan")
		return
	}
	response.Success(w, http.StatusOK, "status pengguna diperbarui", struct {
		IsActive      bool   `json:"isActive"`
		CounterNumber string `json:"counterNumber,omitempty"`
	}{active, counter})
}

// --- PATIENTS ---
