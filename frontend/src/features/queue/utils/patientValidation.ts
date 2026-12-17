export function todayInJakarta(): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

export function isCheckInExpired(booking: { checkInClosesAt?: number }): boolean {
  return booking.checkInClosesAt !== undefined && Date.now() >= booking.checkInClosesAt;
}

export const BOOKING_CLOSED_MESSAGE = 'Batas booking sudah lewat. Pilih sesi atau tanggal lain.';

const timeInJakarta = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Jakarta',
  hour: '2-digit',
  minute: '2-digit',
});

export function formatJakartaClock(timestamp: number): string {
  return timeInJakarta.format(timestamp);
}

export function formatJakartaTime(timestamp: number): string {
  return `${formatJakartaClock(timestamp)} WIB`;
}

export function isBookingClosed(closesAt?: number): boolean {
  return closesAt !== undefined && Date.now() >= closesAt;
}

export function addDaysToInputDate(date: string, days: number): string {
  const result = new Date(`${date}T00:00:00Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

export function toInputDate(ddmmyyyy: string): string {
  const parts = ddmmyyyy.split('/');
  if (parts.length === 3) {
    return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
  }
  return ddmmyyyy;
}

export function toDisplayDate(yyyymmdd: string): string {
  const parts = yyyymmdd.split('-');
  if (parts.length === 3) {
    return `${parts[2].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[0]}`;
  }
  return yyyymmdd;
}

export function sanitizeDigits(raw: string, maxLength: number): string {
  return raw.replace(/\D/g, '').slice(0, maxLength);
}

export function validateNik(nik: string): string | null {
  const clean = nik.trim();
  if (!/^\d{16}$/.test(clean)) {
    return `NIK wajib tepat 16 digit angka sesuai KTP (saat ini ${clean.length} digit).`;
  }
  return null;
}

export function validatePhone(phone: string, { optional = false } = {}): string | null {
  const clean = phone.trim();
  if (optional && !clean) return null;
  if (!/^08\d{8,11}$/.test(clean)) {
    return 'No. HP / WhatsApp harus diawali 08 dan berisi 10–13 digit angka.';
  }
  return null;
}
