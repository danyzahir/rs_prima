package postgres

import (
	"context"
	"os"
	"regexp"
	"strings"
	"testing"

	"github.com/google/uuid"
	"rs-prima-backend/migrations"
)

func TestAutomaticPatientRM(t *testing.T) {
	dsn := os.Getenv("RS_PRIMA_TEST_DATABASE_DSN")
	if dsn == "" {
		t.Skip("requires an isolated test database")
	}
	ctx := context.Background()
	pool, err := NewPool(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	var db string
	if err = pool.QueryRow(ctx, "SELECT current_database()").Scan(&db); err != nil || !strings.HasPrefix(db, "rs_prima_week_test_") {
		t.Fatal("requires a disposable rs_prima_week_test_ database")
	}
	if err = RunMigrations(ctx, pool, migrations.Files); err != nil {
		t.Fatal(err)
	}
	repo := NewAdminRepository(pool, nil)
	input := AdminPatientDTO{NIK: "0000000000000001", FullName: "Pasien Uji", BirthDate: "1995-06-12",
		Gender: "P", Category: "UMUM", Phone: "08000000000", MedicalRecordNo: "MANUAL"}
	p, err := repo.CreatePatient(ctx, input)
	if err != nil {
		t.Fatal(err)
	}
	format := regexp.MustCompile(`^RM-[0-9]{8}-[0-9]{4,}$`)
	if !format.MatchString(p.MedicalRecordNo) {
		t.Fatal("expected generated record number")
	}
	input.Address = "Alamat baru"
	updated, err := repo.UpdatePatient(ctx, p.ID, input)
	if err != nil || updated.MedicalRecordNo != p.MedicalRecordNo {
		t.Fatalf("RM changed during profile update: %v", err)
	}
	if _, err = pool.Exec(ctx, "UPDATE patients SET medical_record_no=$1 WHERE uid=$2", uuid.NewString()[:16], p.ID); err == nil {
		t.Fatal("database allowed an RM change")
	}
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	var categoryID int64
	if err := tx.QueryRow(ctx, "SELECT category_id FROM patients WHERE uid=$1", p.ID).Scan(&categoryID); err != nil {
		t.Fatal(err)
	}
	details := bookingPatient{Name: input.FullName, NIK: input.NIK, BirthDate: input.BirthDate, Gender: input.Gender, Phone: input.Phone, RecordNo: "MANUAL"}
	existing, err := findOrRegisterBookingPatient(ctx, tx, categoryID, details, true)
	if err != nil || existing.RecordNo != p.MedicalRecordNo {
		t.Fatalf("booking failed to reuse RM: %v", err)
	}
	details.NIK = "0000000000000002"
	fresh, err := findOrRegisterBookingPatient(ctx, tx, categoryID, details, true)
	if err != nil || !format.MatchString(fresh.RecordNo) || fresh.RecordNo == existing.RecordNo {
		t.Fatalf("expected a distinct RM for a new booking: %v", err)
	}
}
