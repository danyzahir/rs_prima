package security

import (
	"golang.org/x/crypto/bcrypt"
)

const defaultBcryptCost = 12

// BcryptHasher implements domain.PasswordHasher using bcrypt cost 12.
type BcryptHasher struct {
	cost int
}

// NewBcryptHasher creates a bcrypt hasher with cost >= 12.
func NewBcryptHasher() *BcryptHasher {
	return &BcryptHasher{cost: defaultBcryptCost}
}

// Hash hashes a plaintext password with bcrypt.
func (h *BcryptHasher) Hash(password string) (string, error) {
	bytes, err := bcrypt.GenerateFromPassword([]byte(password), h.cost)
	if err != nil {
		return "", err
	}
	return string(bytes), nil
}

// Verify compares a plaintext password against a bcrypt hash.
func (h *BcryptHasher) Verify(password, hash string) bool {
	return bcrypt.CompareHashAndPassword([]byte(hash), []byte(password)) == nil
}
