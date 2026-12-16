package handler

import (
	"errors"
	"net/http"
	"strconv"
	"time"

	"rs-prima-backend/internal/delivery/http/middleware"
	"rs-prima-backend/internal/pkg/response"
	"rs-prima-backend/internal/repository/postgres"
)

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

func (h *QueueHandler) Done(w http.ResponseWriter, r *http.Request) {
	uid := r.PathValue("uid")
	user, _ := middleware.UserFromContext(r.Context())
	if err := h.repo.MarkQueueDone(r.Context(), uid, user); err != nil {
		response.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	response.Success(w, http.StatusOK, "antrean selesai diperiksa", nil)
}
