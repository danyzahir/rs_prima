package usecase

import (
	"context"
	"strings"
	"time"

	"github.com/google/uuid"

	"rs-prima-backend/internal/domain"
)

func (u *authUsecase) Register(ctx context.Context, req domain.RegisterRequest) (*domain.AuthResult, error) {
	username := strings.ToLower(strings.TrimSpace(strings.TrimPrefix(req.Username, "@")))
	fullName := strings.TrimSpace(req.FullName)
	nik, birthDate := strings.TrimSpace(req.NIK), strings.TrimSpace(req.BirthDate)
	if (nik != "" || birthDate != "") && !domain.ValidPatientBirthIdentity(nik, birthDate) {
		return nil, domain.ErrInvalidPatientIdentity
	}
	if req.Gender != "L" && req.Gender != "P" {
		return nil, domain.ErrInvalidPatientGender
	}
	// Public self-registration is strictly for patient accounts; staff are created by admin.
	role := domain.RoleUser

	var emailPtr *string
	if req.Email != nil {
		cleanEmail := strings.ToLower(strings.TrimSpace(*req.Email))
		if cleanEmail != "" {
			emailPtr = &cleanEmail
		}
	}

	existingByUsername, err := u.userRepo.FindByIdentifier(ctx, username)
	if err != nil {
		return nil, err
	}
	if existingByUsername != nil {
		return nil, domain.ErrAccountExists
	}
	if emailPtr != nil {
		existingByEmail, err := u.userRepo.FindByIdentifier(ctx, *emailPtr)
		if err != nil {
			return nil, err
		}
		if existingByEmail != nil {
			return nil, domain.ErrAccountExists
		}
	}

	hashed, err := u.hasher.Hash(req.Password)
	if err != nil {
		return nil, err
	}

	now := time.Now().UTC()
	user := &domain.User{
		UID:             uuid.NewString(),
		Username:        username,
		Email:           emailPtr,
		Password:        hashed,
		FullName:        fullName,
		PatientIdentity: domain.PatientIdentity{NIK: nik, BirthDate: birthDate, Gender: req.Gender},
		Role:            role,
		IsActive:        true,
		IsDeleted:       false,
		CreatedAt:       now,
		UpdatedAt:       now,
	}

	if err := u.userRepo.Create(ctx, user); err != nil {
		return nil, err
	}

	tokens, err := u.tokens.GeneratePair(user)
	if err != nil {
		return nil, err
	}

	return &domain.AuthResult{
		User:         toAuthenticatedUser(user),
		RedirectPath: user.Role.RedirectPath(),
		Tokens:       tokens,
	}, nil
}
