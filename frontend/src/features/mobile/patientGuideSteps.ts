export type PatientGuideView = 'home' | 'booking' | 'ticket' | 'history' | 'schedule' | 'services' | 'notifications' | 'account';

type GuideStep = {
  view: PatientGuideView;
  target: string;
  title: string;
  text: string;
  action?: string;
  fallbackTarget?: string;
};

export const patientGuideSteps: readonly GuideStep[] = [
  { view: 'home', target: 'booking', title: 'Booking poli', text: 'Daftar kunjungan rawat jalan langsung dari HP.', action: 'Buka Booking' },
  { view: 'booking', target: 'booking-schedule', title: 'Pilih jadwal kunjungan', text: 'Pilih poli, dokter, dan sesi yang tersedia untuk mendapatkan tiket.', action: 'Lihat Tiket' },
  { view: 'ticket', target: 'ticket-history', fallbackTarget: 'ticket-summary', title: 'Tiket dan check-in', text: 'Tunjukkan QR tiket ke petugas loket dan pantau status antrean di HP.', action: 'Buka Riwayat' },
  { view: 'history', target: 'history-filters', title: 'Riwayat antrean', text: 'Lihat tiket aktif dan kunjungan sebelumnya.', action: 'Lihat Jadwal Dokter' },
  { view: 'schedule', target: 'schedule-search', title: 'Jadwal dokter', text: 'Cari dokter atau poli untuk melihat jadwal praktik.', action: 'Buka Notifikasi' },
  { view: 'notifications', target: 'notif-close', title: 'Notifikasi antrean', text: 'Cek panggilan antrean, status check-in, dan perubahan jadwal.', action: 'Lihat Layanan' },
  { view: 'services', target: 'services-grid', title: 'Layanan dan IGD 24 Jam', text: 'Temukan pintasan layanan pasien dan kontak IGD di satu tempat.', action: 'Buka Akun' },
  { view: 'account', target: 'account-profile', title: 'Akun pasien', text: 'Kelola data diri dan kata sandi, atau buka kembali panduan ini.' },
];
