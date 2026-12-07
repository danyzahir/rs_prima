package handler

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"rs-prima-backend/internal/delivery/http/middleware"
	"rs-prima-backend/internal/domain"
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
	user, _ := middleware.UserFromContext(r.Context())
	state, err := h.repo.GetState(r.Context(), user)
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

	user, _ := middleware.UserFromContext(r.Context())
	item, err := h.repo.CreateBooking(r.Context(), user, req)
	if errors.Is(err, postgres.ErrQuotaFull) {
		response.Error(w, http.StatusConflict, err.Error())
		return
	}
	if err != nil {
		response.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	response.Success(w, http.StatusCreated, "booking berhasil dibuat", item)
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
	if err := h.repo.CheckInBooking(r.Context(), uid, body.CounterNumber, strings.TrimSpace(body.ScannedCode), user, body.Patient); err != nil {
		if errors.Is(err, postgres.ErrCounterAssignment) {
			response.Error(w, http.StatusForbidden, err.Error())
			return
		}
		if errors.Is(err, postgres.ErrAlreadyCheckedIn) {
			response.Error(w, http.StatusConflict, err.Error())
			return
		}
		response.Error(w, http.StatusBadRequest, err.Error())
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

func (h *QueueHandler) Call(w http.ResponseWriter, r *http.Request) {
	h.call(w, r, r.PathValue("uid"), 0)
}

func (h *QueueHandler) CallNext(w http.ResponseWriter, r *http.Request) {
	poliID, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || poliID < 1 {
		response.Error(w, http.StatusBadRequest, "poliklinik tidak valid")
		return
	}
	h.call(w, r, "", poliID)
}

func (h *QueueHandler) call(w http.ResponseWriter, r *http.Request, bookingUID string, poliID int64) {
	user, _ := middleware.UserFromContext(r.Context())
	result, err := h.repo.CallQueueItem(r.Context(), bookingUID, poliID, user)
	if errors.Is(err, postgres.ErrQueueStatus) {
		response.Error(w, http.StatusConflict, "tidak ada antrean yang dapat dipanggil")
		return
	}
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "gagal menyimpan panggilan")
		return
	}
	response.Success(w, http.StatusOK, "antrean dipanggil", result)
}

func (h *QueueHandler) ListCallLogs(w http.ResponseWriter, r *http.Request) {
	date := r.URL.Query().Get("date")
	if date != "" {
		if _, err := time.Parse("2006-01-02", date); err != nil {
			response.Error(w, http.StatusBadRequest, "tanggal riwayat tidak valid")
			return
		}
	}
	user, _ := middleware.UserFromContext(r.Context())
	logs, err := h.repo.ListCallLogs(r.Context(), user, date)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "gagal mengambil riwayat panggilan")
		return
	}
	response.Success(w, http.StatusOK, "riwayat panggilan", logs)
}

func (h *QueueHandler) ListTVRooms(w http.ResponseWriter, r *http.Request) {
	user, _ := middleware.UserFromContext(r.Context())
	rooms, err := h.repo.ListTVRooms(r.Context(), user)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "gagal mengambil tampilan antrean")
		return
	}
	response.Success(w, http.StatusOK, "tampilan antrean", rooms)
}

func (h *QueueHandler) Done(w http.ResponseWriter, r *http.Request) {
	uid := r.PathValue("uid")
	user, _ := middleware.UserFromContext(r.Context())
	if err := h.repo.MarkQueueDone(r.Context(), uid, user); err != nil {
		response.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	response.Success(w, http.StatusOK, "antrean selesai diperiksa", nil)
}
