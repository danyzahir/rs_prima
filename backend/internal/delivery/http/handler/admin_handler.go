package handler

import (
	"encoding/json"
	"net/http"
	"strconv"

	"rs-prima-backend/internal/pkg/response"
	"rs-prima-backend/internal/repository/postgres"
)

const maxAdminBodyBytes = 64 * 1024

// AdminHandler serves CRUD endpoints for Admin master data tables.
type AdminHandler struct {
	repo *postgres.AdminRepository
}

func NewAdminHandler(repo *postgres.AdminRepository) *AdminHandler {
	return &AdminHandler{repo: repo}
}

// --- USERS ---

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
		response.Error(w, http.StatusBadRequest, err.Error())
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
		response.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	response.Success(w, http.StatusOK, "pengguna berhasil diperbarui", item)
}

func (h *AdminHandler) ToggleUser(w http.ResponseWriter, r *http.Request) {
	uid := r.PathValue("uid")
	active, err := h.repo.ToggleUserStatus(r.Context(), uid)
	if err != nil {
		response.Error(w, http.StatusNotFound, "pengguna tidak ditemukan")
		return
	}
	response.Success(w, http.StatusOK, "status pengguna diperbarui", map[string]bool{"isActive": active})
}

// --- PATIENTS ---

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

func (h *AdminHandler) ListSchedules(w http.ResponseWriter, r *http.Request) {
	items, err := h.repo.ListSchedules(r.Context())
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "gagal mengambil data jadwal")
		return
	}
	response.Success(w, http.StatusOK, "daftar jadwal", items)
}

func (h *AdminHandler) CreateSchedule(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxAdminBodyBytes)
	var req postgres.AdminScheduleDTO
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "format JSON tidak valid")
		return
	}
	item, err := h.repo.CreateSchedule(r.Context(), req)
	if err != nil {
		response.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	response.Success(w, http.StatusCreated, "jadwal berhasil ditambahkan", item)
}

func (h *AdminHandler) UpdateSchedule(w http.ResponseWriter, r *http.Request) {
	uid := r.PathValue("uid")
	r.Body = http.MaxBytesReader(w, r.Body, maxAdminBodyBytes)
	var req postgres.AdminScheduleDTO
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "format JSON tidak valid")
		return
	}
	item, err := h.repo.UpdateSchedule(r.Context(), uid, req)
	if err != nil {
		response.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	response.Success(w, http.StatusOK, "jadwal berhasil diperbarui", item)
}

func (h *AdminHandler) ToggleSchedule(w http.ResponseWriter, r *http.Request) {
	uid := r.PathValue("uid")
	active, err := h.repo.ToggleScheduleStatus(r.Context(), uid)
	if err != nil {
		response.Error(w, http.StatusNotFound, "jadwal tidak ditemukan")
		return
	}
	response.Success(w, http.StatusOK, "status jadwal diperbarui", map[string]bool{"isActive": active})
}

func (h *AdminHandler) ReleaseVIPQuota(w http.ResponseWriter, r *http.Request) {
	uid := r.PathValue("uid")
	moved, err := h.repo.ReleaseVIPQuota(r.Context(), uid)
	if err != nil {
		response.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	response.Success(w, http.StatusOK, "sisa kuota VIP berhasil dialihkan ke UMUM", map[string]int{"released": moved})
}
