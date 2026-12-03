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

export function validatePhone(phone: string): string | null {
  const clean = phone.trim();
  if (!/^08\d{8,11}$/.test(clean)) {
    return 'No. HP / WhatsApp wajib diawali 08 dan berisi 10–13 digit angka.';
  }
  return null;
}
