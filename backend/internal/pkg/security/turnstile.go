package security

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/netip"
	"net/url"
	"strings"
	"time"
)

var (
	ErrCaptchaInvalid     = errors.New("verifikasi CAPTCHA tidak valid atau sudah kedaluwarsa")
	ErrCaptchaUnavailable = errors.New("layanan verifikasi CAPTCHA sedang tidak tersedia")
)

const turnstileEndpoint = "https://challenges.cloudflare.com/turnstile/v0/siteverify"

type TurnstileVerifier struct {
	client   *http.Client
	secret   string
	hostname string
	testing  bool
}

func NewTurnstileVerifier(secret, hostname string, testing bool) *TurnstileVerifier {
	return &TurnstileVerifier{
		client: &http.Client{
			Timeout: 5 * time.Second,
			CheckRedirect: func(*http.Request, []*http.Request) error {
				return http.ErrUseLastResponse
			},
		},
		secret:   secret,
		hostname: hostname,
		testing:  testing,
	}
}

func (v *TurnstileVerifier) Verify(ctx context.Context, token, peerIP string) error {
	if token == "" || len(token) > 2048 {
		return ErrCaptchaInvalid
	}
	if v.secret == "" {
		return ErrCaptchaUnavailable
	}
	if v.testing {
		peer, err := netip.ParseAddr(peerIP)
		if err != nil || !peer.Unmap().IsLoopback() {
			return ErrCaptchaInvalid
		}
	}

	form := url.Values{"secret": {v.secret}, "response": {token}}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, turnstileEndpoint, strings.NewReader(form.Encode()))
	if err != nil {
		return ErrCaptchaUnavailable
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	res, err := v.client.Do(req)
	if err != nil {
		return ErrCaptchaUnavailable
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return ErrCaptchaUnavailable
	}

	var result struct {
		Success  bool     `json:"success"`
		Hostname string   `json:"hostname"`
		Action   string   `json:"action"`
		Errors   []string `json:"error-codes"`
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, 8192)).Decode(&result); err != nil {
		return ErrCaptchaUnavailable
	}
	for _, code := range result.Errors {
		switch code {
		case "internal-error", "invalid-input-secret", "missing-input-secret":
			return ErrCaptchaUnavailable
		}
	}
	if !result.Success {
		return ErrCaptchaInvalid
	}
	// Cloudflare test responses omit the action and report their own hostname.
	if !v.testing && (result.Action != "register" || !strings.EqualFold(result.Hostname, v.hostname)) {
		return ErrCaptchaInvalid
	}
	return nil
}
