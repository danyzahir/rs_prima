package postgres

import "testing"

func TestParsePatientBirthDate(t *testing.T) {
	for _, test := range []struct{ input, want string }{
		{"17/05/1992", "1992-05-17"},
		{"1993-09-03", "1993-09-03"},
		{"29/02/2000", "2000-02-29"},
		{"", ""},
		{"29/02/2001", ""},
		{"9999-01-01", ""},
	} {
		got, err := parsePatientBirthDate(test.input)
		if got != test.want || (err != nil) != (test.want == "") {
			t.Errorf("parsePatientBirthDate(%q) = %q, %v; want %q", test.input, got, err, test.want)
		}
	}
}
