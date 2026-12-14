# Migrasi PostgreSQL RS Prima

Backend menjalankan file `.sql` berdasarkan urutan nama. File yang sudah berhasil diterapkan tercatat di tabel `schema_migrations`.

- Tambahkan perubahan berikutnya sebagai file bernomor baru, misalnya `009_nama_perubahan.sql`.
- Simpan satu perubahan yang saling terkait per file. File yang sudah diterapkan tetap menjadi riwayat migrasi.
- Tulis isi file tanpa `BEGIN` atau `COMMIT`. Backend menjalankan perubahan dan pencatatannya dalam satu transaksi.

File `001` sampai `007` mendukung database baru dan database yang sebelumnya memakai satu file skema.
