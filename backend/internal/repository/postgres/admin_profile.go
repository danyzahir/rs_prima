package postgres

import (
	"context"

	"rs-prima-backend/internal/domain"
)

func (r *AdminRepository) UpdateOwnProfile(ctx context.Context, user *domain.AuthenticatedUser, fullName, email, password string, identity *domain.PatientIdentity) error {
	var hash *string
	if password != "" {
		value, err := r.hasher.Hash(password)
		if err != nil {
			return err
		}
		hash = &value
	}
	if identity == nil {
		return r.pool.QueryRow(ctx, `
			UPDATE users SET full_name = $1, email = NULLIF($2, ''), password = COALESCE($3, password), updated_at = NOW(),
			                 auth_version = auth_version + CASE WHEN $3 IS NULL THEN 0 ELSE 1 END
			WHERE uid = $4 AND is_active = TRUE AND is_deleted = FALSE
			RETURNING full_name, email, auth_version`, fullName, email, hash, user.UID).Scan(&user.FullName, &user.Email, &user.AuthVersion)
	}
	err := r.pool.QueryRow(ctx, `
		UPDATE users SET full_name = $1, email = NULLIF($2, ''), password = COALESCE($3, password), updated_at = NOW(),
		                 auth_version = auth_version + CASE WHEN $3 IS NULL THEN 0 ELSE 1 END,
		                 patient_nik = $5, patient_birth_date = $6::text::date, patient_gender = $7, patient_phone = $8, patient_address = $9
		WHERE uid = $4 AND is_active = TRUE AND is_deleted = FALSE
		RETURNING full_name, email, auth_version`, fullName, email, hash, user.UID,
		identity.NIK, identity.BirthDate, identity.Gender, identity.Phone, identity.Address).Scan(&user.FullName, &user.Email, &user.AuthVersion)
	if err == nil {
		user.PatientIdentity = identity
	}
	return err
}
