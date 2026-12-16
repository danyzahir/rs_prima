package handler

import (
	"encoding/json"
	"net/http"

	"rs-prima-backend/internal/pkg/response"
	"rs-prima-backend/internal/repository/postgres"
)

func (h *AdminHandler) ListDoctors(w http.ResponseWriter, r *http.Request) {
	items, err := h.repo.ListDoctors(r.Context())
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "gagal mengambil data dokter")
		return
	}
	response.Success(w, http.StatusOK, "daftar dokter", items)
}

func (h *AdminHandler) CreateDoctor(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxAdminBodyBytes)
	var req postgres.AdminDoctorDTO
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "format JSON tidak valid")
		return
	}
	item, err := h.repo.CreateDoctor(r.Context(), req)
	if err != nil {
		response.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	response.Success(w, http.StatusCreated, "dokter berhasil ditambahkan", item)
}

func (h *AdminHandler) UpdateDoctor(w http.ResponseWriter, r *http.Request) {
	uid := r.PathValue("uid")
	r.Body = http.MaxBytesReader(w, r.Body, maxAdminBodyBytes)
	var req postgres.AdminDoctorDTO
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "format JSON tidak valid")
		return
	}
	item, err := h.repo.UpdateDoctor(r.Context(), uid, req)
	if err != nil {
		response.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	response.Success(w, http.StatusOK, "data dokter berhasil diperbarui", item)
}

func (h *AdminHandler) ToggleDoctor(w http.ResponseWriter, r *http.Request) {
	uid := r.PathValue("uid")
	active, err := h.repo.ToggleDoctorStatus(r.Context(), uid)
	if err != nil {
		response.Error(w, http.StatusNotFound, "dokter tidak ditemukan")
		return
	}
	response.Success(w, http.StatusOK, "status dokter diperbarui", map[string]bool{"isActive": active})
}

// --- SCHEDULES ---
