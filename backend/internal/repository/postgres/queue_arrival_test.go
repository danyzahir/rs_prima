package postgres

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
)

func TestCheckInOpeningByCategory(t *testing.T) {
	dsn := os.Getenv("RS_PRIMA_TEST_DATABASE_DSN")
	if dsn == "" {
		t.Skip("set RS_PRIMA_TEST_DATABASE_DSN to test arrival times in PostgreSQL")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	conn, err := pgx.Connect(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close(ctx)

	for _, tc := range []struct{ start, end, cutoff, vip, umum string }{
		{"08:00", "12:00", "11:33", "08:00", "09:30"},
		{"13:00", "16:00", "15:45", "13:00", "14:30"},
		{"16:30", "20:00", "19:45", "16:30", "18:00"},
		{"08:00", "12:00", "09:15", "07:30", "09:00"},
		{"08:00", "09:00", "07:55", "06:10", "07:40"},
	} {
		for _, category := range []string{"VIP", "UMUM"} {
			var opens int64
			err := conn.QueryRow(ctx, `SELECT `+checkInOpensAtMillis("$1::text")+`
				FROM (SELECT DATE '2026-12-17' AS practice_date,
				      $2::time AS start_time, $3::time AS end_time, $4::time AS checkin_cutoff_time) AS s`,
				category, tc.start, tc.end, tc.cutoff).Scan(&opens)
			want := tc.umum
			if category == "VIP" {
				want = tc.vip
			}
			if got := time.UnixMilli(opens).In(wib).Format("15:04"); err != nil || got != want {
				t.Fatalf("%s session %s–%s cutoff %s: got %s, want %s (%v)", category, tc.start, tc.end, tc.cutoff, got, want, err)
			}
		}
	}
}
