package handler

import (
	"encoding/json"
	"net/http"
	"strconv"

	"rs-prima-backend/internal/pkg/response"
	"rs-prima-backend/internal/repository/postgres"
)

func (h *AdminHandler) ListPolyclinics(w http.ResponseWriter, r *http.Request) {
	items, err := h.repo.ListPolyclinics(r.Context())
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "gagal mengambil data poliklinik")
		return
	}
	response.Success(w, http.StatusOK, "daftar poliklinik", items)
}

func (h *AdminHandler) CreatePolyclinic(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxAdminBodyBytes)
	var req postgres.AdminPolyclinicDTO
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "format JSON tidak valid")
		return
	}
	item, err := h.repo.CreatePolyclinic(r.Context(), req)
	if err != nil {
		response.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	response.Success(w, http.StatusCreated, "poliklinik berhasil ditambahkan", item)
}

func (h *AdminHandler) UpdatePolyclinic(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		response.Error(w, http.StatusBadRequest, "id poliklinik tidak valid")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxAdminBodyBytes)
	var req postgres.AdminPolyclinicDTO
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "format JSON tidak valid")
		return
	}
	item, err := h.repo.UpdatePolyclinic(r.Context(), id, req)
	if err != nil {
		response.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	response.Success(w, http.StatusOK, "poliklinik berhasil diperbarui", item)
}

func (h *AdminHandler) TogglePolyclinic(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		response.Error(w, http.StatusBadRequest, "id poliklinik tidak valid")
		return
	}
	active, err := h.repo.TogglePolyclinicStatus(r.Context(), id)
	if err != nil {
		response.Error(w, http.StatusNotFound, "poliklinik tidak ditemukan")
		return
	}
	response.Success(w, http.StatusOK, "status poliklinik diperbarui", map[string]bool{"isActive": active})
}

// --- DOCTORS ---
