package domain

import (
	"fmt"
	"time"
)

// DefaultScheduleCutoffs supplies explicit times when a schedule is created without cutoffs.
func DefaultScheduleCutoffs(end string) (booking, checkIn string, err error) {
	endMinutes := 24 * 60
	if end != "24:00" {
		clock, parseErr := time.Parse("15:04", end)
		if parseErr != nil || clock.Format("15:04") != end || end == "00:00" {
			return "", "", fmt.Errorf("jam selesai praktik tidak valid")
		}
		endMinutes = clock.Hour()*60 + clock.Minute()
	}
	bookingMinutes := max(1, endMinutes-30)
	checkInMinutes := max(1, endMinutes-15)
	return fmt.Sprintf("%02d:%02d", bookingMinutes/60, bookingMinutes%60),
		fmt.Sprintf("%02d:%02d", checkInMinutes/60, checkInMinutes%60), nil
}
