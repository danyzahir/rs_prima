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
