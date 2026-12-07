package usecase

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"strings"
	"time"

	"rs-prima-backend/internal/domain"
)

var (
	ErrInvalidResetLink   = errors.New("tautan reset tidak valid atau sudah kedaluwarsa")
	ErrInvalidNewPassword = errors.New("kata sandi baru harus 8 sampai 72 byte")
)

type passwordResetRepository interface {
	IssuePasswordReset(context.Context, string, []byte, time.Time) (bool, error)
	PasswordResetValid(context.Context, []byte) (bool, error)
	ConsumePasswordReset(context.Context, []byte, string) (bool, error)
}

type PasswordReset struct {
	repo           passwordResetRepository
	hasher         domain.PasswordHasher
	send           func(context.Context, string, string) error
	frontendOrigin string
	requests       chan string
}

func NewPasswordReset(repo passwordResetRepository, hasher domain.PasswordHasher, send func(context.Context, string, string) error, frontendOrigin string) *PasswordReset {
	return &PasswordReset{repo: repo, hasher: hasher, send: send, frontendOrigin: strings.TrimRight(frontendOrigin, "/"), requests: make(chan string, 128)}
}

func (r *PasswordReset) Enqueue(email string) bool {
	if r.send == nil {
		return false
	}
	select {
	case r.requests <- email:
		return true
	default:
		return false
	}
}

// Run keeps mail delivery and account lookups outside the HTTP response.
func (r *PasswordReset) Run(ctx context.Context, reportFailure func()) {
	for {
		select {
		case <-ctx.Done():
			return
		case email := <-r.requests:
			jobCtx, cancel := context.WithTimeout(ctx, 12*time.Second)
			err := r.sendReset(jobCtx, email)
			cancel()
			if err != nil && reportFailure != nil {
				reportFailure()
			}
		}
	}
}

func (r *PasswordReset) sendReset(ctx context.Context, email string) error {
	var secret [32]byte
	if _, err := rand.Read(secret[:]); err != nil {
		return err
	}
	digest := sha256.Sum256(secret[:])
	issued, err := r.repo.IssuePasswordReset(ctx, email, digest[:], time.Now().Add(20*time.Minute))
	if err != nil || !issued {
		return err
	}
	link := r.frontendOrigin + "/reset-password#token=" + base64.RawURLEncoding.EncodeToString(secret[:])
	return r.send(ctx, email, link)
}

func (r *PasswordReset) Reset(ctx context.Context, token, password string) error {
	if len(password) < 8 || len(password) > 72 || strings.TrimSpace(password) == "" {
		return ErrInvalidNewPassword
	}
	if len(token) != base64.RawURLEncoding.EncodedLen(32) {
		return ErrInvalidResetLink
	}
	secret, err := base64.RawURLEncoding.Strict().DecodeString(token)
	if err != nil || len(secret) != 32 {
		return ErrInvalidResetLink
	}
	digest := sha256.Sum256(secret)
	valid, err := r.repo.PasswordResetValid(ctx, digest[:])
	if err != nil {
		return err
	}
	if !valid {
		return ErrInvalidResetLink
	}
	hashed, err := r.hasher.Hash(password)
	if err != nil {
		return err
	}
	reset, err := r.repo.ConsumePasswordReset(ctx, digest[:], hashed)
	if err != nil {
		return err
	}
	if !reset {
		return ErrInvalidResetLink
	}
	return nil
}
