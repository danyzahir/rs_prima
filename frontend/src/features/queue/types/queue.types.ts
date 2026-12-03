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
  patientName: string;
  nik: string;
  medicalRecordNo: string;
  birthDate: string;
  gender: 'Laki-laki' | 'Perempuan';
  phone: string;
  address: string;
  patientType: PatientCategoryType;
  polyclinicId: number;
  polyclinicName: string;
  roomNumber: string;
  doctorInitials: string;
  doctorName: string;
  visitDate: string;
  sessionName: SessionName;
  complaint: string;
  bookingStatus: BookingStatus;
  cancellationReason?: string;
  queueStatus: QueueStatus;
  bookedTimeLabel: string;
  checkedInLabel?: string;
  callCount: number;
  lastCalledTime?: string;
  calledByOfficer?: string;
}

export interface CallLogEntry {
  id: string;
  queueCode: string;
  patientName: string;
  polyclinicName: string;
  roomNumber: string;
  callNumber: number;
  statusLabel: 'Dipanggil' | 'Masuk Poli' | 'Terlewati';
  officerName: string;
  timeLabel: string;
}

export interface CreateBookingInput {
  patientType: PatientCategoryType;
  nik: string;
  medicalRecordNo: string;
  patientName: string;
  birthDate: string;
  gender: 'Laki-laki' | 'Perempuan';
  phone: string;
  address: string;
  polyclinicId: number;
  visitDate: string;
  sessionName: SessionName;
  doctorInitials: string;
  complaint: string;
}
