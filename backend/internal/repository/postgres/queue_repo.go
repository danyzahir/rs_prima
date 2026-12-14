package postgres

import (
	"errors"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

type QueueRepository struct {
	pool *pgxpool.Pool
}

func NewQueueRepository(pool *pgxpool.Pool) *QueueRepository {
	return &QueueRepository{pool: pool}
}

var (
	ErrQuotaFull   = errors.New("kuota untuk jadwal dan kategori ini sudah penuh atau tidak tersedia")
	ErrQueueStatus = errors.New("antrean tidak ditemukan atau statusnya tidak mengizinkan tindakan ini")
	wib            = time.FixedZone("WIB", 7*60*60)
)
