package handler

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"rs-prima-backend/internal/pkg/response"
	"rs-prima-backend/internal/repository/postgres"
)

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
