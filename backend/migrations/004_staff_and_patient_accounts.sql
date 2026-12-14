ALTER TABLE polyclinics ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '';
ALTER TABLE polyclinics ADD COLUMN IF NOT EXISTS floor VARCHAR(50) NOT NULL DEFAULT 'Lantai 1';
ALTER TABLE polyclinics ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS polyclinic_id BIGINT REFERENCES polyclinics(id);
ALTER TABLE users ADD COLUMN IF NOT EXISTS counter_number VARCHAR(20)
    CHECK (counter_number IS NULL OR (counter_number IN ('Loket 1', 'Loket 2') AND role = 'PETUGAS_LOKET'));

DO $$
BEGIN
    IF to_regclass('idx_users_active_counter') IS NULL THEN
        WITH ranked AS (
            SELECT id, ROW_NUMBER() OVER (PARTITION BY counter_number ORDER BY id) AS position
            FROM users WHERE role = 'PETUGAS_LOKET' AND is_active AND NOT is_deleted AND counter_number IS NOT NULL
        )
        UPDATE users u SET counter_number = NULL FROM ranked WHERE u.id = ranked.id AND ranked.position > 1;
        WITH free_counters AS (
            SELECT desk.counter_number, ROW_NUMBER() OVER (ORDER BY desk.counter_number) AS position
            FROM (VALUES ('Loket 1'), ('Loket 2')) AS desk(counter_number)
            WHERE NOT EXISTS (
                SELECT 1 FROM users u WHERE u.counter_number = desk.counter_number
                  AND u.role = 'PETUGAS_LOKET' AND u.is_active AND NOT u.is_deleted
            )
        ), unassigned AS (
            SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS position
            FROM users WHERE role = 'PETUGAS_LOKET' AND is_active AND NOT is_deleted AND counter_number IS NULL
        )
        UPDATE users u SET counter_number = desk.counter_number
        FROM unassigned JOIN free_counters desk USING (position) WHERE u.id = unassigned.id;

        UPDATE queues q
        SET counter_number = COALESCE((
            SELECT MIN(u.counter_number) FROM users u WHERE u.role = 'PETUGAS_LOKET' AND u.is_active AND NOT u.is_deleted
        ), 'Loket 1')
        FROM bookings b
        WHERE q.booking_id = b.id AND q.queue_status = 'WAITING' AND b.booking_status = 'BOOKED'
          AND NOT q.is_deleted AND NOT b.is_deleted AND q.counter_number IS NULL;
    END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_active_counter ON users (counter_number)
    WHERE role = 'PETUGAS_LOKET' AND is_active AND NOT is_deleted AND counter_number IS NOT NULL;

ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_version BIGINT NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS patient_nik VARCHAR(16) NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS patient_birth_date DATE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS patient_gender VARCHAR(1) NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS patient_phone VARCHAR(13) NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS patient_address VARCHAR(500) NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS password_reset_tokens (
    user_id     BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    email       VARCHAR(150) NOT NULL,
    token_hash  BYTEA NOT NULL UNIQUE,
    created_at  TIMESTAMPTZ NOT NULL,
    expires_at  TIMESTAMPTZ NOT NULL
);
