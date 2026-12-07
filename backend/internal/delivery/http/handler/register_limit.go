package handler

import (
	"net"
	"net/http"
	"net/netip"
	"strconv"
	"sync"
	"time"

	"rs-prima-backend/internal/pkg/response"
)

const (
	authAttemptLimit  = 10
	authAttemptWindow = 5 * time.Minute
	maxAuthClients    = 4096
)

type authAttempts struct {
	count int
	until time.Time
}

type authLimiter struct {
	mu        sync.Mutex
	clients   map[string]authAttempts
	nextSweep time.Time
}

func authClient(remoteAddr string) (peerIP, key string) {
	host, _, err := net.SplitHostPort(remoteAddr)
	if err != nil {
		host = remoteAddr
	}
	ip, err := netip.ParseAddr(host)
	if err != nil {
		return "", "unknown"
	}
	ip = ip.Unmap().WithZone("")
	if ip.Is6() {
		return ip.String(), netip.PrefixFrom(ip, 64).Masked().String()
	}
	return ip.String(), ip.String()
}

func (l *authLimiter) retryAfter(key string, now time.Time) time.Duration {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.clients == nil {
		l.clients = make(map[string]authAttempts)
	}
	if !now.Before(l.nextSweep) {
		for client, attempts := range l.clients {
			if !now.Before(attempts.until) {
				delete(l.clients, client)
			}
		}
		l.nextSweep = now.Add(time.Minute)
	}
	attempts, seen := l.clients[key]
	if !seen && len(l.clients) >= maxAuthClients {
		return l.nextSweep.Sub(now)
	}
	if !now.Before(attempts.until) {
		attempts = authAttempts{until: now.Add(authAttemptWindow)}
	}
	if attempts.count >= authAttemptLimit {
		return attempts.until.Sub(now)
	}
	attempts.count++
	l.clients[key] = attempts
	return 0
}
func allowAuthAttempt(w http.ResponseWriter, limiter *authLimiter, key string) bool {
	retry := limiter.retryAfter(key, time.Now())
	if retry <= 0 {
		return true
	}
	w.Header().Set("Retry-After", strconv.FormatInt(int64((retry+time.Second-1)/time.Second), 10))
	response.Error(w, http.StatusTooManyRequests, "terlalu banyak percobaan; coba lagi beberapa menit")
	return false
}
