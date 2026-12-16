package postgres

import (
	"errors"
	"fmt"
	"strings"
	"time"
)

var errSundayPractice = errors.New("Hari Minggu libur praktik. Pilih Senin sampai Sabtu.")

func practiceDateForAdmin(raw string) (string, error) {
	date, err := bookingDate(raw)
	if err != nil {
		return "", fmt.Errorf("tanggal praktik tidak valid")
	}
	parsed, _ := time.Parse(time.DateOnly, date)
	if parsed.Weekday() == time.Sunday {
		return "", errSundayPractice
	}
	return date, nil
}

func bookingDate(raw string) (string, error) {
	for _, layout := range []string{"2006-01-02", "02/01/2006"} {
		if parsed, err := time.Parse(layout, strings.TrimSpace(raw)); err == nil {
			return parsed.Format("2006-01-02"), nil
		}
	}
	return "", fmt.Errorf("tanggal tidak valid")
}

func parseTimeRange(timeRange, sessionName string) (string, string, error) {
	if strings.TrimSpace(timeRange) == "" {
		switch strings.ToUpper(sessionName) {
		case "SIANG":
			return "13:00", "16:00", nil
		case "SORE":
			return "16:30", "19:30", nil
		default:
			return "08:00", "12:00", nil
		}
	}
	clean := strings.NewReplacer("WIB", "", "–", "-", "—", "-").Replace(strings.ToUpper(timeRange))
	start, end, found := strings.Cut(clean, "-")
	start, end = strings.TrimSpace(start), strings.TrimSpace(end)
	from, fromErr := time.Parse("15:04", start)
	until, endErr := time.Parse("15:04", end)
	if !found || fromErr != nil || (end != "24:00" && (endErr != nil || !until.After(from))) {
		return "", "", errors.New("jam selesai praktik harus lebih akhir dari jam mulai")
	}
	start = from.Format("15:04")
	if end != "24:00" {
		end = until.Format("15:04")
	}
	return start, end, nil
}

func validateScheduleCutoffs(booking, checkIn, end string) error {
	if booking == "" && checkIn == "" {
		return nil
	}
	for _, value := range []string{booking, checkIn} {
		if value == "24:00" {
			continue
		}
		parsed, err := time.Parse("15:04", value)
		if err != nil || parsed.Format("15:04") != value || value == "00:00" {
			return errors.New("isi jam tutup booking dan check-in")
		}
	}
	if booking > checkIn || checkIn > end {
		return errors.New("jam tutup booking harus paling lambat saat check-in ditutup, dan check-in tidak boleh lewat jam selesai praktik")
	}
	return nil
}

func inferSessionName(startHM string) string {
	if startHM >= "16:00" {
		return "SORE"
	}
	if startHM >= "12:00" {
		return "SIANG"
	}
	return "PAGI"
}

func practiceSessionBounds(session string) (start, end string) {
	switch session {
	case "PAGI":
		return "00:00", "12:00"
	case "SIANG":
		return "12:00", "16:00"
	case "SORE":
		return "16:00", "24:00"
	default:
		return "", ""
	}
}
