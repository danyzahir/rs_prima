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

ALTER TABLE doctors ADD COLUMN IF NOT EXISTS polyclinic_id BIGINT REFERENCES polyclinics(id);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS cancellation_reason TEXT;
ALTER TABLE queues ADD COLUMN IF NOT EXISTS call_count INT NOT NULL DEFAULT 0;
ALTER TABLE queues ADD COLUMN IF NOT EXISTS called_by_officer VARCHAR(150);
