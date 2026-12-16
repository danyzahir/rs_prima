import type { CounterNumber, UserRole } from '@/features/auth/types/auth.types';
import type { PatientCategoryType, SessionName } from '@/features/queue/types/queue.types';

export interface MasterDoctorRecord {
  id: string;
  initials: string;
  fullName: string;
  polyclinicName: string;
  roomNumber: string;
  specialization: string;
  username: string;
  isActive: boolean;
}

export interface MasterPolyclinicRecord {
  id: number;
  code: string;
  name: string;
  description: string;
  roomNumber: string;
  floor: string;
  doctorCount: number;
  isActive: boolean;
}

export interface MasterScheduleRecord {
  id: string;
  doctorInitials: string;
  doctorName: string;
  specialization: string;
  polyclinicName: string;
  roomShort: string;
  practiceDate: string;
  sessionName: SessionName;
  timeRange: string;
  bookingClosesAt?: number;
  checkInClosesAt?: number;
  bookingCutoffTime?: string;
  checkInCutoffTime?: string;
  umumBooked: number;
  umumTotal: number;
  vipBooked: number;
  vipTotal: number;
  isActive: boolean;
  bookingClosed?: boolean;
  repeatWeekly?: boolean;
}

export interface WeeklyPatternInput {
  doctorInitials: string;
  polyclinicName: string;
  sessionName: SessionName;
  timeRange: string;
  bookingCutoffTime: string;
  checkInCutoffTime: string;
  weekStart: string;
  weekdays: number[];
  umumTotal: number;
  vipTotal: number;
  repeatWeekly: boolean;
  replaceExisting: boolean;
}

export interface MasterPatientRecord {
  id: string;
  medicalRecordNo: string;
  fullName: string;
  nik: string;
  category: PatientCategoryType;
  gender: 'L' | 'P';
  birthDate: string;
  phone: string;
  address: string;
}

export interface MasterUserAccountRecord {
  id: string;
  username: string;
  email: string;
  fullName: string;
  subtitle: string;
  role: UserRole;
  polyclinicId?: number;
  polyclinicName?: string;
  counterNumber?: CounterNumber;
  isActive: boolean;
  lastLoginLabel: string;
}
