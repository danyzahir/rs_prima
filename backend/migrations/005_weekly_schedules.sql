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
