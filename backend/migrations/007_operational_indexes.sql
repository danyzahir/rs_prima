CREATE INDEX IF NOT EXISTS idx_bookings_patient_owner ON bookings (booked_by_patient_user_id) WHERE is_deleted = FALSE;
CREATE INDEX IF NOT EXISTS idx_queue_call_logs_time ON queue_call_logs (called_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_users_active_lookup ON users (username, is_deleted, is_active);
CREATE INDEX IF NOT EXISTS idx_patients_nik_rm ON patients (nik, medical_record_no) WHERE is_deleted = FALSE;
CREATE INDEX IF NOT EXISTS idx_schedules_date ON schedules (practice_date, doctor_id, polyclinic_id) WHERE is_deleted = FALSE;
CREATE INDEX IF NOT EXISTS idx_schedules_doctor_date_start ON schedules (doctor_id, practice_date, start_time);
CREATE INDEX IF NOT EXISTS idx_bookings_code ON bookings (booking_code, schedule_id) WHERE is_deleted = FALSE;
CREATE INDEX IF NOT EXISTS idx_bookings_live_schedule ON bookings (schedule_id) WHERE NOT is_deleted AND booking_status <> 'CANCELLED';
CREATE INDEX IF NOT EXISTS idx_queues_schedule_status ON queues (schedule_id, queue_status, priority_level, queue_number) WHERE is_deleted = FALSE;
