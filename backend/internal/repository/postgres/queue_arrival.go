package postgres

// Bring both windows forward if an early cutoff would otherwise leave UMUM less than 15 minutes.
const vipCheckInOpensAt = `GREATEST(s.practice_date::timestamp,
	LEAST(s.practice_date + s.start_time, ` + checkInClosesAtJakarta + ` - INTERVAL '105 minutes'))`

func checkInOpensAtMillis(patientCategory string) string {
	return `(EXTRACT(EPOCH FROM ((CASE WHEN ` + patientCategory + ` = 'VIP' THEN ` + vipCheckInOpensAt + `
		ELSE GREATEST(` + vipCheckInOpensAt + `, LEAST(` + vipCheckInOpensAt + ` + INTERVAL '90 minutes',
			` + checkInClosesAtJakarta + ` - INTERVAL '15 minutes')) END) AT TIME ZONE 'Asia/Jakarta')) * 1000)::bigint`
}
