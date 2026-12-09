package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestLimitQueueReadsSharesCapacityAndReleasesSlots(t *testing.T) {
	limit := LimitQueueReads(1, 2*time.Second)
	started := make(chan bool, 1)
	release := make(chan struct{})
	defer func() {
		select {
		case <-release:
		default:
			close(release)
		}
	}()
	first := limit(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, hasDeadline := r.Context().Deadline()
		started <- hasDeadline
		<-release
		w.WriteHeader(http.StatusOK)
	}))
	second := limit(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	done := make(chan struct{})
	go func() {
		defer close(done)
		first.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/queue/state", nil))
	}()
	select {
	case deadline := <-started:
		if !deadline {
			t.Fatal("polling request has no deadline")
		}
	case <-time.After(2 * time.Second):
		t.Fatal("first polling request did not start")
	}

	overload := httptest.NewRecorder()
	second.ServeHTTP(overload, httptest.NewRequest(http.MethodGet, "/queue/tv", nil))
	if overload.Code != http.StatusServiceUnavailable || overload.Header().Get("Retry-After") == "" {
		t.Fatalf("overload response = %d with Retry-After %q", overload.Code, overload.Header().Get("Retry-After"))
	}
	close(release)
	<-done
	recovered := httptest.NewRecorder()
	second.ServeHTTP(recovered, httptest.NewRequest(http.MethodGet, "/queue/tv", nil))
	if recovered.Code != http.StatusOK {
		t.Fatalf("status after releasing a slot = %d", recovered.Code)
	}
}
