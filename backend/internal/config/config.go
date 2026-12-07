package config

import (
	"crypto/rand"
	"fmt"
	"net/netip"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/joho/godotenv"
)

const devAccessSecret = "rs-prima-dev-access-secret-change-in-production-32chars"
const devRefreshSecret = "rs-prima-dev-refresh-secret-change-in-production-32chars"
const devTurnstileSecret = "1x0000000000000000000000000000000AA"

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

	JWTAccessSecret   string
	JWTRefreshSecret  string
	JWTAccessTTL      time.Duration
	JWTRefreshTTL     time.Duration
	CookieSecure      bool
	TurnstileSecret   string
	TurnstileHostname string
	TurnstileTesting  bool
	SMTPHost          string
	SMTPPort          int
	SMTPFrom          string
	SMTPUsername      string
	SMTPPassword      string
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
		JWTAccessSecret:  getEnv("JWT_ACCESS_SECRET", devAccessSecret),
		JWTRefreshSecret: getEnv("JWT_REFRESH_SECRET", devRefreshSecret),
		JWTAccessTTL:     time.Duration(accessMinutes) * time.Minute,
		JWTRefreshTTL:    time.Duration(refreshHours) * time.Hour,
		CookieSecure:     getEnvBool("COOKIE_SECURE", false),
		TurnstileSecret:  strings.TrimSpace(os.Getenv("TURNSTILE_SECRET_KEY")),
		SMTPHost:         strings.TrimSpace(os.Getenv("SMTP_HOST")),
		SMTPPort:         getEnvInt("SMTP_PORT", 587),
		SMTPFrom:         strings.TrimSpace(os.Getenv("SMTP_FROM")),
		SMTPUsername:     os.Getenv("SMTP_USERNAME"),
		SMTPPassword:     os.Getenv("SMTP_PASSWORD"),
	}

	if len(cfg.JWTAccessSecret) < 32 || len(cfg.JWTRefreshSecret) < 32 {
		return nil, fmt.Errorf("JWT secrets must be at least 32 characters")
	}

	if cfg.AppEnv == "development" {
		if cfg.JWTAccessSecret == devAccessSecret || cfg.JWTAccessSecret == devRefreshSecret {
			cfg.JWTAccessSecret = rand.Text() + rand.Text()
		}
		if cfg.JWTRefreshSecret == devAccessSecret || cfg.JWTRefreshSecret == devRefreshSecret {
			cfg.JWTRefreshSecret = rand.Text() + rand.Text()
		}
	} else {
		for _, secret := range []string{cfg.JWTAccessSecret, cfg.JWTRefreshSecret} {
			if secret == devAccessSecret || secret == devRefreshSecret {
				return nil, fmt.Errorf("set unique JWT secrets outside development")
			}
		}
		if cfg.JWTAccessSecret == cfg.JWTRefreshSecret {
			return nil, fmt.Errorf("JWT access and refresh secrets must differ")
		}
		if !cfg.CookieSecure || !strings.HasPrefix(cfg.FrontendOrigin, "https://") {
			return nil, fmt.Errorf("HTTPS frontend and COOKIE_SECURE=true are required outside development")
		}
		if cfg.DBPassword == "postgres" {
			return nil, fmt.Errorf("set a non-default database password outside development")
		}
	}

	frontend, err := url.Parse(cfg.FrontendOrigin)
	if err != nil || frontend.Hostname() == "" {
		return nil, fmt.Errorf("FRONTEND_ORIGIN must include the frontend hostname")
	}
	cfg.TurnstileHostname = frontend.Hostname()
	peer, _ := netip.ParseAddr(cfg.TurnstileHostname)
	localDevelopment := cfg.AppEnv == "development" &&
		(strings.EqualFold(cfg.TurnstileHostname, "localhost") || peer.IsLoopback())
	if cfg.TurnstileSecret == "" && localDevelopment {
		cfg.TurnstileSecret = devTurnstileSecret
	}
	switch cfg.TurnstileSecret {
	case devTurnstileSecret, "2x0000000000000000000000000000000AA", "3x0000000000000000000000000000000AA":
		if !localDevelopment {
			return nil, fmt.Errorf("Turnstile test keys are restricted to local development")
		}
		cfg.TurnstileTesting = true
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
