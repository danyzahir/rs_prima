import type { CounterNumber } from '@/features/auth/types/auth.types';

export type PatientCategoryType = 'UMUM' | 'VIP';
export type SessionName = 'PAGI' | 'SIANG' | 'SORE';
export type BookingStatus = 'BOOKED' | 'CONFIRMED' | 'CANCELLED';
export type QueueStatus = 'WAITING' | 'CHECKED_IN' | 'CALLED' | 'DONE' | 'SKIPPED';

export interface PolyclinicItem {
  id: number;
  code: string;
  name: string;
  roomNumber: string;
}

export interface DoctorItem {
  id: number;
  initials: string;
  fullName: string;
  specialization: string;
  polyclinicId: number;
}

export interface QuotaSummary {
  total: number;
  booked: number;
  nextNumber: number;
}

export interface BookingQueueRecord {
  id: string;
  bookingCode: string;
  queueCode: string;
  queueNumber: number;
  counterNumber?: CounterNumber;
  patientName: string;
  identityPending?: boolean;
  nik: string;
  medicalRecordNo: string;
  birthDate: string;
  gender: '' | 'Laki-laki' | 'Perempuan';
  phone: string;
  address: string;
  patientType: PatientCategoryType;
  polyclinicId: number;
  polyclinicName: string;
  roomNumber: string;
  doctorInitials: string;
  doctorName: string;
  visitDate: string;
  practiceStart?: string;
  practiceEndsAt?: number;
  checkInOpensAt?: number;
  checkInClosesAt?: number;
  rescheduledAt?: number;
  sessionName: SessionName;
  complaint: string;
  bookingStatus: BookingStatus;
  cancellationReason?: string;
  queueStatus: QueueStatus;
  bookedTimeLabel: string;
  checkedInLabel?: string;
  callCount: number;
  lastCalledTime?: string;
  lastCalledAt?: number;
  calledByOfficer?: string;
  currentQueueCode?: string;
}

export interface BookingReschedule {
  checkInOpensAt?: number;
  visitDate: string;
  practiceStart: string;
  sessionName: SessionName;
  queueNumber: number;
  queueCode: string;
  rescheduledAt: number;
  checkInClosesAt: number;
}

export interface BookingRescheduleOffer {
  checkInOpensAt?: number;
  scheduleUid: string;
  visitDate: string;
  practiceStart: string;
}

export interface QueueCallResult {
  bookingId: string;
  queueCode: string;
  patientName: string;
  polyclinicName: string;
  roomNumber: string;
  callCount: number;
  lastCalledAt: number;
  lastCalledTime: string;
  calledByOfficer: string;
}

export interface CallLogEntry {
  id: string;
  bookingId: string;
  canRecall: boolean;
  queueCode: string;
  patientName: string;
  polyclinicName: string;
  roomNumber: string;
  destinationRecorded?: boolean;
  callNumber: number;
  statusLabel: 'Dipanggil' | 'Masuk Poli' | 'Terlewati';
  officerName: string;
  timeLabel: string;
}

export type CreateBookingInput = {
  patientType: PatientCategoryType;
  polyclinicId: number;
  visitDate: string;
  sessionName: SessionName;
  doctorInitials: string;
  scheduleUid?: string;
  practiceStart?: string;
  complaint: string;
} & ({ useAccount: true; accountUid: string } | {
  nik: string;
  patientName: string;
  birthDate: string;
  gender: 'Laki-laki' | 'Perempuan';
  phone: string;
  address: string;
});

export interface CheckInPatientInput {
  fullName: string;
  nik: string;
  birthDate: string;
  gender: 'L' | 'P';
  phone: string;
  address: string;
}
