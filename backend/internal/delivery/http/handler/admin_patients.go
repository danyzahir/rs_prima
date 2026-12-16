package handler

import (
	"encoding/json"
	"net/http"

	"rs-prima-backend/internal/pkg/response"
	"rs-prima-backend/internal/repository/postgres"
)

func (h *AdminHandler) ListPatients(w http.ResponseWriter, r *http.Request) {
	items, err := h.repo.ListPatients(r.Context())
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "gagal mengambil data pasien")
		return
	}
	response.Success(w, http.StatusOK, "daftar pasien", items)
}

func (h *AdminHandler) CreatePatient(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxAdminBodyBytes)
	var req postgres.AdminPatientDTO
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "format JSON tidak valid")
		return
	}
	item, err := h.repo.CreatePatient(r.Context(), req)
	if err != nil {
		response.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	response.Success(w, http.StatusCreated, "pasien berhasil ditambahkan", item)
}

func (h *AdminHandler) UpdatePatient(w http.ResponseWriter, r *http.Request) {
	uid := r.PathValue("uid")
	r.Body = http.MaxBytesReader(w, r.Body, maxAdminBodyBytes)
	var req postgres.AdminPatientDTO
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "format JSON tidak valid")
		return
	}
	item, err := h.repo.UpdatePatient(r.Context(), uid, req)
	if err != nil {
		response.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	response.Success(w, http.StatusOK, "data pasien berhasil diperbarui", item)
}

// --- POLYCLINICS ---
