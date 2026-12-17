package handler

import (
	"net/http"

	"rs-prima-backend/internal/pkg/response"
	"rs-prima-backend/internal/repository/postgres"
)

func (h *AdminHandler) PublicPracticeOverview(w http.ResponseWriter, r *http.Request) {
	hours, err := h.repo.ListPublicPracticeHours(r.Context())
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "jadwal praktik belum dapat dimuat")
		return
	}
	activePolyclinics, activeDoctors, err := h.repo.CountActivePolyclinicsAndDoctors(r.Context())
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "jumlah poliklinik dan dokter belum dapat dimuat")
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=60")
	response.Success(w, http.StatusOK, "ringkasan praktik", struct {
		PracticeHours     []postgres.PublicPracticeHours `json:"practiceHours"`
		ActivePolyclinics int                            `json:"activePolyclinics"`
		ActiveDoctors     int                            `json:"activeDoctors"`
	}{PracticeHours: hours, ActivePolyclinics: activePolyclinics, ActiveDoctors: activeDoctors})
}

func (h *AdminHandler) PublicPracticeHours(w http.ResponseWriter, r *http.Request) {
	hours, err := h.repo.ListPublicPracticeHours(r.Context())
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "jadwal praktik belum dapat dimuat")
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=60")
	response.Success(w, http.StatusOK, "jadwal praktik", hours)
}
