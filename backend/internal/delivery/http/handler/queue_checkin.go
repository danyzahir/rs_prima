package handler

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"rs-prima-backend/internal/delivery/http/middleware"
	"rs-prima-backend/internal/domain"
	"rs-prima-backend/internal/pkg/response"
	"rs-prima-backend/internal/repository/postgres"
)

func (h *QueueHandler) CheckInMasterPatient(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	user, _ := middleware.UserFromContext(r.Context())
	patient, err := h.repo.FindCheckInMasterPatient(r.Context(), r.PathValue("uid"), user)
	if errors.Is(err, postgres.ErrCounterAssignment) {
		response.Error(w, http.StatusForbidden, err.Error())
		return
	}
	if errors.Is(err, postgres.ErrCheckInProfileConflict) {
		response.Error(w, http.StatusConflict, err.Error())
		return
	}
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "gagal memuat data Master Pasien")
		return
	}
	response.Success(w, http.StatusOK, "data Master Pasien", map[string]any{"patient": patient})
}

func (h *QueueHandler) CheckIn(w http.ResponseWriter, r *http.Request) {
	uid := r.PathValue("uid")
	var body struct {
		CounterNumber string                      `json:"counterNumber"`
		Patient       *postgres.CheckInPatientDTO `json:"patient"`
		ScannedCode   string                      `json:"scannedCode"`
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxAdminBodyBytes)
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil ||
		(body.CounterNumber != "" && !domain.ValidCounterNumber(body.CounterNumber)) {
		response.Error(w, http.StatusBadRequest, "pilih Loket 1 atau Loket 2")
		return
	}
	user, _ := middleware.UserFromContext(r.Context())
	moved, err := h.repo.CheckInBooking(r.Context(), uid, body.CounterNumber, strings.TrimSpace(body.ScannedCode), user, body.Patient)
	if err != nil {
		if errors.Is(err, postgres.ErrCounterAssignment) {
			response.Error(w, http.StatusForbidden, err.Error())
			return
		}
		if errors.Is(err, postgres.ErrAlreadyCheckedIn) || errors.Is(err, postgres.ErrRescheduleUnavailable) ||
			errors.Is(err, postgres.ErrCheckInProfileConflict) || errors.Is(err, postgres.ErrBookingDuplicate) {
			response.Error(w, http.StatusConflict, err.Error())
			return
		}
		response.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	if moved != nil {
		response.Success(w, http.StatusOK, "jadwal booking dipindahkan", map[string]any{"rescheduled": moved})
		return
	}
	response.Success(w, http.StatusOK, "check-in berhasil", nil)
}

func (h *QueueHandler) TransferCounter(w http.ResponseWriter, r *http.Request) {
	var body struct {
		CounterNumber string `json:"counterNumber"`
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxAdminBodyBytes)
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || !domain.ValidCounterNumber(body.CounterNumber) {
		response.Error(w, http.StatusBadRequest, "pilih Loket 1 atau Loket 2")
		return
	}
	user, _ := middleware.UserFromContext(r.Context())
	err := h.repo.TransferBookingCounter(r.Context(), r.PathValue("uid"), body.CounterNumber, user)
	switch {
	case errors.Is(err, postgres.ErrCounterAssignment):
		response.Error(w, http.StatusForbidden, err.Error())
	case errors.Is(err, postgres.ErrQueueStatus):
		response.Error(w, http.StatusConflict, "hanya tiket yang menunggu check-in yang bisa dipindah")
	case err != nil:
		response.Error(w, http.StatusBadRequest, err.Error())
	default:
		response.Success(w, http.StatusOK, "tiket dipindahkan", nil)
	}
}
