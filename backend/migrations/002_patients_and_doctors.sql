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
