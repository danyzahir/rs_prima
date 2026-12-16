package postgres

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
)

var ErrLastActiveAdmin = errors.New("admin aktif terakhir harus tetap aktif dengan peran Admin")

func (r *AdminRepository) HasActiveAdmin(ctx context.Context) (bool, error) {
	var exists bool
	err := r.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM users WHERE role = 'ADMIN' AND is_active AND NOT is_deleted)`).Scan(&exists)
	return exists, err
}

func protectLastActiveAdmin(ctx context.Context, tx pgx.Tx, uid string, remainsAdmin bool) error {
	// Serialize status and role changes so two requests cannot remove the last two admins together.
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(237711, 1)`); err != nil {
		return err
	}
	if remainsAdmin {
		return nil
	}
	var lastAdmin bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (
		SELECT 1 FROM users u WHERE u.uid = $1 AND u.role = 'ADMIN' AND u.is_active AND NOT u.is_deleted
		AND NOT EXISTS (SELECT 1 FROM users other WHERE other.id <> u.id AND other.role = 'ADMIN'
			AND other.is_active AND NOT other.is_deleted)
	)`, uid).Scan(&lastAdmin); err != nil {
		return err
	}
	if lastAdmin {
		return ErrLastActiveAdmin
	}
	return nil
}
