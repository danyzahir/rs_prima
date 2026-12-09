-- =============================================================================
-- POSTGRESQL SCHEMA MIGRATION - SISTEM ANTREAN RAWAT JALAN RS (RS PRIMA / MEDIKA)
-- Disinkronkan 1:1 dengan DBML ERD (Zona 1, Zona 2, Zona 3)
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- [ZONA 1]: DATA MASTER AWAL
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS patient_categories (
    id          BIGSERIAL PRIMARY KEY,
    uid         VARCHAR(64)  NOT NULL UNIQUE,
    code        VARCHAR(20)  NOT NULL UNIQUE,
    name        VARCHAR(100) NOT NULL,
    is_vip      BOOLEAN      NOT NULL DEFAULT FALSE,
    description TEXT,
    is_deleted  BOOLEAN      NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
    id         BIGSERIAL PRIMARY KEY,
    uid        VARCHAR(64)  NOT NULL UNIQUE,
    username   VARCHAR(50)  NOT NULL UNIQUE,
    email      VARCHAR(150) UNIQUE,
    password   VARCHAR(255) NOT NULL,
    full_name  VARCHAR(150) NOT NULL,
    role       VARCHAR(20)  NOT NULL CHECK (role IN ('ADMIN', 'PETUGAS_LOKET', 'PERAWAT', 'DOKTER', 'USER')),
    is_active  BOOLEAN      NOT NULL DEFAULT TRUE,
    is_deleted BOOLEAN      NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS polyclinics (
    id          BIGSERIAL PRIMARY KEY,
    uid         VARCHAR(64)  NOT NULL UNIQUE,
    code        VARCHAR(10)  NOT NULL UNIQUE,
    name        VARCHAR(100) NOT NULL,
    room_number VARCHAR(20)  NOT NULL,
    is_deleted  BOOLEAN      NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- [ZONA 2]: ENTITAS UTAMA (PASIEN & DOKTER)
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS patients (
    id                BIGSERIAL PRIMARY KEY,
    uid               VARCHAR(64)  NOT NULL UNIQUE,
    category_id       BIGINT       NOT NULL REFERENCES patient_categories(id),
    nik               VARCHAR(16)  NOT NULL UNIQUE,
    full_name         VARCHAR(150) NOT NULL,
    medical_record_no VARCHAR(30)  NOT NULL UNIQUE,
    address           TEXT         NOT NULL,
    gender            VARCHAR(10)  NOT NULL CHECK (gender IN ('L', 'P')),
    date_of_birth     DATE         NOT NULL,
    phone             VARCHAR(20)  NOT NULL,
    is_deleted        BOOLEAN      NOT NULL DEFAULT FALSE,
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS doctors (
    id             BIGSERIAL PRIMARY KEY,
    uid            VARCHAR(64)  NOT NULL UNIQUE,
    user_id        BIGINT       NOT NULL UNIQUE REFERENCES users(id),
    initials       VARCHAR(10)  NOT NULL UNIQUE,
    full_name      VARCHAR(150) NOT NULL,
    specialization VARCHAR(100) NOT NULL,
    is_active      BOOLEAN      NOT NULL DEFAULT TRUE,
    is_deleted     BOOLEAN      NOT NULL DEFAULT FALSE,
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- [ZONA 3]: JADWAL, PECAHAN KUOTA UMUM/VIP, BOOKING & TABEL ANTREAN
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS schedules (
    id            BIGSERIAL PRIMARY KEY,
    uid           VARCHAR(64) NOT NULL UNIQUE,
    doctor_id     BIGINT      NOT NULL REFERENCES doctors(id),
    polyclinic_id BIGINT      NOT NULL REFERENCES polyclinics(id),
    practice_date DATE        NOT NULL,
    start_time    TIME        NOT NULL,
    end_time      TIME        NOT NULL,
    is_active     BOOLEAN     NOT NULL DEFAULT TRUE,
    is_deleted    BOOLEAN     NOT NULL DEFAULT FALSE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS schedule_quotas (
    id              BIGSERIAL PRIMARY KEY,
    uid             VARCHAR(64) NOT NULL UNIQUE,
    schedule_id     BIGINT      NOT NULL REFERENCES schedules(id),
    category_id     BIGINT      NOT NULL REFERENCES patient_categories(id),
    patient_type    VARCHAR(10) NOT NULL CHECK (patient_type IN ('UMUM', 'VIP')),
    total_quota     INT         NOT NULL CHECK (total_quota >= 0),
    booked_count    INT         NOT NULL DEFAULT 0 CHECK (booked_count >= 0),
    remaining_quota INT         NOT NULL CHECK (remaining_quota >= 0),
    is_active       BOOLEAN     NOT NULL DEFAULT TRUE,
    is_deleted      BOOLEAN     NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (schedule_id, patient_type)
);

CREATE TABLE IF NOT EXISTS bookings (
    id                    BIGSERIAL PRIMARY KEY,
    uid                   VARCHAR(64) NOT NULL UNIQUE,
    booking_code          VARCHAR(30) NOT NULL UNIQUE,
    patient_id            BIGINT      NOT NULL REFERENCES patients(id),
    schedule_id           BIGINT      NOT NULL REFERENCES schedules(id),
    quota_id              BIGINT      NOT NULL REFERENCES schedule_quotas(id),
    registered_by_user_id BIGINT      NOT NULL REFERENCES users(id),
    patient_type          VARCHAR(10) NOT NULL CHECK (patient_type IN ('UMUM', 'VIP')),
    complaint             TEXT,
    booking_status        VARCHAR(20) NOT NULL DEFAULT 'BOOKED' CHECK (booking_status IN ('BOOKED', 'CONFIRMED', 'CANCELLED')),
    booked_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    is_deleted            BOOLEAN     NOT NULL DEFAULT FALSE,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS queues (
    id                    BIGSERIAL PRIMARY KEY,
    uid                   VARCHAR(64) NOT NULL UNIQUE,
    booking_id            BIGINT      NOT NULL UNIQUE REFERENCES bookings(id),
    schedule_id           BIGINT      NOT NULL REFERENCES schedules(id),
    checked_in_by_user_id BIGINT      REFERENCES users(id),
    doctor_initials       VARCHAR(10) NOT NULL REFERENCES doctors(initials) ON UPDATE CASCADE,
    queue_number          INT         NOT NULL,
    queue_code            VARCHAR(20) NOT NULL,
    patient_type          VARCHAR(10) NOT NULL CHECK (patient_type IN ('UMUM', 'VIP')),
    priority_level        INT         NOT NULL DEFAULT 0,
    counter_number        VARCHAR(20),
    check_in_notes        TEXT,
    diagnosis             TEXT,
    queue_status          VARCHAR(20) NOT NULL DEFAULT 'WAITING' CHECK (queue_status IN ('WAITING', 'CHECKED_IN', 'CALLED', 'DONE', 'SKIPPED')),
    checked_in_at         TIMESTAMPTZ,
    called_at             TIMESTAMPTZ,
    completed_at          TIMESTAMPTZ,
    is_deleted            BOOLEAN     NOT NULL DEFAULT FALSE,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'queues'::regclass
               AND conname = 'queues_doctor_initials_fkey' AND confupdtype <> 'c') THEN
        ALTER TABLE queues DROP CONSTRAINT queues_doctor_initials_fkey;
        ALTER TABLE queues ADD CONSTRAINT queues_doctor_initials_fkey
            FOREIGN KEY (doctor_initials) REFERENCES doctors(initials) ON UPDATE CASCADE;
    END IF;
END $$;

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS booked_by_patient_user_id BIGINT REFERENCES users(id);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS rescheduled_at TIMESTAMPTZ;
ALTER TABLE bookings ALTER COLUMN patient_id DROP NOT NULL;
CREATE INDEX IF NOT EXISTS idx_bookings_patient_owner ON bookings (booked_by_patient_user_id) WHERE is_deleted = FALSE;

CREATE TABLE IF NOT EXISTS queue_call_logs (
    id              BIGSERIAL PRIMARY KEY,
    queue_id        BIGINT      NOT NULL REFERENCES queues(id),
    call_number     INT         NOT NULL CHECK (call_number > 0),
    officer_user_id BIGINT      NOT NULL REFERENCES users(id),
    officer_name    VARCHAR(150) NOT NULL,
    called_at       TIMESTAMPTZ NOT NULL,
    UNIQUE (queue_id, call_number)
);
CREATE INDEX IF NOT EXISTS idx_queue_call_logs_time ON queue_call_logs (called_at DESC, id DESC);
ALTER TABLE queue_call_logs ADD COLUMN IF NOT EXISTS polyclinic_name_at_call VARCHAR(120);
ALTER TABLE queue_call_logs ADD COLUMN IF NOT EXISTS room_number_at_call VARCHAR(20);

-- Indexes untuk query operasional & soft-delete filtering
CREATE INDEX IF NOT EXISTS idx_users_active_lookup ON users (username, is_deleted, is_active);
CREATE INDEX IF NOT EXISTS idx_patients_nik_rm ON patients (nik, medical_record_no) WHERE is_deleted = FALSE;
CREATE INDEX IF NOT EXISTS idx_schedules_date ON schedules (practice_date, doctor_id, polyclinic_id) WHERE is_deleted = FALSE;
CREATE INDEX IF NOT EXISTS idx_bookings_code ON bookings (booking_code, schedule_id) WHERE is_deleted = FALSE;
CREATE INDEX IF NOT EXISTS idx_bookings_live_schedule ON bookings (schedule_id) WHERE NOT is_deleted AND booking_status <> 'CANCELLED';
CREATE INDEX IF NOT EXISTS idx_queues_schedule_status ON queues (schedule_id, queue_status, priority_level, queue_number) WHERE is_deleted = FALSE;

-- Kolom tambahan untuk sinkronisasi penuh dengan UI dashboard
ALTER TABLE polyclinics ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '';
ALTER TABLE polyclinics ADD COLUMN IF NOT EXISTS floor VARCHAR(50) NOT NULL DEFAULT 'Lantai 1';
ALTER TABLE polyclinics ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS polyclinic_id BIGINT REFERENCES polyclinics(id);
ALTER TABLE users ADD COLUMN IF NOT EXISTS counter_number VARCHAR(20)
    CHECK (counter_number IS NULL OR (counter_number IN ('Loket 1', 'Loket 2') AND role = 'PETUGAS_LOKET'));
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
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_active_counter ON users (counter_number)
    WHERE role = 'PETUGAS_LOKET' AND is_active AND NOT is_deleted AND counter_number IS NOT NULL;
UPDATE queues q
SET counter_number = COALESCE((
    SELECT MIN(u.counter_number) FROM users u WHERE u.role = 'PETUGAS_LOKET' AND u.is_active AND NOT u.is_deleted
), 'Loket 1')
FROM bookings b
WHERE q.booking_id = b.id AND q.queue_status = 'WAITING' AND b.booking_status = 'BOOKED'
  AND NOT q.is_deleted AND NOT b.is_deleted AND q.counter_number IS NULL;
ALTER TABLE doctors ADD COLUMN IF NOT EXISTS polyclinic_id BIGINT REFERENCES polyclinics(id);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS cancellation_reason TEXT;
ALTER TABLE queues ADD COLUMN IF NOT EXISTS call_count INT NOT NULL DEFAULT 0;
ALTER TABLE queues ADD COLUMN IF NOT EXISTS called_by_officer VARCHAR(150);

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

CREATE TABLE IF NOT EXISTS weekly_schedule_rules (
    source_schedule_id BIGINT PRIMARY KEY REFERENCES schedules(id),
    umum_total INT NOT NULL CHECK (umum_total >= 0),
    vip_total INT NOT NULL CHECK (vip_total >= 0)
);

ALTER TABLE schedules ADD COLUMN IF NOT EXISTS booking_closed BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE weekly_schedule_rules ADD COLUMN IF NOT EXISTS pattern_date DATE;
ALTER TABLE weekly_schedule_rules ADD COLUMN IF NOT EXISTS pattern_start TIME;
ALTER TABLE weekly_schedule_rules ADD COLUMN IF NOT EXISTS pattern_end TIME;
UPDATE weekly_schedule_rules r
SET pattern_date = s.practice_date, pattern_start = s.start_time, pattern_end = s.end_time
FROM schedules s WHERE s.id = r.source_schedule_id AND r.pattern_date IS NULL;
ALTER TABLE weekly_schedule_rules ALTER COLUMN pattern_date SET NOT NULL;
ALTER TABLE weekly_schedule_rules ALTER COLUMN pattern_start SET NOT NULL;
ALTER TABLE weekly_schedule_rules ALTER COLUMN pattern_end SET NOT NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_attribute WHERE attrelid = 'schedules'::regclass
          AND attname = 'weekly_generated' AND NOT attisdropped
    ) THEN
        ALTER TABLE schedules ADD COLUMN weekly_generated BOOLEAN NOT NULL DEFAULT FALSE;
        -- Only backfill dates created in the very same transaction as their weekly source.
        UPDATE schedules generated SET weekly_generated = TRUE
        FROM weekly_schedule_rules rule JOIN schedules source ON source.id = rule.source_schedule_id
        WHERE generated.doctor_id = source.doctor_id AND generated.polyclinic_id = source.polyclinic_id
          AND generated.practice_date > rule.pattern_date
          AND (generated.practice_date - rule.pattern_date) % 7 = 0
          AND generated.start_time = rule.pattern_start AND generated.created_at = source.created_at;
    END IF;
END $$;

-- Seed kategori pasien wajib (UMUM & VIP)
INSERT INTO patient_categories (uid, code, name, is_vip, description)
VALUES
    ('cat-umum-01', 'UMUM', 'Pasien Reguler UMUM', FALSE, 'Jalur pelayanan rawat jalan reguler'),
    ('cat-vip-01', 'VIP', 'Pasien Prioritas VIP', TRUE, 'Jalur pelayanan prioritas VIP')
ON CONFLICT (code) DO NOTHING;

COMMIT;
