package common

import (
	"io"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func setupPoolDelivery(t *testing.T, channels ...EmailRelay) {
	t.Helper()
	previous, oldPool := OptionMap, siteEmailScheduler
	cf, resend := cloudflareEmailClient.Transport, resendEmailClient.Transport
	t.Cleanup(func() {
		OptionMap, siteEmailScheduler = previous, oldPool
		cloudflareEmailClient.Transport, resendEmailClient.Transport = cf, resend
	})
	siteEmailScheduler = &emailScheduler{}
	cfg := EmailPoolConfig{Enabled: true, Strategy: "failover", Channels: channels}
	require.NoError(t, cfg.Prepare(EmailPoolConfig{}))
	cfg.Revision = 1
	data, err := Marshal(cfg)
	require.NoError(t, err)
	OptionMap = map[string]string{EmailPoolOptionKey: string(data), "EmailProvider": "resend", "ResendApiKey": "fake-resend", "ResendFrom": "main@example.org"}
}

func TestEmailPoolDeliveryAndResend(t *testing.T) {
	for _, tc := range []struct {
		name          string
		status        int
		body          string
		first, second string
		failed        bool
	}{
		{"Cloudflare first then another route for resend", 200, `{"success":true,"result":{"message_id":"a"}}`, "cf", "primary", false},
		{"free plan fallback and cooldown", 403, `{"success":false,"errors":[{"code":10208}]}`, "cf primary", "primary", false},
		{"throttle fallback and cooldown", 429, "", "cf primary", "primary", false},
		{"recipient rejection does not poison channel", 400, `{"success":false,"errors":[{"code":10205}]}`, "cf", "cf", true},
		{"lost acceptance does not duplicate delivery", 200, "{}", "cf", "primary", true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			setupPoolDelivery(t, EmailRelay{ID: "cf", Name: "CF", Enabled: true, Type: "cloudflare", Weight: 1, From: "sender@example.org", Secret: "fake-token", AccountID: strings.Repeat("1", 32)})
			var calls []string
			cloudflareEmailClient.Transport = cloudflareRoundTrip(func(req *http.Request) (*http.Response, error) {
				calls = append(calls, "cf")
				return &http.Response{StatusCode: tc.status, Body: io.NopCloser(strings.NewReader(tc.body))}, nil
			})
			resendEmailClient.Transport = cloudflareRoundTrip(func(req *http.Request) (*http.Response, error) {
				calls = append(calls, "primary")
				return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(`{"id":"b"}`))}, nil
			})
			err := SendAuthEmail("Verification", "user@example.org", "123456")
			assert.Equal(t, tc.failed, err != nil)
			require.Equal(t, tc.first, strings.Join(calls, " "))
			calls = nil
			err = SendAuthEmail("Verification", "user@example.org", "654321")
			assert.Equal(t, tc.second == "cf", err != nil)
			require.Equal(t, tc.second, strings.Join(calls, " "))
			calls = nil
			require.NoError(t, SendEmail("Notification", "user@example.org", "balance"))
			require.Equal(t, []string{"primary"}, calls)
			snapshot, err := GetEmailPoolSnapshot()
			require.NoError(t, err)
			require.NotEmpty(t, snapshot.History)
			assert.Equal(t, "notification", snapshot.History[0].Kind)
			raw, err := Marshal(snapshot)
			require.NoError(t, err)
			for _, private := range []string{"user@example.org", "123456", "fake-token", "fake-resend"} {
				assert.NotContains(t, string(raw), private)
			}
		})
	}
}

func TestEmailPoolFallbackToLocalSMTP(t *testing.T) {
	server := newFakeSMTPServerWithSTARTTLSAdvertisement(t, false)
	defer server.close()
	setupPoolDelivery(t, EmailRelay{ID: "backup", Name: "Backup", Type: "smtp", Priority: 10, Weight: 1, Enabled: true, From: "backup@example.org", Host: server.host, Port: server.port, Security: "none"})
	resendEmailClient.Transport = cloudflareRoundTrip(func(req *http.Request) (*http.Response, error) {
		return &http.Response{StatusCode: 429, Body: io.NopCloser(strings.NewReader("{}"))}, nil
	})
	require.NoError(t, SendEmail("Notice", "user@example.org", "<p>Message</p>"))
	select {
	case message := <-server.messages:
		assert.Contains(t, message, "backup@example.org")
		assert.Contains(t, message, "<p>Message</p>")
	default:
		t.Fatal("server did not accept the message")
	}
	snapshot, err := GetEmailPoolSnapshot()
	require.NoError(t, err)
	require.Len(t, snapshot.History, 2)
	assert.Equal(t, "backup", snapshot.History[0].ID)
	assert.Equal(t, "failed", snapshot.History[1].Outcome)
}

func TestEmailPoolManualTestNeverFallsBack(t *testing.T) {
	setupPoolDelivery(t, EmailRelay{ID: "cf", Name: "CF", Type: "cloudflare", Weight: 1, From: "sender@example.org", Secret: "mock", AccountID: strings.Repeat("c", 32)})
	count := 0
	cloudflareEmailClient.Transport = cloudflareRoundTrip(func(req *http.Request) (*http.Response, error) {
		count++
		return &http.Response{StatusCode: 403, Body: io.NopCloser(strings.NewReader(`{"success":false,"errors":[{"code":10208}]}`))}, nil
	})
	resendEmailClient.Transport = cloudflareRoundTrip(func(req *http.Request) (*http.Response, error) {
		t.Fatal("the primary provider must not receive a test for another route")
		return nil, io.ErrUnexpectedEOF
	})
	require.Error(t, SendEmailPoolTest("cf", 0, "user@example.org", "test", "test"))
	require.Error(t, SendEmailPoolTest("cf", 1, "first@example.org;second@example.org", "test", "test"))
	require.EqualError(t, SendEmailPoolTest("cf", 1, "user@example.org", "test", "test"), "Cloudflare requires a verified recipient")
	require.Equal(t, 1, count)
	snapshot, err := GetEmailPoolSnapshot()
	require.NoError(t, err)
	require.Len(t, snapshot.History, 1)
	assert.Equal(t, "test", snapshot.History[0].Kind)
	assert.Equal(t, "plan", snapshot.History[0].Outcome)
}

func TestEmailPoolWeightedLimitsAndRecovery(t *testing.T) {
	now := time.Unix(1740000000, 0)
	first := emailRoute{EmailRelay: EmailRelay{ID: "a", Enabled: true, Type: "smtp", Weight: 7, PerMinute: 7, PerHour: 8}}
	second := emailRoute{EmailRelay: EmailRelay{ID: "b", Enabled: true, Type: "smtp", Weight: 3, PerMinute: 3, PerHour: 3}}
	s := emailDeliverySettings{config: EmailPoolConfig{Strategy: "weighted"}, routes: []emailRoute{first, second}}
	p := new(emailScheduler)
	counts := map[string]int{}
	for range 10 {
		route, ok := p.reserve(s, "notification", [32]byte{}, nil, now)
		require.True(t, ok)
		counts[route.ID]++
		p.complete(route.ID, "notification", "success", [32]byte{}, now)
	}
	assert.Equal(t, map[string]int{"a": 7, "b": 3}, counts)
	_, ok := p.reserve(s, "notification", [32]byte{}, nil, now)
	assert.False(t, ok)
	r, ok := p.reserve(s, "notification", [32]byte{}, nil, now.Add(time.Minute))
	require.True(t, ok)
	assert.Equal(t, "a", r.ID)
	_, ok = p.reserve(s, "notification", [32]byte{}, nil, now.Add(2*time.Minute))
	assert.False(t, ok)
	health, _ := p.snapshot(s.routes, now.Add(time.Hour))
	assert.Zero(t, health[0].Success)
	assert.False(t, health[1].Limited)
	p.complete("a", "notification", "auth", [32]byte{}, now.Add(time.Hour))
	s.routes = s.routes[:1]
	_, ok = p.reserve(s, "notification", [32]byte{}, nil, now.Add(69*time.Minute))
	assert.False(t, ok)
	_, ok = p.reserve(s, "notification", [32]byte{}, nil, now.Add(70*time.Minute))
	assert.True(t, ok)
	_, ok = p.reserve(s, "notification", [32]byte{}, nil, now.Add(70*time.Minute))
	assert.False(t, ok, "only a single recovery probe can run")
	p.complete("a", "notification", "success", [32]byte{}, now.Add(70*time.Minute))
	_, ok = p.reserve(s, "notification", [32]byte{}, nil, now.Add(70*time.Minute))
	assert.True(t, ok)
}

func TestEmailPoolConcurrentLimit(t *testing.T) {
	p := new(emailScheduler)
	s := emailDeliverySettings{routes: []emailRoute{{EmailRelay: EmailRelay{ID: "one", Enabled: true, Type: "smtp", Weight: 1, PerMinute: 1}}}}
	var wg sync.WaitGroup
	slots := make(chan bool, 2)
	for range 2 {
		wg.Go(func() {
			_, ok := p.reserve(s, "notification", [32]byte{}, nil, time.Unix(1740000000, 0))
			slots <- ok
		})
	}
	wg.Wait()
	assert.NotEqual(t, <-slots, <-slots)
}
