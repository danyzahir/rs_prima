package handler

import (
	"net/http"

	"rs-prima-backend/internal/delivery/http/middleware"
	"rs-prima-backend/internal/domain"
	"rs-prima-backend/internal/pkg/response"
	"rs-prima-backend/internal/repository/postgres"
)

func (h *QueueHandler) GetState(w http.ResponseWriter, r *http.Request) {
	user, _ := middleware.UserFromContext(r.Context())
	if expected := r.Header.Get(middleware.ExpectedAccountHeader); expected != "" && (user.Role != domain.RoleUser || expected != user.UID) {
		response.Error(w, http.StatusForbidden, "sesi akun pasien berubah")
		return
	}
	quotaMode := r.URL.Query().Get("quotas")
	if quotaMode == "summary" && user.Role != domain.RoleAdmin {
		response.Error(w, http.StatusForbidden, "ringkasan kuota hanya tersedia untuk admin")
		return
	}
	var state *postgres.QueueStateDTO
	var err error
	if quotaMode == "summary" {
		state, err = h.repo.GetStateWithQuotaSummary(r.Context(), user)
	} else {
		state, err = h.repo.GetState(r.Context(), user, quotaMode != "0")
	}
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "gagal mengambil data antrean")
		return
	}
	response.Success(w, http.StatusOK, "state antrean", state)
}
