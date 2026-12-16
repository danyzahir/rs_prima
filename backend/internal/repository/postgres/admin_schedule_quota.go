package postgres

import (
	"context"
	"errors"
	"fmt"
)

var errQuotaBelowBookings = errors.New("kuota tidak boleh lebih kecil dari jumlah booking yang sudah terisi")

// ReleaseVIPQuota transfers all unused VIP quota slots into the UMUM quota for a schedule.
func (r *AdminRepository) ReleaseVIPQuota(ctx context.Context, scheduleUID string) (int, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback(ctx)

	var scheduleID int64
	if err := tx.QueryRow(ctx, `SELECT id FROM schedules WHERE uid = $1 AND is_active AND NOT is_deleted AND NOT booking_closed FOR UPDATE`, scheduleUID).Scan(&scheduleID); err != nil {
		return 0, fmt.Errorf("jadwal aktif tidak ditemukan")
	}

	var vipBooked, vipRemaining int
	if err := tx.QueryRow(ctx, `
		SELECT booked_count, remaining_quota
		FROM schedule_quotas
		WHERE schedule_id = $1 AND patient_type = 'VIP' AND is_active AND NOT is_deleted
		FOR UPDATE`, scheduleID).Scan(&vipBooked, &vipRemaining); err != nil {
		return 0, fmt.Errorf("kuota VIP jadwal tidak ditemukan")
	}
	if vipRemaining <= 0 {
		return 0, fmt.Errorf("tidak ada sisa kuota VIP yang bisa dialihkan")
	}

	if _, err := tx.Exec(ctx, `
		UPDATE schedule_quotas
		SET total_quota = $1, remaining_quota = 0, updated_at = NOW()
		WHERE schedule_id = $2 AND patient_type = 'VIP' AND is_deleted = FALSE`,
		vipBooked, scheduleID); err != nil {
		return 0, err
	}

	updated, err := tx.Exec(ctx, `
		UPDATE schedule_quotas
		SET total_quota = total_quota + $1, remaining_quota = remaining_quota + $1, updated_at = NOW()
		WHERE schedule_id = $2 AND patient_type = 'UMUM' AND is_active AND NOT is_deleted`, vipRemaining, scheduleID)
	if err != nil {
		return 0, err
	}
	if updated.RowsAffected() != 1 {
		return 0, fmt.Errorf("pengalihan gagal karena kuota UMUM tidak aktif atau tidak tersedia")
	}

	if err := tx.Commit(ctx); err != nil {
		return 0, err
	}
	return vipRemaining, nil
}
