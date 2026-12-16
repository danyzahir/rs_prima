package usecase

import (
	"rs-prima-backend/internal/domain"
)

type authUsecase struct {
	userRepo domain.UserRepository
	hasher   domain.PasswordHasher
	tokens   domain.TokenService
}

// NewAuthUsecase creates an instance of domain.AuthUsecase.
func NewAuthUsecase(
	userRepo domain.UserRepository,
	hasher domain.PasswordHasher,
	tokens domain.TokenService,
) domain.AuthUsecase {
	return &authUsecase{
		userRepo: userRepo,
		hasher:   hasher,
		tokens:   tokens,
	}
}
