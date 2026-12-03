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
    doctor_initials       VARCHAR(10) NOT NULL REFERENCES doctors(initials),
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

-- Indexes untuk query operasional & soft-delete filtering
CREATE INDEX IF NOT EXISTS idx_users_active_lookup ON users (username, is_deleted, is_active);
CREATE INDEX IF NOT EXISTS idx_patients_nik_rm ON patients (nik, medical_record_no) WHERE is_deleted = FALSE;
CREATE INDEX IF NOT EXISTS idx_schedules_date ON schedules (practice_date, doctor_id, polyclinic_id) WHERE is_deleted = FALSE;
CREATE INDEX IF NOT EXISTS idx_bookings_code ON bookings (booking_code, schedule_id) WHERE is_deleted = FALSE;
CREATE INDEX IF NOT EXISTS idx_queues_schedule_status ON queues (schedule_id, queue_status, priority_level, queue_number) WHERE is_deleted = FALSE;

-- Kolom tambahan untuk sinkronisasi penuh dengan UI dashboard
ALTER TABLE polyclinics ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '';
ALTER TABLE polyclinics ADD COLUMN IF NOT EXISTS floor VARCHAR(50) NOT NULL DEFAULT 'Lantai 1';
ALTER TABLE polyclinics ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE doctors ADD COLUMN IF NOT EXISTS polyclinic_id BIGINT REFERENCES polyclinics(id);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS cancellation_reason TEXT;
ALTER TABLE queues ADD COLUMN IF NOT EXISTS call_count INT NOT NULL DEFAULT 0;
ALTER TABLE queues ADD COLUMN IF NOT EXISTS called_by_officer VARCHAR(150);

-- Seed kategori pasien wajib (UMUM & VIP)
INSERT INTO patient_categories (uid, code, name, is_vip, description)
VALUES
    ('cat-umum-01', 'UMUM', 'Pasien Reguler UMUM', FALSE, 'Jalur pelayanan rawat jalan reguler'),
    ('cat-vip-01', 'VIP', 'Pasien Prioritas VIP', TRUE, 'Jalur pelayanan prioritas VIP')
ON CONFLICT (code) DO NOTHING;

COMMIT;
