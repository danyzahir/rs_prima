# PRD RS Prima

Dokumen ini menjelaskan cara kerja sistem booking dan antrean rawat jalan RS Prima. Gunakan sebagai acuan saat menambah fitur, mengecek laporan bug, atau menyamakan desain web dengan prototipe FigCraft.

[Repositori RS Prima di GitHub](https://github.com/danyzahir/rs_prima) · [README proyek](README.md)

## 1. Tujuan produk

Pasien bisa memilih jadwal praktik, mendapat tiket, dan mengetahui kapan harus datang. Petugas loket bisa mencatat kedatangan dengan scan QR. Perawat bisa memanggil pasien sesuai penugasan poli. Admin mengelola jadwal dan kuota dari satu sumber data yang juga dipakai beranda dan portal pasien.

## 2. Pengguna dan halaman

| Pengguna | Akses utama | Tugas |
| --- | --- | --- |
| Pengunjung | `/` | Melihat daftar poli, dokter, dan jam praktik tujuh hari mulai hari ini, lalu masuk atau mendaftar. |
| Pasien (`USER`) | `/user` | Mendaftar, memilih jadwal, membuat booking, membuka QR, melihat riwayat dan notifikasi, serta membatalkan atau memindahkan tiket yang memenuhi syarat. |
| Admin (`ADMIN`) | `/admin/dashboard`, `/admin/jadwal` | Mengatur poli, dokter, akun dan penugasan staf, data pasien, jadwal, serta kuota. |
| Petugas loket (`PETUGAS_LOKET`) | `/loket/booking`, `/loket/checkin`, `/loket/scan` | Membuat booking loket, mencari tiket, mencocokkan identitas jika diperlukan, scan QR, dan mengalihkan tiket ke loket lain sesuai alur yang tersedia. |
| Perawat (`PERAWAT`) | `/antrean/tts`, `/antrean/log`, `/antrean/tv` | Mengelola antrean poli yang ditugaskan, memanggil atau memanggil ulang, menandai pasien masuk poli, dan membuka mode TV. |
| Dokter (`DOKTER`) | `/antrean/tv` | Melihat display antrean sesuai akses akun. |

## 3. Alur kunjungan pasien

1. **Pilih jadwal.** Pasien memilih kategori UMUM atau VIP, poli, tanggal, sesi, dokter, dan mengisi keluhan awal. Jam praktik tampil berdasarkan slot yang dipilih. Sisa kuota mengikuti kategori pasien dan slot yang sama.
2. **Buat booking.** Backend memeriksa jadwal, batas booking, kuota, dan tiket ganda. Jika berhasil, pasien mendapat nomor antrean, kode booking unik, QR, jam datang, dan batas check-in.
3. **Check-in di loket.** QR berisi kode booking. Kamera membaca kode itu dan loket mencari tiketnya. Jika tiket valid untuk loket dan jam tersebut, scan kamera menjalankan check-in otomatis. Pencarian manual menampilkan tiket untuk dikonfirmasi.
4. **Tunggu giliran.** Setelah check-in, tiket masuk ke panel perawat sesuai poli tujuan. Perawat memanggil pasien dan display menunjukkan nomor antrean, poli, ruangan, dan antrean berikutnya. Panggilan suara menggunakan Web Speech API browser.
5. **Masuk poli.** Perawat menekan **Masuk Poli** untuk mencatat layanan antrean selesai. Pasien bisa melihat status dan riwayatnya di portal.

## 4. Aturan operasional

### Jadwal dan kuota

- Admin bisa memilih beberapa tanggal dalam satu pengaturan dan menjadikannya pola mingguan. Jadwal praktik reguler berjalan Senin–Sabtu. Minggu libur.
- Setiap sesi memiliki dokter, poli, tanggal, jam mulai, jam selesai, kuota UMUM, kuota VIP, batas booking, dan batas check-in. Batas booking dan check-in diatur per jadwal.
- Untuk jadwal baru, nilai awal batas booking adalah **30 menit sebelum sesi berakhir** dan batas check-in **15 menit sebelum sesi berakhir**. Jadwal yang sudah tersimpan memakai waktu yang tercatat pada jadwal tersebut.
- Booking hanya tersedia jika tanggal, dokter, poli, dan sesi memenuhi syarat serta kategori pasien masih punya kuota. Backend menolak booking ganda pasien untuk dokter, tanggal, dan sesi yang sama.
- Saat permintaan booking masuk bersamaan, transaksi PostgreSQL menjaga kuota dan alokasi nomor antrean tetap konsisten. Pembatalan yang berhasil mengembalikan kuota kategori tiket.
- Admin dapat mengalihkan sisa kuota VIP ke UMUM untuk jadwal yang dipilih.

### Jam datang dan check-in

Semua jam operasional menggunakan **WIB (`Asia/Jakarta`)**. Jam pada tabel berikut adalah contoh untuk sesi reguler dengan batas check-in yang memberi cukup waktu.

| Sesi praktik | VIP mulai check-in | UMUM mulai check-in |
| --- | --- | --- |
| Pagi 08.00–12.00 | 08.00 | 09.30 |
| Siang 13.00–16.00 | 13.00 | 14.30 |
| Sore 16.30–20.00 | 16.30 | 18.00 |

- Pada jadwal reguler, VIP mulai check-in saat sesi dibuka dan UMUM mulai **90 menit setelahnya**. VIP boleh datang setelah jam bukanya, termasuk setelah UMUM mulai check-in, sampai batas check-in jadwal.
- Jika admin menetapkan batas check-in lebih awal, sistem dapat memajukan jam buka kedua kategori agar tetap tersedia waktu untuk check-in. Tiket menampilkan jam hasil perhitungan yang berlaku untuk pasien itu.
- Check-in sebelum jam kategori dibuka ditolak dengan keterangan jam buka. Scan ulang setelah berhasil dikenali sebagai tiket yang sudah check-in.
- Loket yang digunakan mengikuti penugasan petugas dan tiket. Saat petugas membuka tiket yang berada di loket lain, penugasan loket ditampilkan.

### Prioritas, pembatalan, dan jadwal ulang

- **Panggil Berikutnya** memilih antrean yang sudah check-in pada poli tujuan dan sesi yang sudah mulai. Urutannya berdasarkan jam mulai sesi, prioritas VIP, lalu nomor antrean.
- Jika VIP belum check-in, antrean UMUM yang sudah siap tetap bisa dipanggil. Petugas bisa menjalankan panggilan ulang dari panel atau log panggilan sesuai status tiket.
- Satu tiket mempunyai satu baris ringkasan di `queue_call_logs`. Panggilan ulang menambah jumlah panggilan dan memperbarui jam serta petugas terakhir pada baris yang sama.
- Pasien bisa membatalkan tiket yang masih berstatus booking. Jika batas check-in telah lewat dan pasien belum check-in, sistem dapat menawarkan jadwal berikutnya yang memenuhi syarat dan punya kuota.
- Setelah sesi selesai, sistem memblokir panggilan dan **Masuk Poli** untuk tiket sesi itu. Tiket yang sudah check-in atau sudah dipanggil tetapi masih tertunda dibatalkan otomatis oleh pengecekan berkala sekitar **10 detik**. Kuota dikembalikan. Portal pasien menampilkan alasan sesi selesai dan tombol **Booking Lagi**.

## 5. Status tiket

Status booking dan status antrean disimpan sebagai dua kolom untuk mewakili keadaan yang berbeda.

| Kondisi | Status booking | Status antrean |
| --- | --- | --- |
| Booking dibuat | `BOOKED` | `WAITING` |
| Check-in berhasil | `CONFIRMED` | `CHECKED_IN` |
| Pasien dipanggil | `CONFIRMED` | `CALLED` |
| Petugas menandai Masuk Poli | `CONFIRMED` | `DONE` |
| Tiket dibatalkan | `CANCELLED` | `SKIPPED` |

## 6. Sumber data, pembaruan, dan akses

- **Beranda publik.** Jadwal tujuh hari memakai data admin. Angka dokter aktif dan poli aktif dihitung dari Master Data, sehingga poli aktif yang belum punya sesi tetap masuk hitungan statistik.
- **Dashboard admin.** Tren dan kunjungan memakai status antrean. Kartu kuota memakai ringkasan UMUM, VIP, dan sisa slot dari jadwal aktif mulai hari ini. Ringkasan kuota ikut dalam request antrean yang sudah ada.
- **Portal, dashboard, dan TV.** Tampilan diperbarui dengan HTTP polling sekitar lima detik saat tab aktif. Polling berhenti sementara ketika tab disembunyikan. Sebagian tampilan yang jarang berubah menggunakan interval lebih panjang.
- **Privasi dan akses.** QR hanya membawa kode booking. Data identitas tetap di backend dan akses endpoint mengikuti peran pengguna. Penugasan poli menentukan antrean yang diterima akun perawat. Jadwal publik hanya mengirim data layanan yang diperlukan untuk beranda.

## 7. Kriteria penerimaan

- [ ] Mengubah hari, jam, atau status aktif jadwal di admin menghasilkan jadwal yang sesuai di portal pasien dan beranda publik setelah data dimuat ulang.
- [ ] Saat pasien memilih tanggal dan sesi langsung dari formulir, jam praktik dan sisa kuota berasal dari slot yang sama. Sesi kosong menampilkan pesan jadwal belum tersedia.
- [ ] Dua pasien yang booking bersamaan mendapat nomor yang berbeda jika kuota cukup. Permintaan ganda atau kuota habis ditolak.
- [ ] Scan QR valid langsung mencatat check-in. Scan ulang, tiket salah loket, dan check-in sebelum waktunya menghasilkan pesan yang sesuai.
- [ ] Tiket check-in terlihat oleh perawat di poli tujuan. **Panggil Berikutnya** mendahulukan VIP yang sudah siap pada jam mulai sesi yang sama.
- [ ] Panggil ulang memperbarui jumlah dan waktu pada satu baris log tiket. Jika sesi sudah selesai, tiket yang masih tertunda dibatalkan dan pasien bisa membuka formulir dari **Booking Lagi**.
- [ ] Kartu kuota berubah setelah booking atau pembatalan pada sinkronisasi berikutnya ketika dashboard terlihat.

## 8. Menjalankan dan membaca proyek

Siapkan PostgreSQL dan isi konfigurasi dari contoh [backend](backend/.env.example) serta [frontend](frontend/.env.example). Cocokkan nilai `APP_PORT` dengan alamat `RS_PRIMA_BACKEND_URL` pada frontend. Contoh konfigurasi memakai port API **8080**. Setup lokal yang berjalan saat penulisan memakai **8081**.

Jalankan dari root repo melalui dua terminal.

```powershell
cd backend
go run ./cmd/api
```

```powershell
cd frontend
npm ci
npm run build
npm run start
```

Buka [web lokal](http://localhost:3000/). Untuk pengecekan kode, jalankan `go test ./...` dari folder backend dan `npm run typecheck` dari folder frontend.

### Struktur frontend

Frontend memakai Next.js App Router, React, TypeScript, dan Tailwind CSS. Direktori `(dashboard)` mengelompokkan halaman staf dalam satu layout. Nama grup itu tidak ikut menjadi bagian URL.

```text
rs-prima-app/frontend/
├── package.json                                    # Dependensi dan skrip npm
├── next.config.ts                                  # Meneruskan /api/v1 ke backend
├── public/images/                                  # Gambar layanan dan aset publik
└── src/
    ├── app/
    │   ├── layout.tsx                              # Kerangka global aplikasi
    │   ├── globals.css                             # Gaya global
    │   ├── page.tsx                                # Beranda publik
    │   ├── login/page.tsx                          # Halaman masuk
    │   ├── register/page.tsx                       # Halaman daftar pasien
    │   ├── user/page.tsx                           # Portal pasien dan navigasi tab
    │   └── (dashboard)/
    │       ├── layout.tsx                          # Layout dan provider untuk halaman staf
    │       ├── admin/
    │       │   ├── dashboard/page.tsx               # Grafik dan ringkasan kuota
    │       │   └── jadwal/page.tsx                  # Kalender dan pengaturan kuota
    │       ├── loket/
    │       │   ├── booking/page.tsx                 # Form booking dari loket
    │       │   ├── checkin/page.tsx                 # Pencarian dan konfirmasi tiket
    │       │   └── scan/page.tsx                    # Pemindaian QR tiket
    │       └── antrean/
    │           ├── tts/page.tsx                     # Pemanggilan dan pengaturan suara
    │           ├── log/page.tsx                     # Ringkasan panggilan per tiket
    │           └── tv/
    │               ├── page.tsx                    # Panel display TV
    │               └── display/page.tsx           # Tampilan khusus layar TV
    ├── components/
    │   ├── layout/DashboardShell.tsx                # Sidebar dan kerangka dashboard
    │   └── ui/DatePicker.tsx                        # Pemilih tanggal bersama
    ├── features/
    │   ├── admin/store/AdminContext.tsx             # Data dan aksi admin
    │   ├── auth/api/authApi.ts                      # Request login dan akun
    │   ├── landing/PublicPracticeSchedule.tsx       # Jadwal praktik dari API publik
    │   ├── mobile/
    │   │   ├── components/MobileBookingTab.tsx      # Form pilih jadwal dan buat booking
    │   │   ├── components/MobileAntreanTab.tsx      # Tiket dan status kunjungan
    │   │   └── patientGuideSteps.ts                 # Isi langkah panduan pasien
    │   └── queue/
    │       ├── store/QueueContext.tsx                # State dan aksi booking serta antrean
    │       └── services/ttsService.ts               # Pengumuman lewat Web Speech API
    ├── lib/
    │   ├── apiClient.ts                             # Klien HTTP dan penanganan error API
    │   └── useVisiblePolling.ts                     # Polling dengan memperhatikan visibilitas tab
    ├── styles/admin.css                             # Gaya dashboard dan kalender admin
    └── types/svg-maps.d.ts                          # Deklarasi tipe untuk paket peta
```

Contohnya, saat pasien mengirim form booking, `MobileBookingTab.tsx` menjalankan aksi dari portal pasien. `QueueContext.tsx` mengirim request melalui `apiClient.ts`. Hasil dari API dipakai untuk memperbarui data tiket di portal.

### Struktur backend

Backend memakai Go, Gin, dan PostgreSQL. `cmd/api/main.go` menyiapkan dependensi dan memulai server. `delivery/http` mengatur rute dan akses, `usecase` memuat alur seperti autentikasi, dan `repository/postgres` menangani query serta transaksi melalui pgx.

```text
rs-prima-app/backend/
├── go.mod                                                 # Modul dan dependensi Go
├── cmd/
│   ├── api/main.go                                        # Titik masuk server API
│   └── seed-week/main.go                                  # Utilitas isi jadwal mingguan
├── internal/
│   ├── config/config.go                                  # Konfigurasi dari environment
│   ├── delivery/http/
│   │   ├── router.go                                     # Router Gin dan grup rute
│   │   ├── routes_auth.go                                # Rute autentikasi
│   │   ├── routes_admin.go                               # Rute admin
│   │   ├── routes_queue.go                               # Rute booking, check-in, dan antrean
│   │   ├── middleware/
│   │   │   ├── auth_middleware.go                        # Validasi sesi dan akses peran
│   │   │   └── queue_reads.go                            # Pengendalian request baca antrean
│   │   └── handler/
│   │       ├── auth_handler.go                           # API autentikasi
│   │       ├── admin_schedules.go                        # API pengaturan jadwal
│   │       ├── public_schedules.go                       # API jadwal publik
│   │       ├── queue_booking.go                          # API booking
│   │       ├── queue_checkin.go                          # API check-in loket
│   │       └── queue_calls.go                            # API pemanggilan antrean
│   ├── domain/
│   │   ├── booking.go                                     # Model dan kontrak data booking
│   │   ├── patient_identity.go                            # Validasi identitas pasien
│   │   └── schedule_cutoff.go                             # Aturan batas waktu per jadwal
│   ├── usecase/
│   │   ├── auth_login.go                                  # Alur login
│   │   ├── auth_register.go                               # Alur pendaftaran pasien
│   │   └── password_reset.go                              # Alur pemulihan kata sandi
│   ├── repository/postgres/
│   │   ├── db.go                                          # Koneksi PostgreSQL
│   │   ├── admin_schedule_create.go                       # Penyimpanan jadwal baru
│   │   ├── schedule_recurrence.go                         # Pembuatan jadwal berulang
│   │   ├── queue_booking.go                               # Transaksi booking
│   │   ├── queue_booking_capacity.go                      # Kuota dan alokasi nomor antrean
│   │   ├── queue_checkin.go                               # Transaksi check-in
│   │   ├── queue_calls.go                                 # Pemanggilan dan pembaruan log
│   │   ├── queue_expiration.go                            # Pembatalan tiket tertunda setelah sesi
│   │   └── queue_state.go                                 # Snapshot antrean dan ringkasan kuota
│   └── pkg/
│       ├── mailer/smtp.go                                 # Pengiriman email
│       ├── response/json.go                               # Format balasan JSON
│       └── security/jwt.go                                # Token autentikasi
└── migrations/
    ├── embed.go                                           # Memuat dan menjalankan migrasi
    ├── 003_schedules_bookings_and_queues.sql              # Skema jadwal, booking, dan antrean
    └── 013_one_call_log_per_ticket.sql                    # Satu ringkasan panggilan per tiket
```

Untuk request booking, `routes_queue.go` mengarahkan request ke `handler/queue_booking.go` setelah pemeriksaan akses. Handler membaca input dan meneruskannya ke `repository/postgres/queue_booking.go` untuk memvalidasi jadwal serta mencatat booking dalam transaksi. Untuk login, handler menjalankan `usecase/auth_login.go` sebelum mengirim respons.

### Rujukan proyek

- [Router backend](backend/internal/delivery/http/router.go)
- [Booking dan alokasi kuota](backend/internal/repository/postgres/queue_booking.go)
- [Check-in loket](backend/internal/repository/postgres/queue_checkin.go)
- [Pemanggilan antrean](backend/internal/repository/postgres/queue_calls.go)
- [Portal pasien](frontend/src/app/user/page.tsx)
- [Histori migrasi](backend/migrations/README.md)
- Desain desktop dan mobile ada di `dashboard/rs_medika_dashboard.figcraft` pada workspace. ERD ada di `dashboard/schema.dbml`.
