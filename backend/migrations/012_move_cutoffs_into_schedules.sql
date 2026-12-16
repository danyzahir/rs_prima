DO $$
DECLARE
    legacy_minutes integer;
    legacy_lead interval;
BEGIN
    SELECT minutes_before_end INTO STRICT legacy_minutes
    FROM queue_cutoff_settings WHERE singleton;
    legacy_lead := make_interval(mins => legacy_minutes);

    IF EXISTS (
        SELECT 1 FROM schedules WHERE booking_cutoff_time IS NULL
        AND end_time - TIME '00:00' <= legacy_lead
    ) OR EXISTS (
        SELECT 1 FROM weekly_schedule_rules WHERE booking_cutoff_time IS NULL
        AND pattern_end - TIME '00:00' <= legacy_lead
    ) THEN
        RAISE EXCEPTION 'Batas lama berada di tengah malam atau hari sebelumnya dan perlu ditinjau sebelum migrasi';
    END IF;

    UPDATE schedules
    SET booking_cutoff_time = CASE WHEN legacy_minutes = 0 THEN end_time ELSE end_time - legacy_lead END,
        checkin_cutoff_time = CASE WHEN legacy_minutes = 0 THEN end_time ELSE end_time - legacy_lead END
    WHERE booking_cutoff_time IS NULL;

    UPDATE weekly_schedule_rules
    SET booking_cutoff_time = CASE WHEN legacy_minutes = 0 THEN pattern_end ELSE pattern_end - legacy_lead END,
        checkin_cutoff_time = CASE WHEN legacy_minutes = 0 THEN pattern_end ELSE pattern_end - legacy_lead END
    WHERE booking_cutoff_time IS NULL;
END $$;

ALTER TABLE schedules
    ALTER COLUMN booking_cutoff_time SET NOT NULL,
    ALTER COLUMN checkin_cutoff_time SET NOT NULL;

ALTER TABLE weekly_schedule_rules
    ALTER COLUMN booking_cutoff_time SET NOT NULL,
    ALTER COLUMN checkin_cutoff_time SET NOT NULL;

DROP TABLE queue_cutoff_settings;
