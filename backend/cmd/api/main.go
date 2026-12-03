package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"rs-prima-backend/internal/config"
	deliveryhttp "rs-prima-backend/internal/delivery/http"
	"rs-prima-backend/internal/delivery/http/handler"
	"rs-prima-backend/internal/domain"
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

	if err := postgres.RunMigrations(ctx, pool, migrations.InitSchemaSQL); err != nil {
		log.Fatalf("gagal menjalankan migrasi skema: %v", err)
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
	seedDefaultUsers(ctx, userRepo, authUsecase)
	adminRepo := postgres.NewAdminRepository(pool, hasher)
	queueRepo := postgres.NewQueueRepository(pool)

	healthHandler := handler.NewHealthHandler()
	authHandler := handler.NewAuthHandler(authUsecase, cfg.JWTAccessTTL, cfg.JWTRefreshTTL, cfg.CookieSecure)
	adminHandler := handler.NewAdminHandler(adminRepo)
	queueHandler := handler.NewQueueHandler(queueRepo)

	router := deliveryhttp.NewRouter(cfg.FrontendOrigin, tokenService, healthHandler, authHandler, adminHandler, queueHandler)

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

func seedDefaultUsers(ctx context.Context, repo domain.UserRepository, uc domain.AuthUsecase) {
	defaults := []struct {
		Username string
		Email    string
		FullName string
		Role     domain.UserRole
		Password string
	}{
		{
			Username: "admin.utama",
			Email:    "admin@rsprima.id",
			FullName: "Admin Utama RS",
			Role:     domain.RoleAdmin,
			Password: "Password123!",
		},
		{
			Username: "admin.loket",
			Email:    "admin.loket@rsprima.id",
			FullName: "Siti Nurhaliza",
			Role:     domain.RolePetugasLoket,
			Password: "Password123!",
		},
		{
			Username: "perawat.poli",
			Email:    "perawat.poli@rsprima.id",
			FullName: "Ns. Rina Kartika, S.Kep",
			Role:     domain.RolePerawat,
			Password: "Password123!",
		},
		{
			Username: "pasien.demo",
			Email:    "pasien@rsprima.id",
			FullName: "Budi Pratama",
			Role:     domain.RoleUser,
			Password: "Password123!",
		},
	}

	for _, acc := range defaults {
		existing, err := repo.FindByIdentifier(ctx, acc.Username)
		if err != nil || existing != nil {
			continue
		}
		email := acc.Email
		if _, err := uc.Register(ctx, domain.RegisterRequest{
			Username: acc.Username,
			Email:    &email,
			Password: acc.Password,
			FullName: acc.FullName,
			Role:     acc.Role,
		}); err != nil {
			log.Printf("gagal seed akun %s: %v", acc.Username, err)
		}
	}
}
