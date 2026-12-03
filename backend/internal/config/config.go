package config

import (
	"fmt"
	"os"
	"strconv"
	"time"

	"github.com/joho/godotenv"
)

// Config holds application, database, and JWT configuration loaded from environment variables.
type Config struct {
	AppPort        string
	AppEnv         string
	FrontendOrigin string

	DBHost     string
	DBPort     string
	DBUser     string
	DBPassword string
	DBName     string
	DBSSLMode  string

	JWTAccessSecret  string
	JWTRefreshSecret string
	JWTAccessTTL     time.Duration
	JWTRefreshTTL    time.Duration
	CookieSecure     bool
}

// Load reads .env (if present) and parses configuration with safe development defaults.
func Load() (*Config, error) {
	_ = godotenv.Load()

	accessMinutes := getEnvInt("JWT_ACCESS_TTL_MINUTES", 15)
	refreshHours := getEnvInt("JWT_REFRESH_TTL_HOURS", 168)

	cfg := &Config{
		AppPort:          getEnv("APP_PORT", "8080"),
		AppEnv:           getEnv("APP_ENV", "development"),
		FrontendOrigin:   getEnv("FRONTEND_ORIGIN", "http://localhost:3000"),
		DBHost:           getEnv("DB_HOST", "localhost"),
		DBPort:           getEnv("DB_PORT", "5432"),
		DBUser:           getEnv("DB_USER", "postgres"),
		DBPassword:       getEnv("DB_PASSWORD", "postgres"),
		DBName:           getEnv("DB_NAME", "rs_Prima"),
		DBSSLMode:        getEnv("DB_SSLMODE", "disable"),
		JWTAccessSecret:  getEnv("JWT_ACCESS_SECRET", "rs-prima-dev-access-secret-change-in-production-32chars"),
		JWTRefreshSecret: getEnv("JWT_REFRESH_SECRET", "rs-prima-dev-refresh-secret-change-in-production-32chars"),
		JWTAccessTTL:     time.Duration(accessMinutes) * time.Minute,
		JWTRefreshTTL:    time.Duration(refreshHours) * time.Hour,
		CookieSecure:     getEnvBool("COOKIE_SECURE", false),
	}

	if len(cfg.JWTAccessSecret) < 32 || len(cfg.JWTRefreshSecret) < 32 {
		return nil, fmt.Errorf("JWT secrets must be at least 32 characters")
	}

	return cfg, nil
}

// PostgresDSN builds the PostgreSQL connection string for pgx.
func (c *Config) PostgresDSN() string {
	return fmt.Sprintf(
		"postgres://%s:%s@%s:%s/%s?sslmode=%s",
		c.DBUser, c.DBPassword, c.DBHost, c.DBPort, c.DBName, c.DBSSLMode,
	)
}

// PostgresMaintenanceDSN connects to the default `postgres` database for initial DB creation.
func (c *Config) PostgresMaintenanceDSN() string {
	return fmt.Sprintf(
		"postgres://%s:%s@%s:%s/postgres?sslmode=%s",
		c.DBUser, c.DBPassword, c.DBHost, c.DBPort, c.DBSSLMode,
	)
}

func getEnv(key, fallback string) string {
	if val := os.Getenv(key); val != "" {
		return val
	}
	return fallback
}

func getEnvInt(key string, fallback int) int {
	val := os.Getenv(key)
	if val == "" {
		return fallback
	}
	parsed, err := strconv.Atoi(val)
	if err != nil || parsed <= 0 {
		return fallback
	}
	return parsed
}

func getEnvBool(key string, fallback bool) bool {
	val := os.Getenv(key)
	if val == "" {
		return fallback
	}
	parsed, err := strconv.ParseBool(val)
	if err != nil {
		return fallback
	}
	return parsed
}
