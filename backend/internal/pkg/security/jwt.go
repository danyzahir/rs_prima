package security

import (
	"fmt"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"

	"rs-prima-backend/internal/domain"
)

const (
	tokenTypeAccess  = "access"
	tokenTypeRefresh = "refresh"
)

type customClaims struct {
	Username    string          `json:"username"`
	Role        domain.UserRole `json:"role"`
	TokenType   string          `json:"token_type"`
	AuthVersion int64           `json:"auth_version,omitempty"`
	jwt.RegisteredClaims
}

// JWTService implements domain.TokenService using HS256 signed JWTs.
type JWTService struct {
	accessSecret  []byte
	refreshSecret []byte
	accessTTL     time.Duration
	refreshTTL    time.Duration
	issuer        string
}

// NewJWTService creates a new JWT token service.
func NewJWTService(accessSecret, refreshSecret string, accessTTL, refreshTTL time.Duration) *JWTService {
	return &JWTService{
		accessSecret:  []byte(accessSecret),
		refreshSecret: []byte(refreshSecret),
		accessTTL:     accessTTL,
		refreshTTL:    refreshTTL,
		issuer:        "rs-prima-api",
	}
}

// GeneratePair creates both short-lived access token and refresh token for a user.
func (s *JWTService) GeneratePair(user *domain.User) (domain.TokenPair, error) {
	accessToken, err := s.signToken(user, tokenTypeAccess, s.accessTTL, s.accessSecret)
	if err != nil {
		return domain.TokenPair{}, err
	}

	refreshToken, err := s.signToken(user, tokenTypeRefresh, s.refreshTTL, s.refreshSecret)
	if err != nil {
		return domain.TokenPair{}, err
	}

	return domain.TokenPair{
		AccessToken:  accessToken,
		RefreshToken: refreshToken,
	}, nil
}

// VerifyAccessToken validates an access token and returns its claims.
func (s *JWTService) VerifyAccessToken(tokenStr string) (*domain.TokenClaims, error) {
	return s.verifyToken(tokenStr, tokenTypeAccess, s.accessSecret)
}

// VerifyRefreshToken validates a refresh token and returns its claims.
func (s *JWTService) VerifyRefreshToken(tokenStr string) (*domain.TokenClaims, error) {
	return s.verifyToken(tokenStr, tokenTypeRefresh, s.refreshSecret)
}

func (s *JWTService) signToken(user *domain.User, tokenType string, ttl time.Duration, secret []byte) (string, error) {
	now := time.Now().UTC()
	claims := customClaims{
		Username:    user.Username,
		Role:        user.Role,
		TokenType:   tokenType,
		AuthVersion: user.AuthVersion,
		RegisteredClaims: jwt.RegisteredClaims{
			ID:        uuid.NewString(),
			Issuer:    s.issuer,
			Subject:   user.UID,
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(now.Add(ttl)),
		},
	}

	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString(secret)
}

func (s *JWTService) verifyToken(tokenStr, expectedType string, secret []byte) (*domain.TokenClaims, error) {
	parsed, err := jwt.ParseWithClaims(tokenStr, &customClaims{}, func(t *jwt.Token) (any, error) {
		if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, fmt.Errorf("unexpected signing method: %v", t.Header["alg"])
		}
		return secret, nil
	})
	if err != nil || !parsed.Valid {
		return nil, domain.ErrInvalidToken
	}

	claims, ok := parsed.Claims.(*customClaims)
	if !ok || claims.Subject == "" || claims.TokenType != expectedType {
		return nil, domain.ErrInvalidToken
	}

	return &domain.TokenClaims{
		UserUID:     claims.Subject,
		Username:    claims.Username,
		Role:        claims.Role,
		TokenType:   claims.TokenType,
		AuthVersion: claims.AuthVersion,
	}, nil
}
