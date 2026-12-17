# RS Prima — Booking dan Antrean Rawat Jalan

RS Prima membantu pasien memilih jadwal dokter, mengambil nomor antrean, dan mengetahui kapan harus datang. Petugas loket mencatat kedatangan lewat QR, perawat memanggil pasien sesuai poli, dan admin mengelola jadwal serta kuota.

[Repositori GitHub](https://github.com/danyzahir/rs_prima) · [Dokumen kebutuhan produk](prd.md)

## Alur kunjungan

1. Pasien memilih poli, dokter, tanggal, sesi, dan kategori UMUM atau VIP, lalu mendapat tiket QR.
2. Petugas loket memindai QR untuk check-in. Sistem memeriksa jadwal, loket, dan jam check-in tiket.
3. Perawat memanggil pasien sesuai antrean poli. Nomor yang sedang dipanggil dan antrean berikutnya tampil di mode TV.
4. Pasien memantau status tiket dan riwayat kunjungannya dari portal mobile.

## Fitur utama

| Pengguna | Fitur |
| --- | --- |
| Pengunjung | Melihat daftar poli, dokter aktif, dan jam praktik dari data admin. |
| Pasien | Booking, tiket QR, panduan penggunaan, riwayat, serta pembatalan atau jadwal ulang jika tiket memenuhi syarat. |
| Petugas loket | Booking loket, verifikasi identitas, check-in QR atau manual. |
| Perawat | Pemanggilan suara dari browser, panggil ulang, log per tiket, dan display antrean TV. |
| Admin | Master Data, jadwal mingguan, kuota UMUM dan VIP, batas booking dan check-in per jadwal, serta ringkasan kuota. |

## Struktur frontend

Frontend memakai Next.js App Router, React, TypeScript, dan Tailwind CSS. `src/app` berisi halaman. `src/features` memuat komponen dan logika per fitur. `apiClient.ts` mengirim request ke `/api/v1`, lalu Next.js meneruskannya ke API Go melalui konfigurasi `next.config.ts`.

```text
frontend/
├── package.json                              # Dependensi dan perintah npm
├── next.config.ts                            # Meneruskan request API ke Go
└── src/
    ├── app/
    │   ├── layout.tsx                        # Layout global
    │   ├── page.tsx                          # Beranda publik
    │   ├── user/page.tsx                     # Portal pasien mobile
    │   └── (dashboard)/
    │       ├── admin/jadwal/page.tsx         # Jadwal dan kuota
    │       ├── loket/scan/page.tsx           # Pemindaian QR tiket
    │       └── antrean/tts/page.tsx          # Panel pemanggilan perawat
    ├── features/
    │   ├── landing/PublicPracticeSchedule.tsx       # Jadwal praktik di beranda
    │   ├── mobile/components/MobileBookingTab.tsx   # Form booking pasien
    │   └── queue/store/QueueContext.tsx             # Data dan aksi antrean
    └── lib/
        ├── apiClient.ts                      # Klien HTTP bersama
        └── useVisiblePolling.ts             # Penyegaran data saat tab aktif
```

## Struktur backend

Backend memakai Go dan Gin. Router mengarahkan request ke handler. Handler membaca input dan memanggil use case atau repository sesuai fitur. Repository mengakses PostgreSQL melalui pgx dan SQL langsung. Migrasi bernomor dijalankan saat API mulai.

```text
backend/
├── go.mod                                           # Modul dan dependensi Go
├── cmd/api/main.go                                  # Titik masuk server API
├── internal/
│   ├── config/config.go                            # Membaca environment
│   ├── delivery/http/
│   │   ├── router.go                               # Router Gin dan grup API
│   │   ├── routes_queue.go                         # Rute booking dan antrean
│   │   ├── middleware/auth_middleware.go           # Autentikasi dan akses peran
│   │   └── handler/queue_checkin.go                # Endpoint check-in loket
│   ├── domain/booking.go                           # Model dan kontrak booking
│   ├── usecase/auth_login.go                       # Alur masuk akun
│   └── repository/postgres/
│       ├── db.go                                    # Koneksi PostgreSQL
│       ├── queue_booking.go                         # Transaksi booking dan nomor antrean
│       └── queue_checkin.go                         # Transaksi check-in
└── migrations/
    ├── embed.go                                     # Memuat dan menjalankan migrasi
    └── 013_one_call_log_per_ticket.sql               # Satu baris log per tiket
```

Peta file yang lebih lengkap dan alur request ada di [PRD RS Prima](prd.md#struktur-frontend).

## Menjalankan di lokal

Siapkan Go sesuai [`go.mod`](backend/go.mod), Node.js dan npm, serta database PostgreSQL. Dari root repo, salin contoh konfigurasi berikut.

```powershell
Copy-Item backend/.env.example backend/.env
Copy-Item frontend/.env.example frontend/.env.local
```

Isi koneksi PostgreSQL di `backend/.env`. Cocokkan `RS_PRIMA_BACKEND_URL` di `frontend/.env.local` dengan alamat API Go. Contoh konfigurasi memakai port API `8080`.

**Terminal backend**

```powershell
cd backend
go run ./cmd/api
```

**Terminal frontend**

```powershell
cd frontend
npm ci
npm run dev
```

Buka [RS Prima di localhost](http://localhost:3000/). Untuk mengecek kode, jalankan `go test ./...` dari folder `backend` dan `npm run typecheck` dari folder `frontend`.
