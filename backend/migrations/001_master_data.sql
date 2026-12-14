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

-- Seed kategori pasien wajib (UMUM & VIP)
INSERT INTO patient_categories (uid, code, name, is_vip, description)
VALUES
    ('cat-umum-01', 'UMUM', 'Pasien Reguler UMUM', FALSE, 'Jalur pelayanan rawat jalan reguler'),
    ('cat-vip-01', 'VIP', 'Pasien Prioritas VIP', TRUE, 'Jalur pelayanan prioritas VIP')
ON CONFLICT (code) DO NOTHING;
