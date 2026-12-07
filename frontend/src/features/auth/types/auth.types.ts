import { z } from 'zod';

/** Role enum synced 1:1 with schema.dbml `users.role`. */
export const UserRoleSchema = z.enum(['ADMIN', 'PETUGAS_LOKET', 'PERAWAT', 'DOKTER', 'USER']);
export type UserRole = z.infer<typeof UserRoleSchema>;
export type CounterNumber = 'Loket 1' | 'Loket 2';

export const LoginSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3, 'Masukkan email atau username minimal 3 karakter.')
    .max(120, 'Email atau username terlalu panjang.'),
  password: z
    .string()
    .min(8, 'Kata sandi minimal 8 karakter.')
    .max(128, 'Kata sandi maksimal 128 karakter.'),
});

export type LoginInput = z.infer<typeof LoginSchema>;

export interface PatientIdentity {
  nik: string;
  birthDate: string;
  gender: '' | 'L' | 'P';
  phone: string;
  address: string;
}

export interface AuthenticatedUser {
  uid: string;
  username: string;
  email: string | null;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  polyclinicId?: number;
  polyclinicName?: string;
  counterNumber?: CounterNumber;
  patientIdentity?: PatientIdentity;
}

export interface LoginResponse {
  user: AuthenticatedUser;
  redirectPath: string;
}
