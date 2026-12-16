// seed-week adds seven example weekly slots without replacing existing records.
package main

import (
	"context"
	"crypto/rand"
	"errors"
	"flag"
	"fmt"
	"os"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"rs-prima-backend/internal/config"
	"rs-prima-backend/internal/domain"
	"rs-prima-backend/internal/pkg/security"
)

type doctor struct {
	initials, name, specialty, poliCode, poliName, room, start, end string
	umum, vip                                                       int
}

var doctors = []doctor{
	{"DZ", "dr.Dany Zahir.Sp.PD", "Saraf", "POLI-SF", "Poli saraf", "Ruang 106 (Lt.1)", "08:00", "12:00", 35, 0},
	{"BD", "dr. Budi Santosor, Sp.PD", "Penyakit Dalam", "POLI-", "Poli penyakit dalam", "Ruang 106 (Lt.1)", "08:00", "12:00", 27, 2},
	{"AN", "dr. Andi Nugraha, Sp.A", "Anak", "POLI-ANK", "Poli anak", "Ruang 107 (Lt.1)", "08:00", "12:00", 25, 10},
	{"MR", "dr. Maya Rahma, Sp.JP", "Jantung", "POLI-JTG", "Poli jantung", "Ruang 108 (Lt.1)", "13:00", "16:00", 25, 10},
	{"RA", "dr. Rina Anggraini, Sp.M", "Mata", "POLI-MTA", "Poli mata", "Ruang 109 (Lt.1)", "13:00", "16:00", 25, 10},
	{"FP", "dr. Fajar Pratama, Sp.THT-KL", "THT", "POLI-THT", "Poli THT", "Ruang 110 (Lt.1)", "16:30", "20:00", 25, 10},
	{"SL", "dr. Sari Lestari, Sp.DV", "Kulit dan Kelamin", "POLI-KK", "Poli kulit dan kelamin", "Ruang 111 (Lt.1)", "16:30", "20:00", 25, 10},
}

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run() error {
	jakarta, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		return err
	}
	today := time.Now().In(jakarta)
	monday := today.AddDate(0, 0, -((int(today.Weekday()) + 6) % 7))
	startFlag := flag.String("start", monday.Format(time.DateOnly), "First practice date (YYYY-MM-DD)")
	flag.Parse()
	start, err := time.Parse(time.DateOnly, *startFlag)
	if err != nil {
		return fmt.Errorf("tanggal mulai harus YYYY-MM-DD")
	}
	if start.Weekday() != time.Monday {
		return fmt.Errorf("tanggal mulai harus hari Senin")
	}
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	conn, err := pgx.Connect(ctx, cfg.PostgresDSN())
	if err != nil {
		return fmt.Errorf("tidak dapat terhubung ke database RS Prima")
	}
	defer conn.Close(context.Background())
	tx, err := conn.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(context.Background())
	// Keep the existence checks and inserts atomic, including simultaneous seed runs.
	if _, err = tx.Exec(ctx, `LOCK TABLE users, polyclinics, doctors, schedules, schedule_quotas IN SHARE ROW EXCLUSIVE MODE`); err != nil {
		return err
	}
	var beforeBookings int
	if err = tx.QueryRow(ctx, `SELECT COUNT(*) FROM bookings`).Scan(&beforeBookings); err != nil {
		return err
	}
	var umumCategory, vipCategory int64
	if err = tx.QueryRow(ctx, `SELECT u.id, v.id FROM patient_categories u CROSS JOIN patient_categories v WHERE u.code='UMUM' AND v.code='VIP' AND NOT u.is_deleted AND NOT v.is_deleted`).Scan(&umumCategory, &vipCategory); err != nil {
		return err
	}
	addedDoctors, addedSchedules := 0, 0
	var doctorIDs []int64
	for day, d := range doctors {
		var poliID int64
		err = tx.QueryRow(ctx, `SELECT id FROM polyclinics WHERE code=$1 AND is_active AND NOT is_deleted`, d.poliCode).Scan(&poliID)
		if errors.Is(err, pgx.ErrNoRows) {
			err = tx.QueryRow(ctx, `INSERT INTO polyclinics(uid,code,name,room_number,description,floor) VALUES($1,$2,$3,$4,'Data contoh jadwal praktik','Lantai 1') RETURNING id`, uuid.NewString(), d.poliCode, d.poliName, d.room).Scan(&poliID)
		}
		if err != nil {
			return fmt.Errorf("poliklinik %s: %w", d.poliCode, err)
		}
		var doctorID int64
		err = tx.QueryRow(ctx, `SELECT id FROM doctors WHERE initials=$1 AND polyclinic_id=$2 AND is_active AND NOT is_deleted`, d.initials, poliID).Scan(&doctorID)
		if errors.Is(err, pgx.ErrNoRows) {
			// Example doctor accounts cannot sign in until an administrator sets them up.
			hash, hashErr := security.NewBcryptHasher().Hash(rand.Text())
			if hashErr != nil {
				return hashErr
			}
			var userID int64
			err = tx.QueryRow(ctx, `INSERT INTO users(uid,username,password,full_name,role,is_active,polyclinic_id) VALUES($1,$2,$3,$4,'DOKTER',FALSE,$5) RETURNING id`, uuid.NewString(), "contoh.dr."+d.initials, hash, d.name, poliID).Scan(&userID)
			if err != nil {
				return err
			}
			err = tx.QueryRow(ctx, `INSERT INTO doctors(uid,user_id,initials,full_name,specialization,polyclinic_id) VALUES($1,$2,$3,$4,$5,$6) RETURNING id`, uuid.NewString(), userID, d.initials, d.name, d.specialty, poliID).Scan(&doctorID)
			addedDoctors++
		}
		if err != nil {
			return fmt.Errorf("dokter %s: %w", d.initials, err)
		}
		doctorIDs = append(doctorIDs, doctorID)
		{
			date := start.AddDate(0, 0, min(day, 5)).Format(time.DateOnly)
			var scheduleID int64
			err = tx.QueryRow(ctx, `SELECT id FROM schedules WHERE doctor_id=$1 AND practice_date=$2::date AND start_time=$3::time AND NOT is_deleted`, doctorID, date, d.start).Scan(&scheduleID)
			if errors.Is(err, pgx.ErrNoRows) {
				bookingCutoff, checkInCutoff, cutoffErr := domain.DefaultScheduleCutoffs(d.end)
				if cutoffErr != nil {
					return cutoffErr
				}
				err = tx.QueryRow(ctx, `
					INSERT INTO schedules(uid,doctor_id,polyclinic_id,practice_date,start_time,end_time,booking_cutoff_time,checkin_cutoff_time)
					VALUES($1,$2,$3,$4::date,$5::time,$6::time,$7::time,$8::time) RETURNING id`,
					uuid.NewString(), doctorID, poliID, date, d.start, d.end, bookingCutoff, checkInCutoff).Scan(&scheduleID)
				if err != nil {
					return err
				}
				addedSchedules++
			}
			if err != nil {
				return err
			}
			if _, err = tx.Exec(ctx, `INSERT INTO schedule_quotas(uid,schedule_id,category_id,patient_type,total_quota,remaining_quota) VALUES($1,$2,$3,'UMUM',$4,$4),($5,$2,$6,'VIP',$7,$7) ON CONFLICT(schedule_id,patient_type) DO NOTHING`, uuid.NewString(), scheduleID, umumCategory, d.umum, uuid.NewString(), vipCategory, d.vip); err != nil {
				return err
			}
		}
	}
	var sessions, days, polis, quotaRows, invalidQuotas, afterBookings int
	if err = tx.QueryRow(ctx, `SELECT COUNT(*),COUNT(DISTINCT practice_date),COUNT(DISTINCT polyclinic_id) FROM schedules WHERE doctor_id=ANY($1) AND practice_date BETWEEN $2::date AND $2::date+6 AND is_active AND NOT is_deleted`, doctorIDs, *startFlag).Scan(&sessions, &days, &polis); err != nil {
		return err
	}
	if err = tx.QueryRow(ctx, `SELECT COUNT(*),COUNT(*) FILTER(WHERE q.remaining_quota<>q.total_quota-q.booked_count OR NOT q.is_active OR q.is_deleted) FROM schedule_quotas q JOIN schedules s ON s.id=q.schedule_id WHERE s.doctor_id=ANY($1) AND s.practice_date BETWEEN $2::date AND $2::date+6 AND s.is_active AND NOT s.is_deleted`, doctorIDs, *startFlag).Scan(&quotaRows, &invalidQuotas); err != nil {
		return err
	}
	if err = tx.QueryRow(ctx, `SELECT COUNT(*) FROM bookings`).Scan(&afterBookings); err != nil {
		return err
	}
	if sessions != 7 || days != 6 || polis != 7 || quotaRows != 14 || invalidQuotas != 0 || beforeBookings != afterBookings {
		return fmt.Errorf("verifikasi gagal; semua penambahan dibatalkan: sesi=%d hari=%d poli=%d kuota=%d", sessions, days, polis, quotaRows)
	}
	if err = tx.Commit(ctx); err != nil {
		return err
	}
	fmt.Printf("Tersimpan: 7 dokter, 7 poli, %d sesi (%s sampai %s), %d baris kuota. Ditambahkan: %d dokter, %d sesi. Booking tetap %d.\n", sessions, *startFlag, start.AddDate(0, 0, 6).Format(time.DateOnly), quotaRows, addedDoctors, addedSchedules, afterBookings)
	return nil
}
