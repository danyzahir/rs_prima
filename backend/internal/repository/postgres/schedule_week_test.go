package postgres

import (
	"context"
	"errors"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"rs-prima-backend/internal/domain"
	"rs-prima-backend/migrations"
)

func TestRepeatScheduleWeek(t *testing.T) {
	dsn := os.Getenv("RS_PRIMA_TEST_DATABASE_DSN")
	if dsn == "" {
		t.Skip("requires an empty, isolated test database")
	}
	ctx := context.Background()
	pool, err := NewPool(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	var database string
	if err = pool.QueryRow(ctx, "SELECT current_database()").Scan(&database); err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(database, "rs_prima_week_test_") {
		t.Fatal("requires a disposable rs_prima_week_test_ database")
	}
	if err = RunMigrations(ctx, pool, migrations.Files); err != nil {
		t.Fatal(err)
	}
	start := time.Date(2026, 12, 28, 0, 0, 0, 0, time.UTC)
	for day := 0; day < 7; day++ {
		key := uuid.NewString()
		var userID, poliID, doctorID, scheduleID int64
		if err = pool.QueryRow(ctx, `INSERT INTO users(uid,username,password,full_name,role) VALUES($1,$1,'test-only','Test Doctor','DOKTER') RETURNING id`, key).Scan(&userID); err != nil {
			t.Fatal(err)
		}
		if err = pool.QueryRow(ctx, `INSERT INTO polyclinics(uid,code,name,room_number) VALUES($1,$2,$1,'101') RETURNING id`, key, key[:8]).Scan(&poliID); err != nil {
			t.Fatal(err)
		}
		if err = pool.QueryRow(ctx, `INSERT INTO doctors(uid,user_id,initials,full_name,specialization,polyclinic_id) VALUES($1,$2,$3,'Test Doctor','Test',$4) RETURNING id`, key, userID, key[:8], poliID).Scan(&doctorID); err != nil {
			t.Fatal(err)
		}
		if err = pool.QueryRow(ctx, `INSERT INTO schedules(uid,doctor_id,polyclinic_id,practice_date,start_time,end_time,booking_cutoff_time,checkin_cutoff_time)
			VALUES($1,$2,$3,$4::date,'08:00','12:00','11:00','11:45') RETURNING id`, key, doctorID, poliID, start.AddDate(0, 0, day).Format(time.DateOnly)).Scan(&scheduleID); err != nil {
			t.Fatal(err)
		}
		if _, err = pool.Exec(ctx, `INSERT INTO schedule_quotas(uid,schedule_id,category_id,patient_type,total_quota,booked_count,remaining_quota) SELECT $1||code,$2,id,code,CASE code WHEN 'UMUM' THEN 20 ELSE 5 END,1,CASE code WHEN 'UMUM' THEN 19 ELSE 4 END FROM patient_categories WHERE code IN ('UMUM','VIP')`, key, scheduleID); err != nil {
			t.Fatal(err)
		}
	}
	repo := NewAdminRepository(pool, nil)
	sunday := AdminScheduleDTO{PracticeDate: "2027-01-03"}
	if _, err = repo.CreateSchedule(ctx, sunday); !errors.Is(err, errSundayPractice) {
		t.Fatalf("single Sunday schedule: %v", err)
	}
	if _, err = repo.CreateScheduleRange(ctx, sunday, sunday.PracticeDate); !errors.Is(err, errSundayPractice) {
		t.Fatalf("Sunday-only range: %v", err)
	}
	if _, err = repo.UpdateSchedule(ctx, "unused", sunday); !errors.Is(err, errSundayPractice) {
		t.Fatalf("schedule moved to Sunday: %v", err)
	}
	if _, err = repo.RepeatScheduleWeek(ctx, "invalid"); err == nil {
		t.Fatal("invalid date accepted")
	}
	if _, err = repo.RepeatScheduleWeek(ctx, "2025-01-01"); err == nil {
		t.Fatal("empty week accepted")
	}
	added, err := repo.RepeatScheduleWeek(ctx, "2026-12-28")
	if err != nil {
		t.Fatal(err)
	}
	if len(added) != 6 {
		t.Fatalf("want 6 slots and Sunday off, got %d", len(added))
	}
	dates := map[string]bool{}
	for _, s := range added {
		if s.UMUMBooked != 0 || s.VIPBooked != 0 || s.UMUMTotal != 20 || s.VIPTotal != 5 || s.TimeRange != "08:00 - 12:00 WIB" {
			t.Fatalf("incorrect copied slot: %+v", s)
		}
		if s.BookingCutoffTime != "11:00" || s.CheckInCutoffTime != "11:45" {
			t.Fatalf("copy lost cutoff times: %+v", s)
		}
		dates[s.PracticeDate] = true
	}
	for day := 7; day < 13; day++ {
		if !dates[start.AddDate(0, 0, day).Format(time.DateOnly)] {
			t.Fatal("practice weekday changed")
		}
	}
	// A retry must preserve target bookings and quota edits.
	if _, err = pool.Exec(ctx, `UPDATE schedule_quotas q SET booked_count=1,remaining_quota=total_quota-1 FROM schedules s WHERE s.id=q.schedule_id AND s.uid=$1`, added[0].ID); err != nil {
		t.Fatal(err)
	}
	again, err := repo.RepeatScheduleWeek(ctx, "2026-12-28")
	if err != nil || len(again) != 0 {
		t.Fatalf("retry duplicated slots: %v / %d", err, len(again))
	}
	var booked int
	if err = pool.QueryRow(ctx, `SELECT SUM(q.booked_count) FROM schedule_quotas q JOIN schedules s ON s.id=q.schedule_id WHERE s.uid=$1`, added[0].ID).Scan(&booked); err != nil || booked != 2 {
		t.Fatalf("existing quotas changed: %d / %v", booked, err)
	}
	var wg sync.WaitGroup
	counts := make(chan int, 2)
	for i := 0; i < 2; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			items, e := repo.RepeatScheduleWeek(ctx, "2027-01-04")
			if e != nil {
				t.Error(e)
				return
			}
			counts <- len(items)
		}()
	}
	wg.Wait()
	close(counts)
	total := 0
	for n := range counts {
		total += n
	}
	if total != 6 {
		t.Fatalf("concurrent copies produced %d slots instead of 6", total)
	}
	var targetCount int
	if err = pool.QueryRow(ctx, `SELECT COUNT(*) FROM schedules WHERE practice_date BETWEEN '2027-01-11' AND '2027-01-17'`).Scan(&targetCount); err != nil || targetCount != 6 {
		t.Fatalf("wrong target week: %d / %v", targetCount, err)
	}

	t.Run("nonconsecutive selected dates", func(t *testing.T) {
		req := added[0]
		selected, err := repo.SaveScheduleDates(ctx, "", req, []string{"2027-02-01", "2027-02-03", "03/02/2027"})
		if err != nil || len(selected) != 2 {
			t.Fatalf("want two distinct dates, got %d / %v", len(selected), err)
		}
		if selected[0].PracticeDate != "2027-02-01" || selected[1].PracticeDate != "2027-02-03" || selected[0].UMUMBooked != 0 {
			t.Fatalf("unexpected saved schedules: %+v", selected)
		}
		more, err := repo.SaveScheduleDates(ctx, selected[0].ID, req, []string{"2027-02-01", "2027-03-01"})
		if err != nil || len(more) != 2 || more[0].ID != selected[0].ID || more[1].PracticeDate != "2027-03-01" {
			t.Fatalf("edit and extend: %+v / %v", more, err)
		}
		if _, err = repo.SaveScheduleDates(ctx, "", req, []string{"2027-02-04", "2027-02-07"}); !errors.Is(err, errSundayPractice) {
			t.Fatalf("mixed Sunday selection: %v", err)
		}
		if _, err = repo.SaveScheduleDates(ctx, selected[0].ID, req, []string{"2027-02-02", "2027-02-03"}); err == nil {
			t.Fatal("duplicate date should raise a conflict")
		}
		var original string
		if err = pool.QueryRow(ctx, `SELECT practice_date::text FROM schedules WHERE uid=$1`, selected[0].ID).Scan(&original); err != nil || original != "2027-02-01" {
			t.Fatalf("conflict partially moved schedule: %s / %v", original, err)
		}
	})

	t.Run("omitted date with bookings stays unchanged", func(t *testing.T) {
		req := added[2]
		if _, err := pool.Exec(ctx, `
			INSERT INTO bookings(uid,booking_code,schedule_id,quota_id,registered_by_user_id,patient_type)
			SELECT 'fixture-booked-date','fixture-booked-date',s.id,q.id,d.user_id,'UMUM'
			FROM schedules s JOIN doctors d ON d.id=s.doctor_id
			JOIN schedule_quotas q ON q.schedule_id=s.id AND q.patient_type='UMUM'
			WHERE s.uid=$1`, req.ID); err != nil {
			t.Fatal(err)
		}
		req.UMUMTotal = 30
		req.RepeatWeekly = true
		dates := []string{"2090-02-06", "2090-02-08", "2090-02-09"}
		saved, err := repo.SaveScheduleDates(ctx, req.ID, req, dates)
		if err != nil || len(saved) != len(dates) {
			t.Fatalf("expected additions beside booked slot: %+v / %v", saved, err)
		}
		for i, item := range saved {
			if item.ID == req.ID || item.PracticeDate != dates[i] || item.UMUMBooked != 0 {
				t.Fatalf("unexpected additional schedule: %+v", item)
			}
		}
		var original string
		var originalQuota int
		var recurring bool
		err = pool.QueryRow(ctx, `
			SELECT s.practice_date::text, q.total_quota, r.source_schedule_id IS NOT NULL
			FROM bookings b JOIN schedules s ON s.id=b.schedule_id JOIN schedule_quotas q ON q.id=b.quota_id
			LEFT JOIN weekly_schedule_rules r ON r.source_schedule_id=s.id WHERE b.uid='fixture-booked-date'`,
		).Scan(&original, &originalQuota, &recurring)
		if err != nil || original != req.PracticeDate || originalQuota != 20 || recurring {
			t.Fatalf("original booked slot changed: date=%s quota=%d recurring=%v / %v", original, originalQuota, recurring, err)
		}
	})

	t.Run("weekly rules roll forward with fresh quotas", func(t *testing.T) {
		req := added[1]
		req.RepeatWeekly = true
		dates := []string{"2090-02-06", "2090-02-08"}
		sources, err := repo.SaveScheduleDates(ctx, "", req, dates)
		if err != nil {
			t.Fatal(err)
		}
		var doctorID int64
		if err := pool.QueryRow(ctx, `SELECT doctor_id FROM schedules WHERE uid=$1`, sources[0].ID).Scan(&doctorID); err != nil {
			t.Fatal(err)
		}
		// Releasing VIP on the source date must not change the rule's weekly quota.
		if _, err := repo.ReleaseVIPQuota(ctx, sources[0].ID); err != nil {
			t.Fatal(err)
		}
		for i := 0; i < 2; i++ {
			tx, err := pool.Begin(ctx)
			if err != nil {
				t.Fatal(err)
			}
			if err = fillWeeklySlots(ctx, tx, "2090-02-20", []int64{doctorID}); err != nil {
				_ = tx.Rollback(ctx)
				t.Fatal(err)
			}
			if err = tx.Commit(ctx); err != nil {
				t.Fatal(err)
			}
		}
		var quotaCount, wrongQuotaCount int
		err = pool.QueryRow(ctx, `
			SELECT COUNT(*), COUNT(*) FILTER (WHERE q.booked_count<>0 OR q.remaining_quota<>q.total_quota
				OR q.total_quota<>CASE q.patient_type WHEN 'UMUM' THEN 20 ELSE 5 END)
			FROM schedule_quotas q JOIN schedules s ON s.id=q.schedule_id
			WHERE s.doctor_id=$1 AND s.practice_date BETWEEN '2090-02-13' AND '2090-03-05'`, doctorID,
		).Scan(&quotaCount, &wrongQuotaCount)
		if err != nil || quotaCount != 12 || wrongQuotaCount != 0 {
			t.Fatalf("expected six distinct recurring sessions with fresh quotas: %d / %d / %v", quotaCount, wrongQuotaCount, err)
		}
	})

	t.Run("weekly pattern upserts weekdays and marks future weeks recurring", func(t *testing.T) {
		docInitials := added[0].DoctorInitials
		manualSlot, err := repo.CreateSchedule(ctx, AdminScheduleDTO{
			DoctorInitials: docInitials, PracticeDate: "2091-01-16", SessionName: "PAGI",
			TimeRange: "08:00 - 12:00", UMUMTotal: 17, VIPTotal: 2, IsActive: true,
		})
		if err != nil {
			t.Fatal(err)
		}
		saved, err := repo.SaveWeeklyPattern(ctx, WeeklyPatternRequest{
			DoctorInitials: docInitials,
			SessionName:    "PAGI",
			TimeRange:      "08:00 - 12:00",
			WeekStart:      "2091-01-01", // Monday 2091-01-01
			Weekdays:       []int{2, 3, 5, 6},
			UMUMTotal:      27,
			VIPTotal:       2,
			RepeatWeekly:   true,
		})
		if err != nil || len(saved) != 4 {
			t.Fatalf("expected 4 weekdays saved, got %d / %v", len(saved), err)
		}
		if _, err := repo.SaveWeeklyPattern(ctx, WeeklyPatternRequest{
			DoctorInitials: docInitials,
			SessionName:    "PAGI",
			TimeRange:      "08:00 - 12:00",
			WeekStart:      "2091-01-01",
			Weekdays:       []int{1, 2}, // Monday is new, Tuesday conflicts.
			UMUMTotal:      99,
			VIPTotal:       9,
		}); !errors.Is(err, ErrScheduleConflict) {
			t.Fatalf("expected conflict when adding an existing slot: %v", err)
		}
		var mondayCount, tuesdayQuota int
		if err = pool.QueryRow(ctx, `
			SELECT COUNT(*) FILTER(WHERE s.practice_date='2091-01-01'),
			       COALESCE(MAX(q.total_quota) FILTER(WHERE s.practice_date='2091-01-02'),0)
			FROM schedules s JOIN doctors d ON d.id=s.doctor_id JOIN schedule_quotas q ON q.schedule_id=s.id
			WHERE NOT s.is_deleted AND d.initials=$1 AND q.patient_type='UMUM'`, docInitials,
		).Scan(&mondayCount, &tuesdayQuota); err != nil || mondayCount != 0 || tuesdayQuota != 27 {
			t.Fatalf("conflict modified schedules: Monday=%d Tuesday quota=%d / %v", mondayCount, tuesdayQuota, err)
		}
		// Re-saving same week with updated weekdays (drop Saturday, add Thursday) must upsert without conflict.
		updated, err := repo.SaveWeeklyPattern(ctx, WeeklyPatternRequest{
			DoctorInitials:    docInitials,
			SessionName:       "PAGI",
			TimeRange:         "08:00 - 12:00",
			BookingCutoffTime: "10:30",
			CheckInCutoffTime: "11:45",
			WeekStart:         "2091-01-01",
			Weekdays:          []int{2, 3, 4, 5},
			UMUMTotal:         30,
			VIPTotal:          4,
			RepeatWeekly:      true,
			ReplaceExisting:   true,
		})
		if err != nil || len(updated) != 4 {
			t.Fatalf("expected 4 upserted weekdays, got %d / %v", len(updated), err)
		}
		all, err := repo.ListSchedules(ctx, false)
		if err != nil {
			t.Fatal(err)
		}
		var nextWeekTue *AdminScheduleDTO
		for i := range all {
			if all[i].DoctorInitials == docInitials && all[i].PracticeDate == "2091-01-09" {
				nextWeekTue = &all[i]
			}
			if all[i].DoctorInitials == docInitials && all[i].PracticeDate == "2091-01-06" {
				t.Fatalf("unchecked Saturday should have been removed: %+v", all[i])
			}
		}
		if nextWeekTue == nil || !nextWeekTue.RepeatWeekly || nextWeekTue.UMUMTotal != 30 || nextWeekTue.VIPTotal != 4 {
			t.Fatalf("expected next week Tuesday to carry RepeatWeekly=true and updated quotas: %+v", nextWeekTue)
		}
		if time.UnixMilli(nextWeekTue.BookingClosesAt).In(wib).Format("15:04") != "10:30" ||
			time.UnixMilli(nextWeekTue.CheckInClosesAt).In(wib).Format("15:04") != "11:45" {
			t.Fatalf("weekly cutoff times were not updated: %+v", nextWeekTue)
		}
		oneDate := updated[0]
		oneDate.UMUMTotal = 42
		oneDate.BookingCutoffTime = "10:15"
		oneDate.CheckInCutoffTime = "11:20"
		if _, err := repo.SaveScheduleDates(ctx, oneDate.ID, oneDate, []string{oneDate.PracticeDate}); err != nil {
			t.Fatal(err)
		}
		var patternQuota int
		if err := pool.QueryRow(ctx, `SELECT r.umum_total FROM weekly_schedule_rules r
			JOIN schedules s ON s.id = r.source_schedule_id WHERE s.uid = $1`, oneDate.ID).Scan(&patternQuota); err != nil || patternQuota != 30 {
			t.Fatalf("single-date edit modified the weekly quota: %d / %v", patternQuota, err)
		}
		var writtenBooking, writtenCheckIn, patternBooking, patternCheckIn string
		if err := pool.QueryRow(ctx, `SELECT TO_CHAR(s.booking_cutoff_time,'HH24:MI'), TO_CHAR(s.checkin_cutoff_time,'HH24:MI'),
			TO_CHAR(r.booking_cutoff_time,'HH24:MI'), TO_CHAR(r.checkin_cutoff_time,'HH24:MI')
			FROM schedules s JOIN weekly_schedule_rules r ON s.id=r.source_schedule_id WHERE s.uid=$1`, oneDate.ID).
			Scan(&writtenBooking, &writtenCheckIn, &patternBooking, &patternCheckIn); err != nil ||
			writtenBooking != "10:15" || writtenCheckIn != "11:20" || patternBooking != "10:30" || patternCheckIn != "11:45" {
			t.Fatalf("single-date edit changed the pattern or failed to save: %s %s / %s %s: %v", writtenBooking, writtenCheckIn, patternBooking, patternCheckIn, err)
		}
		if _, err := pool.Exec(ctx, `INSERT INTO bookings(uid, booking_code, schedule_id, quota_id, registered_by_user_id, patient_type)
			SELECT 'booked-before-pausing', 'booked-before-pausing', s.id, q.id, d.user_id, 'UMUM'
			FROM schedules s JOIN doctors d ON d.id = s.doctor_id
			JOIN schedule_quotas q ON q.schedule_id = s.id AND q.patient_type = 'UMUM' WHERE s.uid = $1`, nextWeekTue.ID); err != nil {
			t.Fatal(err)
		}
		if _, err := repo.SaveWeeklyPattern(ctx, WeeklyPatternRequest{
			DoctorInitials: docInitials, SessionName: "PAGI", TimeRange: "08:00 - 12:00", WeekStart: "2091-01-01",
			Weekdays: []int{2, 3, 4, 5}, UMUMTotal: 30, VIPTotal: 4, ReplaceExisting: true,
		}); err != nil {
			t.Fatal(err)
		}
		bookable, err := repo.ListSchedules(ctx, true)
		if err != nil {
			t.Fatal(err)
		}
		for _, item := range bookable {
			if item.ID == nextWeekTue.ID {
				t.Fatal("previously generated date is still open for new bookings")
			}
		}
		manualIsOpen := false
		for _, item := range bookable {
			if item.ID == manualSlot.ID {
				manualIsOpen = item.UMUMTotal == 17 && item.VIPTotal == 2 && !item.RepeatWeekly
			}
		}
		if !manualIsOpen {
			t.Fatal("weekly changes affected a standalone appointment date")
		}
		var active, closed bool
		var status string
		if err := pool.QueryRow(ctx, `SELECT s.is_active, s.booking_closed, b.booking_status
			FROM bookings b JOIN schedules s ON s.id = b.schedule_id WHERE b.uid = 'booked-before-pausing'`,
		).Scan(&active, &closed, &status); err != nil || !active || !closed || status != "BOOKED" {
			t.Fatalf("pausing the weekly pattern changed an issued ticket: %v / %v / %s / %v", active, closed, status, err)
		}
	})

	t.Run("last active admin survives concurrent status and role changes", func(t *testing.T) {
		if _, err := pool.Exec(ctx, `INSERT INTO users (uid, username, password, full_name, role) VALUES
			('test-admin-one', 'test-admin-one', 'test-only', 'First Admin', 'ADMIN'),
			('test-admin-two', 'test-admin-two', 'test-only', 'Second Admin', 'ADMIN')`); err != nil {
			t.Fatal(err)
		}
		results := make(chan error, 2)
		go func() {
			_, _, err := repo.ToggleUserStatus(ctx, "test-admin-one")
			results <- err
		}()
		go func() {
			_, err := repo.UpdateUser(ctx, "test-admin-two", AdminUserDTO{
				Username: "test-admin-two", FullName: "Second Admin", Role: domain.RoleDokter, IsActive: true,
			})
			results <- err
		}()
		blocked := 0
		for range 2 {
			if err := <-results; errors.Is(err, ErrLastActiveAdmin) {
				blocked++
			} else if err != nil {
				t.Error(err)
			}
		}
		var active int
		if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM users WHERE role = 'ADMIN' AND is_active AND NOT is_deleted`).Scan(&active); err != nil || active != 1 || blocked != 1 {
			t.Fatalf("expected one active admin and one rejected change, got %d / %d / %v", active, blocked, err)
		}
	})
}
