package handler

import (
	"net/http"

	"rs-prima-backend/internal/delivery/http/middleware"
	"rs-prima-backend/internal/domain"
	"rs-prima-backend/internal/pkg/response"
)

func (h *QueueHandler) GetState(w http.ResponseWriter, r *http.Request) {
	user, _ := middleware.UserFromContext(r.Context())
	if expected := r.Header.Get(middleware.ExpectedAccountHeader); expected != "" && (user.Role != domain.RoleUser || expected != user.UID) {
		response.Error(w, http.StatusForbidden, "sesi akun pasien berubah")
		return
	}
	state, err := h.repo.GetState(r.Context(), user, r.URL.Query().Get("quotas") != "0")
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "gagal mengambil data antrean")
		return
	}
	response.Success(w, http.StatusOK, "state antrean", state)
}
