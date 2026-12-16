package usecase

import (
	"context"
	"strings"

	"rs-prima-backend/internal/domain"
)

func (u *authUsecase) Login(ctx context.Context, req domain.LoginRequest) (*domain.AuthResult, error) {
	identifier := strings.TrimSpace(strings.TrimPrefix(req.Identifier, "@"))
	if len(identifier) < 3 || req.Password == "" {
		return nil, domain.ErrInvalidCredentials
	}

	user, err := u.userRepo.FindByIdentifier(ctx, identifier)
	if err != nil {
		return nil, err
	}
	if user == nil || user.IsDeleted {
		return nil, domain.ErrInvalidCredentials
	}
	if !user.IsActive {
		return nil, domain.ErrAccountInactive
	}
	if !u.hasher.Verify(req.Password, user.Password) {
		return nil, domain.ErrInvalidCredentials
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
