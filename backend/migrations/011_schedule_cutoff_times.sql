ALTER TABLE schedules
    ADD COLUMN booking_cutoff_time TIME,
    ADD COLUMN checkin_cutoff_time TIME,
    ADD CONSTRAINT schedules_cutoff_times_valid CHECK (
        (booking_cutoff_time IS NULL AND checkin_cutoff_time IS NULL) OR
        (booking_cutoff_time IS NOT NULL AND checkin_cutoff_time IS NOT NULL AND
         booking_cutoff_time > TIME '00:00' AND booking_cutoff_time <= checkin_cutoff_time AND checkin_cutoff_time <= end_time)
    );

ALTER TABLE weekly_schedule_rules
    ADD COLUMN booking_cutoff_time TIME,
    ADD COLUMN checkin_cutoff_time TIME,
    ADD CONSTRAINT weekly_schedule_cutoff_times_valid CHECK (
        (booking_cutoff_time IS NULL AND checkin_cutoff_time IS NULL) OR
        (booking_cutoff_time IS NOT NULL AND checkin_cutoff_time IS NOT NULL AND
         booking_cutoff_time > TIME '00:00' AND booking_cutoff_time <= checkin_cutoff_time AND checkin_cutoff_time <= pattern_end)
    );
