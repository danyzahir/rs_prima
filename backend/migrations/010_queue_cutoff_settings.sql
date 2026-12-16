CREATE TABLE queue_cutoff_settings (
    singleton boolean PRIMARY KEY DEFAULT TRUE CHECK (singleton),
    minutes_before_end integer NOT NULL DEFAULT 30 CHECK (minutes_before_end BETWEEN 0 AND 1440)
);

INSERT INTO queue_cutoff_settings DEFAULT VALUES;
