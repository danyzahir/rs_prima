package handler

import (
	"encoding/json"
	"net/http"

	"rs-prima-backend/internal/delivery/http/middleware"
	"rs-prima-backend/internal/pkg/response"
	"rs-prima-backend/internal/repository/postgres"
)

// QueueHandler serves booking, check-in, and queue call endpoints.
type QueueHandler struct {
	repo *postgres.QueueRepository
}

func NewQueueHandler(repo *postgres.QueueRepository) *QueueHandler {
	return &QueueHandler{repo: repo}
}

func (h *QueueHandler) GetState(w http.ResponseWriter, r *http.Request) {
	state, err := h.repo.GetState(r.Context())
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "gagal mengambil data antrean")
		return
	}
	response.Success(w, http.StatusOK, "state antrean", state)
}

func (h *QueueHandler) CreateBooking(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxAdminBodyBytes)
	var req postgres.CreateBookingInputDTO
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "format JSON tidak valid")
		return
	}

	officerUID := ""
	if claims, ok := middleware.ClaimsFromContext(r.Context()); ok {
		officerUID = claims.UserUID
	}

	item, err := h.repo.CreateBooking(r.Context(), officerUID, req)
	if err != nil {
		response.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	response.Success(w, http.StatusCreated, "booking berhasil dibuat", item)
}

func (h *QueueHandler) CheckIn(w http.ResponseWriter, r *http.Request) {
	uid := r.PathValue("uid")
	if err := h.repo.CheckInBooking(r.Context(), uid); err != nil {
		response.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	response.Success(w, http.StatusOK, "check-in berhasil", nil)
}

func (h *QueueHandler) Cancel(w http.ResponseWriter, r *http.Request) {
	uid := r.PathValue("uid")
	var body struct {
		Reason string `json:"reason"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	if err := h.repo.CancelBooking(r.Context(), uid, body.Reason); err != nil {
		response.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	response.Success(w, http.StatusOK, "booking dibatalkan", nil)
}

func (h *QueueHandler) Call(w http.ResponseWriter, r *http.Request) {
	uid := r.PathValue("uid")
	officer := "Petugas Poli"
	if claims, ok := middleware.ClaimsFromContext(r.Context()); ok && claims.Username != "" {
		officer = claims.Username
	}
	if err := h.repo.CallQueueItem(r.Context(), uid, officer); err != nil {
		response.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	response.Success(w, http.StatusOK, "antrean dipanggil", nil)
}

func (h *QueueHandler) Done(w http.ResponseWriter, r *http.Request) {
	uid := r.PathValue("uid")
	if err := h.repo.MarkQueueDone(r.Context(), uid); err != nil {
		response.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	response.Success(w, http.StatusOK, "antrean selesai diperiksa", nil)
}
