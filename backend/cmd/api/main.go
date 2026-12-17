package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"rs-prima-backend/internal/config"
	deliveryhttp "rs-prima-backend/internal/delivery/http"
	"rs-prima-backend/internal/delivery/http/handler"
	"rs-prima-backend/internal/domain"
	"rs-prima-backend/internal/pkg/mailer"
	"rs-prima-backend/internal/pkg/security"
	"rs-prima-backend/internal/repository/postgres"
	"rs-prima-backend/internal/usecase"
	"rs-prima-backend/migrations"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("gagal memuat konfigurasi: %v", err)
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	if err := postgres.EnsureDatabase(ctx, cfg.PostgresMaintenanceDSN(), cfg.DBName); err != nil {
		log.Fatalf("gagal memastikan database %s tersedia: %v", cfg.DBName, err)
	}

	pool, err := postgres.NewPool(ctx, cfg.PostgresDSN())
	if err != nil {
		log.Fatalf("gagal terhubung ke PostgreSQL: %v", err)
	}
	defer pool.Close()

	if err := postgres.RunMigrations(ctx, pool, migrations.Files); err != nil {
		log.Fatalf("gagal menjalankan migrasi skema: %v", err)
	}

	smtpSender, err := mailer.NewSMTP(cfg.SMTPHost, cfg.SMTPPort, cfg.SMTPFrom, cfg.SMTPUsername, cfg.SMTPPassword, cfg.AppEnv == "development")
	if err != nil {
		log.Fatalf("konfigurasi pengiriman email tidak valid: %v", err)
	}
	var sendResetEmail func(context.Context, string, string) error
	if smtpSender != nil {
		sendResetEmail = smtpSender.SendPasswordReset
	}

	userRepo := postgres.NewUserRepository(pool)
	hasher := security.NewBcryptHasher()
	tokenService := security.NewJWTService(
		cfg.JWTAccessSecret,
		cfg.JWTRefreshSecret,
		cfg.JWTAccessTTL,
		cfg.JWTRefreshTTL,
	)

	authUsecase := usecase.NewAuthUsecase(userRepo, hasher, tokenService)
	passwordReset := usecase.NewPasswordReset(userRepo, hasher, sendResetEmail, cfg.FrontendOrigin)
	go passwordReset.Run(ctx, func() { log.Print("gagal memproses email pemulihan akun") })
	adminRepo := postgres.NewAdminRepository(pool, hasher)
	go refreshWeeklySchedules(ctx, adminRepo)
	if err := bootstrapAdmin(ctx, userRepo, adminRepo); err != nil {
		log.Fatalf("gagal menyiapkan admin: %v", err)
	}
	queueRepo := postgres.NewQueueRepository(pool)
	go cancelEndedQueueBookings(ctx, queueRepo)

	healthHandler := handler.NewHealthHandler()
	captcha := security.NewTurnstileVerifier(cfg.TurnstileSecret, cfg.TurnstileHostname, cfg.TurnstileTesting)
	authHandler := handler.NewAuthHandler(authUsecase, cfg.JWTAccessTTL, cfg.JWTRefreshTTL, cfg.CookieSecure, captcha.Verify)
	adminHandler := handler.NewAdminHandler(adminRepo)
	queueHandler := handler.NewQueueHandler(queueRepo)

	router := deliveryhttp.NewRouter(cfg.FrontendOrigin, tokenService, healthHandler, authHandler, adminHandler, queueHandler, handler.NewPasswordResetHandler(passwordReset))

	srv := &http.Server{
		Addr:              ":" + cfg.AppPort,
		Handler:           router,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      15 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	go func() {
		log.Printf("RS Prima Go API berjalan di http://localhost:%s/api/v1", cfg.AppPort)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("server error: %v", err)
		}
	}()

	<-ctx.Done()
	log.Println("Mematikan server dengan graceful shutdown...")

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	if err := srv.Shutdown(shutdownCtx); err != nil {
		log.Printf("shutdown error: %v", err)
	}
}

func refreshWeeklySchedules(ctx context.Context, admin *postgres.AdminRepository) {
	ticker := time.NewTicker(5 * time.Minute)
	defer ticker.Stop()
	for {
		refreshCtx, cancel := context.WithTimeout(ctx, 15*time.Second)
		err := admin.RefreshWeeklySchedules(refreshCtx)
		cancel()
		if err != nil && ctx.Err() == nil {
			log.Printf("gagal menyiapkan jadwal praktik mingguan: %v", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func cancelEndedQueueBookings(ctx context.Context, queue *postgres.QueueRepository) {
	ticker := time.NewTicker(10 * time.Second)
	defer ticker.Stop()
	for {
		checkCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
		err := queue.CancelEndedQueueBookings(checkCtx)
		cancel()
		if err != nil && ctx.Err() == nil {
			log.Printf("gagal membatalkan antrean sesi yang berakhir: %v", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func bootstrapAdmin(ctx context.Context, users domain.UserRepository, admin *postgres.AdminRepository) error {
	password := os.Getenv("BOOTSTRAP_ADMIN_PASSWORD")
	if password == "" {
		return nil
	}
	active, err := admin.HasActiveAdmin(ctx)
	if err != nil || active {
		return err
	}

	username := strings.ToLower(strings.TrimSpace(os.Getenv("BOOTSTRAP_ADMIN_USERNAME")))
	if username == "" {
		username = "admin.utama"
	}
	if len(username) < 3 || len(username) > 50 || strings.ContainsAny(username, "@ \t\r\n") {
		return fmt.Errorf("BOOTSTRAP_ADMIN_USERNAME tidak valid")
	}

	existing, err := users.FindByIdentifier(ctx, username)
	if err != nil {
		return err
	}
	if existing != nil {
		if existing.Role == domain.RoleAdmin && existing.IsActive {
			return nil
		}
		return fmt.Errorf("username sudah dipakai; tentukan BOOTSTRAP_ADMIN_USERNAME lain")
	}

	if len(password) < 12 || len(password) > 72 {
		return fmt.Errorf("BOOTSTRAP_ADMIN_PASSWORD harus antara 12 dan 72 byte")
	}
	_, err = admin.CreateUser(ctx, postgres.AdminUserDTO{
		Username: username,
		FullName: "Admin Utama RS",
		Role:     domain.RoleAdmin,
		Password: password,
		IsActive: true,
	})
	return err
}
