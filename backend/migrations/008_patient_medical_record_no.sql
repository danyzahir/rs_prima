-- Nomor lama tetap dipakai. Nomor baru dibuat sekali saat pasien disimpan.
CREATE SEQUENCE patient_rm_seq OWNED BY patients.medical_record_no;

CREATE FUNCTION assign_patient_rm() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    prefix text := 'RM-' || to_char(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta', 'YYYYMMDD') || '-';
    suffix text;
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF NEW.medical_record_no IS DISTINCT FROM OLD.medical_record_no THEN
            RAISE EXCEPTION 'Nomor rekam medis tidak dapat diubah';
        END IF;
        RETURN NEW;
    END IF;

    -- Skip numbers issued by the old random generator, including archived records.
    LOOP
        suffix := nextval('patient_rm_seq')::text;
        NEW.medical_record_no := prefix || lpad(suffix, greatest(4, length(suffix)), '0');
        EXIT WHEN NOT EXISTS (SELECT 1 FROM patients WHERE medical_record_no = NEW.medical_record_no);
    END LOOP;
    RETURN NEW;
END;
$$;

CREATE TRIGGER patients_assign_rm
BEFORE INSERT OR UPDATE OF medical_record_no ON patients
FOR EACH ROW EXECUTE FUNCTION assign_patient_rm();
