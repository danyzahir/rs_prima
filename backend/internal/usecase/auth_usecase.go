package usecase

import (
	"context"
	"strings"
	"time"

	"github.com/google/uuid"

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

func (u *authUsecase) Register(ctx context.Context, req domain.RegisterRequest) (*domain.AuthResult, error) {
	username := strings.ToLower(strings.TrimSpace(strings.TrimPrefix(req.Username, "@")))
	fullName := strings.TrimSpace(req.FullName)
	nik, birthDate := strings.TrimSpace(req.NIK), strings.TrimSpace(req.BirthDate)
	if (nik != "" || birthDate != "") && !domain.ValidPatientBirthIdentity(nik, birthDate) {
		return nil, domain.ErrInvalidPatientIdentity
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
		PatientIdentity: domain.PatientIdentity{NIK: nik, BirthDate: birthDate},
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
