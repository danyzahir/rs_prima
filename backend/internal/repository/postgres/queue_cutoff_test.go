package postgres

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"rs-prima-backend/migrations"
)

func TestScheduleCutoffValidation(t *testing.T) {
	for _, test := range []struct {
		booking, checkIn string
		valid            bool
	}{
		{"", "", true},
		{"11:00", "11:45", true},
		{"11:00", "11:00", true},
		{"11:00", "", false},
		{"12:00", "11:45", false},
		{"11:00", "12:01", false},
		{"00:00", "11:45", false},
	} {
		if err := validateScheduleCutoffs(test.booking, test.checkIn, "12:00"); (err == nil) != test.valid {
			t.Errorf("validate %q / %q: %v", test.booking, test.checkIn, err)
		}
	}
}

func TestSeparateScheduleCutoffs(t *testing.T) {
	dsn := os.Getenv("RS_PRIMA_TEST_DATABASE_DSN")
	if dsn == "" {
		t.Skip("set RS_PRIMA_TEST_DATABASE_DSN to test PostgreSQL cutoff times")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns = 1
	cfg.ConnConfig.RuntimeParams["search_path"] = "pg_temp,pg_catalog"
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	_, err = pool.Exec(ctx, `CREATE TEMP TABLE queue_cutoff_settings (
		singleton boolean PRIMARY KEY DEFAULT TRUE, minutes_before_end integer NOT NULL DEFAULT 27
	);
	INSERT INTO queue_cutoff_settings DEFAULT VALUES;
	CREATE TEMP TABLE schedules (
		id integer PRIMARY KEY, practice_date date NOT NULL, end_time time NOT NULL,
		booking_cutoff_time time, checkin_cutoff_time time
	);
	CREATE TEMP TABLE weekly_schedule_rules (
		id integer PRIMARY KEY, pattern_end time NOT NULL, booking_cutoff_time time, checkin_cutoff_time time
	);
	INSERT INTO schedules VALUES
		(1, DATE '2026-12-15', TIME '12:00', NULL, NULL),
		(2, DATE '2026-12-15', TIME '12:00', TIME '11:00', TIME '11:45');
	INSERT INTO weekly_schedule_rules VALUES
		(1, TIME '16:00', NULL, NULL),
		(2, TIME '16:00', TIME '15:00', TIME '15:45')`)
	if err != nil {
		t.Fatal(err)
	}
	migration, err := migrations.Files.ReadFile("012_move_cutoffs_into_schedules.sql")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, string(migration)); err != nil {
		t.Fatal(err)
	}
	var dropped bool
	if err := pool.QueryRow(ctx, "SELECT to_regclass('pg_temp.queue_cutoff_settings') IS NULL").Scan(&dropped); err != nil || !dropped {
		t.Fatalf("legacy settings table still exists: %v", err)
	}
	for _, test := range []struct {
		id                       int
		wantBooking, wantCheckIn string
	}{
		{1, "11:33", "11:33"},
		{2, "11:00", "11:45"},
	} {
		var booking, checkIn int64
		err = pool.QueryRow(ctx, `SELECT `+scheduleClosesAtMillis+`, `+checkInClosesAtMillis+`
			FROM schedules s WHERE id = $1`, test.id).Scan(&booking, &checkIn)
		if err != nil || time.UnixMilli(booking).In(wib).Format("15:04") != test.wantBooking ||
			time.UnixMilli(checkIn).In(wib).Format("15:04") != test.wantCheckIn {
			t.Fatalf("cutoffs = %d / %d, want %s / %s: %v", booking, checkIn, test.wantBooking, test.wantCheckIn, err)
		}
	}
	var migratedPatterns int
	err = pool.QueryRow(ctx, `SELECT COUNT(*) FROM weekly_schedule_rules
		WHERE (id, booking_cutoff_time, checkin_cutoff_time) IN
			((1, TIME '15:33', TIME '15:33'), (2, TIME '15:00', TIME '15:45'))`).Scan(&migratedPatterns)
	if err != nil || migratedPatterns != 2 {
		t.Fatalf("weekly cutoffs were not backfilled or preserved: %v", err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO schedules (id, practice_date, end_time)
		VALUES (3, DATE '2026-12-15', TIME '12:00')`); err == nil {
		t.Fatal("schedule accepted missing cutoff times after migration")
	}
}
