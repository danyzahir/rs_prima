package handler

import (
	"net/http"

	"rs-prima-backend/internal/delivery/http/middleware"
	"rs-prima-backend/internal/pkg/response"
)

func (h *QueueHandler) ListTVRooms(w http.ResponseWriter, r *http.Request) {
	user, _ := middleware.UserFromContext(r.Context())
	rooms, err := h.repo.ListTVRooms(r.Context(), user)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "gagal mengambil tampilan antrean")
		return
	}
	response.Success(w, http.StatusOK, "tampilan antrean", rooms)
}
