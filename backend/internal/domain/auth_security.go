package domain

// TokenPair holds signed JWT access and refresh tokens.
type TokenPair struct {
	AccessToken  string `json:"accessToken"`
	RefreshToken string `json:"refreshToken"`
}

// TokenClaims represents verified JWT claims extracted by TokenService.
type TokenClaims struct {
	UserUID     string
	Username    string
	Role        UserRole
	TokenType   string
	AuthVersion int64
}

// PasswordHasher abstracts password hashing and constant-time verification.
type PasswordHasher interface {
	Hash(password string) (string, error)
	Verify(password, hash string) bool
}

// TokenService abstracts JWT creation and validation.
type TokenService interface {
	GeneratePair(user *User) (TokenPair, error)
	VerifyAccessToken(tokenStr string) (*TokenClaims, error)
	VerifyRefreshToken(tokenStr string) (*TokenClaims, error)
}
