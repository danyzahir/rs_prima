package postgres

import (
	"context"
	"errors"
	"testing"

	"rs-prima-backend/internal/domain"
)

func TestCreateBookingRejectsChangedPatientSession(t *testing.T) {
	repo := NewQueueRepository(nil)
	input := CreateBookingInputDTO{UseAccount: true, AccountUID: "patient-original"}

	for _, user := range []domain.AuthenticatedUser{
		{UID: "staff", Role: domain.RolePetugasLoket},
		{UID: "patient-other", Role: domain.RoleUser},
	} {
		_, err := repo.CreateBooking(context.Background(), &user, input)
		if !errors.Is(err, ErrBookingAccountChanged) {
			t.Fatalf("%s with role %s: got %v, want ErrBookingAccountChanged", user.UID, user.Role, err)
		}
	}
}
