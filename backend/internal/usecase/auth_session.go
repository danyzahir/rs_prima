package usecase

import (
	"context"

	"rs-prima-backend/internal/domain"
)

func (u *authUsecase) Refresh(ctx context.Context, refreshToken string) (*domain.AuthResult, error) {
	claims, err := u.tokens.VerifyRefreshToken(refreshToken)
	if err != nil {
		return nil, domain.ErrInvalidToken
	}

	user, err := u.userRepo.FindByUID(ctx, claims.UserUID)
	if err != nil {
		return nil, err
	}
	if user == nil || user.IsDeleted || user.AuthVersion != claims.AuthVersion {
		return nil, domain.ErrInvalidToken
	}
	if !user.IsActive {
		return nil, domain.ErrAccountInactive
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

func (u *authUsecase) GetCurrentUser(ctx context.Context, uid string) (*domain.AuthenticatedUser, error) {
	user, err := u.userRepo.FindByUID(ctx, uid)
	if err != nil {
		return nil, err
	}
	if user == nil || user.IsDeleted {
		return nil, domain.ErrUserNotFound
	}
	if !user.IsActive {
		return nil, domain.ErrAccountInactive
	}

	authUser := toAuthenticatedUser(user)
	if user.Role == domain.RoleUser {
		identity := user.PatientIdentity
		authUser.PatientIdentity = &identity
	}
	return &authUser, nil
}

func toAuthenticatedUser(user *domain.User) domain.AuthenticatedUser {
	return domain.AuthenticatedUser{
		UID:            user.UID,
		Username:       user.Username,
		Email:          user.Email,
		FullName:       user.FullName,
		Role:           user.Role,
		IsActive:       user.IsActive,
		PolyclinicID:   user.PolyclinicID,
		PolyclinicName: user.PolyclinicName,
		CounterNumber:  user.CounterNumber,
		AuthVersion:    user.AuthVersion,
	}
}
