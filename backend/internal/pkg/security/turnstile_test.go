package security

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"
)

type captchaTransport func(*http.Request) (*http.Response, error)

func (send captchaTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	return send(req)
}

func TestTurnstileValidatesRegistrationContext(t *testing.T) {
	cases := []struct {
		name, body string
		want       error
	}{
		{"valid", `{"success":true,"hostname":"rs.example.test","action":"register"}`, nil},
		{"wrong action", `{"success":true,"hostname":"rs.example.test","action":"login"}`, ErrCaptchaInvalid},
		{"wrong hostname", `{"success":true,"hostname":"other.example.test","action":"register"}`, ErrCaptchaInvalid},
		{"spent or expired", `{"success":false,"error-codes":["timeout-or-duplicate"]}`, ErrCaptchaInvalid},
		{"provider error", `{"success":false,"error-codes":["internal-error"]}`, ErrCaptchaUnavailable},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			v := NewTurnstileVerifier("fixture-secret", "rs.example.test", false)
			v.client.Transport = captchaTransport(func(req *http.Request) (*http.Response, error) {
				if req.URL.String() != turnstileEndpoint || req.Method != http.MethodPost {
					t.Fatalf("unexpected verification request")
				}
				if err := req.ParseForm(); err != nil || req.FormValue("response") != "fixture-token" ||
					req.FormValue("secret") != "fixture-secret" {
					t.Fatalf("verification request omitted required fields")
				}
				return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(tc.body))}, nil
			})
			if err := v.Verify(context.Background(), "fixture-token", "192.0.2.20"); !errors.Is(err, tc.want) {
				t.Fatalf("Verify() = %v, want %v", err, tc.want)
			}
		})
	}
}

func TestTurnstileDevelopmentIsLoopbackOnly(t *testing.T) {
	v := NewTurnstileVerifier("fixture-test-secret", "localhost", true)
	v.client.Transport = captchaTransport(func(*http.Request) (*http.Response, error) {
		t.Fatal("non-local verification must be rejected before contacting the provider")
		return nil, nil
	})
	if err := v.Verify(context.Background(), "fixture-token", "192.0.2.20"); !errors.Is(err, ErrCaptchaInvalid) {
		t.Fatalf("Verify() = %v, want rejected test configuration", err)
	}
}
