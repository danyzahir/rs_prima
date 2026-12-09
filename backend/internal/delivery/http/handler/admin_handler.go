package handler

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"

	"rs-prima-backend/internal/delivery/http/middleware"
	"rs-prima-backend/internal/domain"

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

func (h *AdminHandler) UpdateOwnProfile(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxAdminBodyBytes)
	var req struct {
		FullName        string                  `json:"fullName"`
		Email           string                  `json:"email"`
		Password        string                  `json:"password"`
		PatientIdentity *domain.PatientIdentity `json:"patientIdentity"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "format JSON tidak valid")
		return
	}
	req.FullName = strings.TrimSpace(req.FullName)
	req.Email = strings.ToLower(strings.TrimSpace(req.Email))
	if len(req.FullName) < 2 || len(req.FullName) > 150 || len(req.Email) > 150 ||
		(req.Password != "" && (len(req.Password) < 8 || len(req.Password) > 72)) {
		response.Error(w, http.StatusBadRequest, "nama, email, atau kata sandi tidak valid")
		return
	}
	current, ok := middleware.UserFromContext(r.Context())
	if !ok {
		response.Error(w, http.StatusUnauthorized, "autentikasi diperlukan")
		return
	}
	if identity := req.PatientIdentity; identity != nil {
		if current.Role != domain.RoleUser {
			response.Error(w, http.StatusForbidden, "identitas pasien hanya tersedia untuk akun pasien")
			return
		}
		identity.NIK = strings.TrimSpace(identity.NIK)
		identity.BirthDate = strings.TrimSpace(identity.BirthDate)
		identity.Phone = strings.TrimSpace(identity.Phone)
		identity.Address = strings.TrimSpace(identity.Address)
		if !domain.ValidPatientBirthIdentity(identity.NIK, identity.BirthDate) {
			response.Error(w, http.StatusBadRequest, domain.ErrInvalidPatientIdentity.Error())
			return
		}
		if len(identity.Phone) < 10 || len(identity.Phone) > 13 || !strings.HasPrefix(identity.Phone, "08") || strings.Trim(identity.Phone, "0123456789") != "" {
			response.Error(w, http.StatusBadRequest, "nomor telepon wajib diawali 08 dan berisi 10–13 digit")
			return
		}
		if (identity.Gender != "L" && identity.Gender != "P") || len(identity.Address) > 500 {
			response.Error(w, http.StatusBadRequest, "jenis kelamin atau alamat pasien tidak valid")
			return
		}
	}
	user := *current
	if err := h.repo.UpdateOwnProfile(r.Context(), &user, req.FullName, req.Email, req.Password, req.PatientIdentity); err != nil {
		response.Error(w, http.StatusBadRequest, "profil gagal disimpan; periksa apakah email sudah digunakan")
		return
	}
	response.Success(w, http.StatusOK, "profil berhasil diperbarui", user)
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
	if until := strings.TrimSpace(r.URL.Query().Get("until")); until != "" {
		_ = h.repo.EnsureWeeklySchedulesUntil(r.Context(), until)
	}
	items, err := h.repo.ListSchedules(r.Context(), false)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "gagal mengambil data jadwal")
		return
	}
	response.Success(w, http.StatusOK, "daftar jadwal", items)
}

func (h *AdminHandler) ListBookableSchedules(w http.ResponseWriter, r *http.Request) {
	if until := strings.TrimSpace(r.URL.Query().Get("until")); until != "" {
		_ = h.repo.EnsureWeeklySchedulesUntil(r.Context(), until)
	}
	items, err := h.repo.ListSchedules(r.Context(), true)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "gagal mengambil data jadwal")
		return
	}
	response.Success(w, http.StatusOK, "daftar jadwal aktif", items)
}

func (h *AdminHandler) SaveWeeklyPattern(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxAdminBodyBytes)
	var req postgres.WeeklyPatternRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "format JSON tidak valid")
		return
	}
	items, err := h.repo.SaveWeeklyPattern(r.Context(), req)
	if err != nil {
		status := http.StatusBadRequest
		if errors.Is(err, postgres.ErrScheduleConflict) {
			status = http.StatusConflict
		}
		response.Error(w, status, err.Error())
		return
	}
	response.Success(w, http.StatusOK, "pola jadwal mingguan berhasil disimpan", items)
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

func (h *AdminHandler) CreateScheduleRange(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxAdminBodyBytes)
	var req struct {
		postgres.AdminScheduleDTO
		EndDate string `json:"endDate"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "format JSON tidak valid")
		return
	}
	items, err := h.repo.CreateScheduleRange(r.Context(), req.AdminScheduleDTO, req.EndDate)
	if err != nil {
		response.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	response.Success(w, http.StatusCreated, "periode jadwal berhasil ditambahkan", items)
}

func (h *AdminHandler) RepeatScheduleWeek(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxAdminBodyBytes)
	var req struct {
		StartDate string `json:"startDate"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "format JSON tidak valid")
		return
	}
	items, err := h.repo.RepeatScheduleWeek(r.Context(), req.StartDate)
	if err != nil {
		response.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	response.Success(w, http.StatusOK, "jadwal minggu berikutnya siap", items)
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

func (h *AdminHandler) SaveScheduleDates(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxAdminBodyBytes)
	var req struct {
		postgres.AdminScheduleDTO
		Dates []string `json:"dates"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "format JSON tidak valid")
		return
	}
	items, err := h.repo.SaveScheduleDates(r.Context(), r.PathValue("uid"), req.AdminScheduleDTO, req.Dates)
	if err != nil {
		response.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	response.Success(w, http.StatusOK, "jadwal berhasil disimpan", items)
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
