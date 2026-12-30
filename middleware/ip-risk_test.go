package middleware

import (
	"net"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type riskFixture struct {
	guard   *ipRiskGuard
	router  *gin.Engine
	now     time.Time
	account string
	valid   bool
}

func newRiskFixture(t *testing.T, raw string) *riskFixture {
	t.Helper()
	common.OptionMapRWMutex.Lock()
	previous := common.OptionMap
	common.OptionMap = map[string]string{system_setting.IPRiskOptionKey: raw}
	common.OptionMapRWMutex.Unlock()
	t.Cleanup(func() {
		common.OptionMapRWMutex.Lock()
		common.OptionMap = previous
		common.OptionMapRWMutex.Unlock()
	})
	t.Setenv("TRUSTED_PROXIES", "192.0.2.254")
	f := &riskFixture{now: time.Unix(2000000000, 0), router: gin.New(), account: "member@example.org"}
	f.guard = &ipRiskGuard{now: func() time.Time { return f.now }}
	require.NoError(t, ConfigureTrustedProxies(f.router))
	f.router.Use(f.guard.middleware(loginProxyPrefixes()))
	f.router.POST("/api/user/login", func(c *gin.Context) {
		if IPRiskAccountBlocked(c, f.account) {
			c.Status(http.StatusTooManyRequests)
			return
		}
		RecordIPRiskCredentials(c, f.valid)
		c.Status(http.StatusAccepted)
	})
	for _, path := range []string{"/api/user/login/2fa", "/api/user/register", "/v1/chat/completions"} {
		f.router.POST(path, func(c *gin.Context) { c.Status(http.StatusAccepted) })
	}
	return f
}

func (f *riskFixture) call(path, ip string, headers ...string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodPost, path, nil)
	req.RemoteAddr = net.JoinHostPort(ip, "443")
	for i := 0; i < len(headers); i += 2 {
		req.Header.Add(headers[i], headers[i+1])
	}
	w := httptest.NewRecorder()
	f.router.ServeHTTP(w, req)
	return w
}

func TestIPRiskStaticScopeAndTrustedRegion(t *testing.T) {
	f := newRiskFixture(t, `{"enabled":true,"observe_only":false,"allowlist":["198.51.100.1"],"blocklist":["198.51.100.0/24"],"blocked_countries":["US"]}`)
	f.valid = true
	const endpoint = "/api/user/login"
	assert.Equal(t, http.StatusAccepted, f.call(endpoint, "198.51.100.1").Code)
	for _, path := range []string{"/api/user/login/2fa", "/api/user/register", "/v1/chat/completions"} {
		assert.Equal(t, http.StatusAccepted, f.call(path, "198.51.100.2").Code)
	}
	assert.Contains(t, f.call(endpoint+"?turnstile=", "198.51.100.2").Body.String(), `"success":false`)
	assert.Equal(t, http.StatusAccepted, f.call(endpoint, "203.0.113.9", "CF-IPCountry", "US").Code)
	assert.Contains(t, f.call(endpoint, "192.0.2.254", "CF-Connecting-IP", "203.0.113.9", "CF-IPCountry", "US").Body.String(), `"success":false`)
	snapshot := f.guard.snapshot()
	assert.Equal(t, uint64(4), snapshot.Attempts)
	assert.Equal(t, uint64(2), snapshot.Blocked)
	require.Len(t, snapshot.Events, 2)
	assert.Equal(t, "country", snapshot.Events[0].Reason)
	assert.Equal(t, "203.0.113.9", snapshot.Events[0].IP)
	assert.Equal(t, "blocklist", snapshot.Events[1].Reason)
}

func TestIPRiskObservationDoesNotTransferSanctions(t *testing.T) {
	f := newRiskFixture(t, `{"enabled":true,"observe_only":true,"login_failures":1}`)
	const path, ip = "/api/user/login", "192.0.2.5"
	require.Equal(t, http.StatusAccepted, f.call(path, ip).Code)
	snapshot := f.guard.snapshot()
	assert.Empty(t, snapshot.Bans)
	assert.Equal(t, uint64(1), snapshot.Observed)
	assert.Zero(t, snapshot.Blocked)
	common.OptionMapRWMutex.Lock()
	common.OptionMap[system_setting.IPRiskOptionKey] = `{"enabled":true,"observe_only":false,"login_failures":1}`
	common.OptionMapRWMutex.Unlock()
	require.Equal(t, http.StatusAccepted, f.call(path, ip).Code)
	assert.Contains(t, f.call(path, ip).Body.String(), `"success":false`)
	snapshot = f.guard.snapshot()
	require.Len(t, snapshot.Bans, 1)
	assert.Equal(t, "failures", snapshot.Bans[0].Reason)
	assert.Equal(t, uint64(2), snapshot.Failures)
	assert.Equal(t, uint64(1), snapshot.Blocked)
	require.True(t, f.guard.release(snapshot.Bans[0].ID))
	require.Equal(t, http.StatusAccepted, f.call(path, ip).Code)
	assert.False(t, f.guard.release(snapshot.Bans[0].ID), "stale id must not lift the new ban")
	assert.Len(t, f.guard.snapshot().Bans, 1)
}

func TestIPRiskAccountLockIsIndependentOfNetworkAndResetsOnSuccess(t *testing.T) {
	f := newRiskFixture(t, `{"enabled":true,"observe_only":false,"login_failures":0,"account_failures":2,"account_lock_seconds":30}`)
	const endpoint = "/api/user/login"
	require.Equal(t, http.StatusAccepted, f.call(endpoint, "192.0.2.1").Code)
	f.valid = true
	require.Equal(t, http.StatusAccepted, f.call(endpoint, "192.0.2.2").Code)
	f.valid = false
	require.Equal(t, http.StatusAccepted, f.call(endpoint, "192.0.2.3").Code)
	assert.Empty(t, f.guard.snapshot().Bans)
	f.account = " Member@EXAMPLE.ORG "
	require.Equal(t, http.StatusAccepted, f.call(endpoint, "192.0.2.4").Code)
	f.now = f.now.Add(29 * time.Second)
	assert.Equal(t, http.StatusTooManyRequests, f.call(endpoint, "192.0.2.5").Code)
	snapshot := f.guard.snapshot()
	require.Len(t, snapshot.Bans, 1)
	assert.Equal(t, "account", snapshot.Bans[0].Kind)
	raw, err := common.Marshal(snapshot)
	require.NoError(t, err)
	assert.NotContains(t, string(raw), "example.org")
	assert.NotContains(t, string(raw), "EXAMPLE.ORG")
	f.now = f.now.Add(time.Second)
	require.Equal(t, http.StatusAccepted, f.call(endpoint, "192.0.2.5").Code)
	assert.Empty(t, f.guard.snapshot().Bans)
}

func TestIPRiskAttemptsAggregateIPv6AndExpire(t *testing.T) {
	f := newRiskFixture(t, `{"enabled":true,"observe_only":false,"login_attempts":1,"attempt_window_seconds":10}`)
	f.valid = true
	const endpoint = "/api/user/login"
	require.Equal(t, http.StatusAccepted, f.call(endpoint, "2001:db8:1::1").Code)
	f.now = f.now.Add(10 * time.Second)
	require.Equal(t, http.StatusAccepted, f.call(endpoint, "2001:db8:1::2").Code)
	assert.Contains(t, f.call(endpoint, "2001:db8:1::3").Body.String(), `"success":false`)
	require.Equal(t, http.StatusAccepted, f.call(endpoint, "2001:db8:2::3").Code)
	snapshot := f.guard.snapshot()
	require.Len(t, snapshot.Bans, 1)
	assert.Equal(t, "2001:db8:1::/64", snapshot.Bans[0].Target)
	assert.Equal(t, "attempts", snapshot.Bans[0].Reason)
}
