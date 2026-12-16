package postgres

import (
	"context"
	"time"
)

func (r *userRepository) IssuePasswordReset(ctx context.Context, email string, digest []byte, expires time.Time, deliver func() error) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	const query = `
		INSERT INTO password_reset_tokens (user_id, email, token_hash, created_at, expires_at)
		SELECT id, email, $2, NOW(), $3
		FROM users WHERE LOWER(email) = $1 AND is_active AND NOT is_deleted
		ON CONFLICT (user_id) DO UPDATE SET
		    email = EXCLUDED.email, token_hash = EXCLUDED.token_hash,
		    created_at = EXCLUDED.created_at, expires_at = EXCLUDED.expires_at
		WHERE password_reset_tokens.created_at <= NOW() - INTERVAL '1 minute'
		   OR password_reset_tokens.email <> EXCLUDED.email`
	result, err := tx.Exec(ctx, query, email, digest, expires)
	if err != nil || result.RowsAffected() == 0 {
		return err
	}
	// Keep the previous link valid until SMTP accepts the replacement email.
	if err := deliver(); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (r *userRepository) PasswordResetValid(ctx context.Context, digest []byte) (bool, error) {
	const query = `
		SELECT EXISTS (
		    SELECT 1 FROM password_reset_tokens t JOIN users u ON u.id = t.user_id
		    WHERE t.token_hash = $1 AND t.expires_at > NOW()
		      AND u.email = t.email AND u.is_active AND NOT u.is_deleted
		)`
	var valid bool
	err := r.pool.QueryRow(ctx, query, digest).Scan(&valid)
	return valid, err
}

func (r *userRepository) ConsumePasswordReset(ctx context.Context, digest []byte, passwordHash string) (bool, error) {
	const query = `
		WITH consumed AS (
		    DELETE FROM password_reset_tokens
		    WHERE token_hash = $1 AND expires_at > NOW()
		    RETURNING user_id, email
		)
		UPDATE users u SET password = $2, auth_version = auth_version + 1, updated_at = NOW()
		FROM consumed t WHERE u.id = t.user_id AND u.email = t.email AND u.is_active AND NOT u.is_deleted`
	result, err := r.pool.Exec(ctx, query, digest, passwordHash)
	return result.RowsAffected() == 1, err
}
