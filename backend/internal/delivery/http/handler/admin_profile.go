package handler

import (
	"encoding/json"
	"net/http"
	"strings"

	"rs-prima-backend/internal/delivery/http/middleware"
	"rs-prima-backend/internal/domain"
	"rs-prima-backend/internal/pkg/response"
)

func (h *AdminHandler) UpdateOwnProfile(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxAdminBodyBytes)
	var req struct {
		FullName        string                  `json:"fullName"`
		Email           string                  `json:"email"`
		Password        string                  `json:"password"`
		PatientIdentity *domain.PatientIdentity `json:"patientIdentity"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "format JSON tidak valid")
		return
	}
	req.FullName = strings.TrimSpace(req.FullName)
	req.Email = strings.ToLower(strings.TrimSpace(req.Email))
	if len(req.FullName) < 2 || len(req.FullName) > 150 || len(req.Email) > 150 ||
		(req.Password != "" && (len(req.Password) < 8 || len(req.Password) > 72)) {
		response.Error(w, http.StatusBadRequest, "nama, email, atau kata sandi tidak valid")
		return
	}
	current, ok := middleware.UserFromContext(r.Context())
	if !ok {
		response.Error(w, http.StatusUnauthorized, "autentikasi diperlukan")
		return
	}
	if identity := req.PatientIdentity; identity != nil {
		if current.Role != domain.RoleUser {
			response.Error(w, http.StatusForbidden, "identitas pasien hanya tersedia untuk akun pasien")
			return
		}
		identity.NIK = strings.TrimSpace(identity.NIK)
		identity.BirthDate = strings.TrimSpace(identity.BirthDate)
		identity.Phone = strings.TrimSpace(identity.Phone)
		identity.Address = strings.TrimSpace(identity.Address)
		if !domain.ValidPatientBirthIdentity(identity.NIK, identity.BirthDate) {
			response.Error(w, http.StatusBadRequest, domain.ErrInvalidPatientIdentity.Error())
			return
		}
		if len(identity.Phone) < 10 || len(identity.Phone) > 13 || !strings.HasPrefix(identity.Phone, "08") || strings.Trim(identity.Phone, "0123456789") != "" {
			response.Error(w, http.StatusBadRequest, "nomor telepon wajib diawali 08 dan berisi 10–13 digit")
			return
		}
		if (identity.Gender != "L" && identity.Gender != "P") || len(identity.Address) > 500 {
			response.Error(w, http.StatusBadRequest, "jenis kelamin atau alamat pasien tidak valid")
			return
		}
	}
	user := *current
	if err := h.repo.UpdateOwnProfile(r.Context(), &user, req.FullName, req.Email, req.Password, req.PatientIdentity); err != nil {
		response.Error(w, http.StatusBadRequest, "profil gagal disimpan; periksa apakah email sudah digunakan")
		return
	}
	response.Success(w, http.StatusOK, "profil berhasil diperbarui", user)
}
