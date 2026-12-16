package handler

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"rs-prima-backend/internal/delivery/http/middleware"
	"rs-prima-backend/internal/pkg/response"
	"rs-prima-backend/internal/repository/postgres"
)

func (h *QueueHandler) LookupBooking(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	code := strings.TrimSpace(r.URL.Query().Get("code"))
	if code == "" || len(code) > 64 {
		response.Error(w, http.StatusBadRequest, "kode booking tidak valid")
		return
	}
	user, _ := middleware.UserFromContext(r.Context())
	booking, err := h.repo.FindBookingByCode(r.Context(), user, code)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "gagal mencari tiket booking")
		return
	}
	response.Success(w, http.StatusOK, "hasil pencarian booking", map[string]any{"booking": booking})
}

func (h *QueueHandler) SearchBookingHistory(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	search := strings.TrimSpace(r.URL.Query().Get("search"))
	if len(search) < 2 || len(search) > 150 {
		response.Error(w, http.StatusBadRequest, "masukkan minimal dua karakter pencarian")
		return
	}
	user, _ := middleware.UserFromContext(r.Context())
	bookings, err := h.repo.SearchBookingHistory(r.Context(), user, search)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "gagal mencari riwayat booking")
		return
	}
	response.Success(w, http.StatusOK, "riwayat booking", bookings)
}

func (h *QueueHandler) CreateBooking(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxAdminBodyBytes)
	var req postgres.CreateBookingInputDTO
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "format JSON tidak valid")
		return
	}

	user, _ := middleware.UserFromContext(r.Context())
	item, err := h.repo.CreateBooking(r.Context(), user, req)
	if errors.Is(err, postgres.ErrBookingAccountChanged) {
		response.Error(w, http.StatusForbidden, err.Error())
		return
	}
	if errors.Is(err, postgres.ErrQuotaFull) || errors.Is(err, postgres.ErrBookingClosed) ||
		errors.Is(err, postgres.ErrBookingDuplicate) || errors.Is(err, postgres.ErrBookingScheduleChanged) {
		response.Error(w, http.StatusConflict, err.Error())
		return
	}
	if err != nil {
		response.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	response.Success(w, http.StatusCreated, "booking berhasil dibuat", item)
}

func (h *QueueHandler) Cancel(w http.ResponseWriter, r *http.Request) {
	uid := r.PathValue("uid")
	var body struct {
		Reason string `json:"reason"`
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxAdminBodyBytes)
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		response.Error(w, http.StatusBadRequest, "format JSON tidak valid")
		return
	}
	user, _ := middleware.UserFromContext(r.Context())
	err := h.repo.CancelBooking(r.Context(), uid, body.Reason, user)
	if errors.Is(err, postgres.ErrCounterAssignment) {
		response.Error(w, http.StatusForbidden, err.Error())
		return
	}
	if errors.Is(err, postgres.ErrQueueStatus) {
		response.Error(w, http.StatusConflict, err.Error())
		return
	}
	if err != nil {
		response.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	response.Success(w, http.StatusOK, "booking dibatalkan", nil)
}

func (h *QueueHandler) PatientReschedule(w http.ResponseWriter, r *http.Request) {
	user, _ := middleware.UserFromContext(r.Context())
	uid := r.PathValue("uid")
	var result any
	var err error
	if r.Method == http.MethodGet {
		w.Header().Set("Cache-Control", "no-store")
		result, err = h.repo.PreviewPatientReschedule(r.Context(), uid, user.UID)
	} else {
		var offer postgres.QueueRescheduleOffer
		r.Body = http.MaxBytesReader(w, r.Body, maxAdminBodyBytes)
		if err := json.NewDecoder(r.Body).Decode(&offer); err != nil ||
			offer.ScheduleUID == "" || len(offer.ScheduleUID) > 64 || offer.VisitDate == "" || offer.PracticeStart == "" {
			response.Error(w, http.StatusBadRequest, "cek jadwal berikutnya sebelum mengonfirmasi")
			return
		}
		result, err = h.repo.ConfirmPatientReschedule(r.Context(), uid, user.UID, offer)
	}
	switch {
	case errors.Is(err, postgres.ErrQueueStatus):
		response.Error(w, http.StatusConflict, "tiket tidak dapat diubah. Hanya booking milik Anda yang sudah lewat dan belum check-in yang dapat dipindahkan")
	case errors.Is(err, postgres.ErrRescheduleUnavailable), errors.Is(err, postgres.ErrRescheduleOfferChanged), errors.Is(err, postgres.ErrQuotaFull):
		response.Error(w, http.StatusConflict, err.Error())
	case err != nil:
		response.Error(w, http.StatusInternalServerError, "gagal memproses perubahan jadwal")
	default:
		response.Success(w, http.StatusOK, "jadwal booking", result)
	}
}
