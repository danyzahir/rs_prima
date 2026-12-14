CREATE TABLE IF NOT EXISTS queue_call_logs (
    id              BIGSERIAL PRIMARY KEY,
    queue_id        BIGINT      NOT NULL REFERENCES queues(id),
    call_number     INT         NOT NULL CHECK (call_number > 0),
    officer_user_id BIGINT      NOT NULL REFERENCES users(id),
    officer_name    VARCHAR(150) NOT NULL,
    called_at       TIMESTAMPTZ NOT NULL,
    UNIQUE (queue_id, call_number)
);

ALTER TABLE queue_call_logs ADD COLUMN IF NOT EXISTS polyclinic_name_at_call VARCHAR(120);
ALTER TABLE queue_call_logs ADD COLUMN IF NOT EXISTS room_number_at_call VARCHAR(20);
