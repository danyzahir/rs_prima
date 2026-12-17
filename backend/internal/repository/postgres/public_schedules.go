package postgres

import "context"

type PublicPracticeHours struct {
	PolyclinicName string  `json:"polyclinicName"`
	DoctorName     string  `json:"doctorName"`
	Days           []int32 `json:"days"`
	Start          string  `json:"start"`
	End            string  `json:"end"`
}

func (r *AdminRepository) CountActivePolyclinicsAndDoctors(ctx context.Context) (int, int, error) {
	var polyclinics, doctors int
	err := r.pool.QueryRow(ctx, `
		SELECT (SELECT COUNT(*) FROM polyclinics WHERE is_active AND NOT is_deleted),
		       (SELECT COUNT(*) FROM doctors WHERE is_active AND NOT is_deleted)`).Scan(&polyclinics, &doctors)
	return polyclinics, doctors, err
}

func (r *AdminRepository) ListPublicPracticeHours(ctx context.Context) ([]PublicPracticeHours, error) {
	const query = `
		WITH practice_window AS (
			SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date AS today
		)
		SELECT p.name, d.full_name, TO_CHAR(s.start_time, 'HH24:MI'), TO_CHAR(s.end_time, 'HH24:MI'),
		       ARRAY_AGG(DISTINCT EXTRACT(ISODOW FROM s.practice_date)::int
		                 ORDER BY EXTRACT(ISODOW FROM s.practice_date)::int)
		FROM schedules s
		JOIN doctors d ON d.id = s.doctor_id
		JOIN polyclinics p ON p.id = s.polyclinic_id
		CROSS JOIN practice_window
		WHERE ` + practiceAvailable + ` AND NOT s.booking_closed
		  AND s.practice_date BETWEEN practice_window.today AND practice_window.today + 6
		GROUP BY p.id, d.id, s.start_time, s.end_time
		ORDER BY p.name, p.id, d.full_name, d.id, s.start_time, s.end_time`
	rows, err := r.pool.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	hours := make([]PublicPracticeHours, 0)
	for rows.Next() {
		var entry PublicPracticeHours
		if err := rows.Scan(&entry.PolyclinicName, &entry.DoctorName, &entry.Start, &entry.End, &entry.Days); err != nil {
			return nil, err
		}
		hours = append(hours, entry)
	}
	return hours, rows.Err()
}
