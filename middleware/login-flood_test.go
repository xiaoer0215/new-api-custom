package middleware

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type loginFloodTransport func(*http.Request) (*http.Response, error)

func (f loginFloodTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	return f(req)
}

type floodLoginFixture struct {
	g        *loginFloodGuard
	router   *gin.Engine
	now      time.Time
	verified int
}

func newFloodLoginFixture(t *testing.T, config system_setting.BotProtectionConfig) *floodLoginFixture {
	t.Helper()
	prevMap, prevEnabled, prevSite, prevSecret, prevHTTP := common.OptionMap, common.TurnstileCheckEnabled, common.TurnstileSiteKey, common.TurnstileSecretKey, turnstileClient
	prevRedis := common.RedisEnabled
	t.Cleanup(func() {
		common.OptionMap, common.TurnstileCheckEnabled, common.TurnstileSiteKey, common.TurnstileSecretKey, turnstileClient = prevMap, prevEnabled, prevSite, prevSecret, prevHTTP
		common.RedisEnabled = prevRedis
	})
	raw, err := common.Marshal(config)
	require.NoError(t, err)
	common.OptionMap = map[string]string{system_setting.BotProtectionOptionKey: string(raw)}
	common.TurnstileCheckEnabled, common.TurnstileSiteKey, common.TurnstileSecretKey = true, "test-site", "test-secret"
	common.RedisEnabled = false
	f := &floodLoginFixture{now: time.Unix(2000000000, 0), router: gin.New()}
	f.g = newLoginFloodGuard(func() time.Time { return f.now })
	turnstileClient = &http.Client{Transport: loginFloodTransport(func(req *http.Request) (*http.Response, error) {
		f.verified++
		require.NoError(t, req.ParseForm())
		data, err := common.Marshal(gin.H{"success": req.PostForm.Get("response") == "verified"})
		require.NoError(t, err)
		return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(string(data)))}, nil
	})}
	t.Setenv("TRUSTED_PROXIES", "192.0.2.25")
	require.NoError(t, ConfigureTrustedProxies(f.router))
	f.router.Use(f.g.middleware(loginProxyPrefixes()))
	accepted := func(c *gin.Context) { c.String(http.StatusAccepted, c.ClientIP()) }
	f.router.POST("/api/user/login", AnonymousRequestBodyLimit(), TurnstileCheck(TurnstileLoginRegister), LoginFailureChallengeCheck(), accepted)
	for _, path := range []string{"/api/user/login/2fa", "/api/user/login/passkey/begin", "/api/oauth/test", "/v1/chat/completions"} {
		f.router.POST(path, accepted)
	}
	return f
}

func (f *floodLoginFixture) submit(host, ip, ua, token string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(http.MethodPost, "/api/user/login?turnstile="+token, nil)
	r.Host = host
	r.RemoteAddr = ip + ":1234"
	r.Header.Set("User-Agent", ua)
	if ua == browserLoginUA {
		r.Header.Set("Referer", "https://"+host+"/login")
	}
	w := httptest.NewRecorder()
	f.router.ServeHTTP(w, r)
	return w
}

const browserLoginUA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36"

func TestLoginFloodIsolatedSlidingWindowAndRecovery(t *testing.T) {
	config := system_setting.DefaultBotProtectionConfig()
	config.LoginRegister = false
	config.LoginFloodThreshold = 2
	f := newFloodLoginFixture(t, config)
	const host = "first.example"
	for _, ip := range []string{"192.0.2.1", "192.0.2.2"} {
		w := f.submit("FIRST.example:443", ip, "Mozilla/5.0", "")
		require.Equal(t, http.StatusOK, w.Code)
		assert.Contains(t, w.Body.String(), `"success":false`)
	}
	assert.Equal(t, http.StatusAccepted, f.submit(host, "192.0.2.4", browserLoginUA, "").Code)
	f.now = f.now.Add(10 * time.Second)
	f.submit(host, "192.0.2.3", "Mozilla/5.0", "")
	assert.False(t, f.g.stats(config)[0].Active, "the first two events have aged out")
	f.submit(host, "192.0.2.4", "Mozilla/5.0", "")
	f.submit(host, "192.0.2.5", "Mozilla/5.0", "")
	rows := f.g.stats(config)
	require.Len(t, rows, 1)
	assert.Equal(t, host, rows[0].Host)
	assert.EqualValues(t, 5, rows[0].Suspicious)
	assert.EqualValues(t, 5, rows[0].Rejected)
	assert.EqualValues(t, 6, rows[0].Attempts)
	assert.True(t, rows[0].Active)
	assert.Equal(t, f.now.Unix()+300, rows[0].ActiveUntil)
	assert.Contains(t, f.submit(host, "192.0.2.6", browserLoginUA, "").Body.String(), "Complete Turnstile verification")
	assert.Equal(t, http.StatusAccepted, f.submit("second.example", "192.0.2.6", browserLoginUA, "").Code)
	assert.Contains(t, f.submit(host, "192.0.2.6", browserLoginUA, "invalid").Body.String(), "verification failed")
	assert.Equal(t, http.StatusAccepted, f.submit(host, "192.0.2.6", browserLoginUA, "verified").Code)
	assert.Equal(t, 2, f.verified)
	f.now = f.now.Add(9 * time.Second)
	f.submit(host, "192.0.2.7", "Mozilla/5.0", "")
	f.now = f.now.Add(299 * time.Second)
	assert.Contains(t, f.submit(host, "192.0.2.6", browserLoginUA, "").Body.String(), "Complete Turnstile verification")
	f.now = f.now.Add(time.Second)
	assert.False(t, f.g.stats(config)[0].Active)
	assert.Equal(t, http.StatusAccepted, f.submit(host, "192.0.2.6", browserLoginUA, "").Code)
	assert.EqualValues(t, 2, f.g.stats(config)[0].Challenges)
}

func TestLoginFloodVerifiedOnceAndNoScriptScore(t *testing.T) {
	config := system_setting.DefaultBotProtectionConfig()
	config.LoginFailureChallenge = true
	config.LoginFailureThreshold = 1
	f := newFloodLoginFixture(t, config)
	w := f.submit("first.example", "192.0.2.6", "Mozilla/5.0", "verified")
	require.Equal(t, http.StatusAccepted, w.Code)
	assert.Equal(t, 1, f.verified)
	assert.Zero(t, f.g.stats(config)[0].Suspicious)
	w = f.submit("first.example", "192.0.2.6", "Mozilla/5.0", "invalid")
	assert.Contains(t, w.Body.String(), "verification failed")
	assert.EqualValues(t, 1, f.g.stats(config)[0].Suspicious)
	assert.Equal(t, 2, f.verified)
}

func TestLoginFloodProxyBoundariesAndLocalLimits(t *testing.T) {
	config := system_setting.DefaultBotProtectionConfig()
	config.LoginRegister = false
	config.LoginFloodIPLimit = 1
	config.LoginFloodExcludedHosts = []string{"exempt.example"}
	f := newFloodLoginFixture(t, config)
	forwarded := func(peer, host, ua string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(http.MethodPost, "/api/user/login", nil)
		r.Host = "origin.example"
		r.RemoteAddr = peer + ":1234"
		r.Header.Set("X-Forwarded-Host", host)
		r.Header.Set("X-Forwarded-For", "203.0.113.22")
		r.Header.Set("CF-Connecting-IP", "198.51.100.123")
		r.Header.Set("User-Agent", ua)
		w := httptest.NewRecorder()
		f.router.ServeHTTP(w, r)
		return w
	}
	assert.Equal(t, "192.0.2.17", forwarded("192.0.2.17", "exempt.example", browserLoginUA).Body.String())
	assert.Contains(t, forwarded("192.0.2.17", "exempt.example", "Mozilla/5.0").Body.String(), "Too many requests")
	assert.Equal(t, "198.51.100.123", forwarded("192.0.2.25", "EXEMPT.example:443", "Mozilla/5.0").Body.String())
	assert.Equal(t, "198.51.100.123", forwarded("192.0.2.25", "a.example", browserLoginUA).Body.String())
	assert.Contains(t, forwarded("192.0.2.25", "a.example", browserLoginUA).Body.String(), "Too many requests")
	assert.Equal(t, http.StatusAccepted, forwarded("192.0.2.25", "b.example", browserLoginUA).Code)
	assert.Len(t, f.g.stats(config), 3)
}

func TestLoginFloodSwitchesAndScope(t *testing.T) {
	for _, tc := range []struct {
		name                                                                         string
		enabled, fast, independent, cross, auto, stats, ready, wantBlock, wantVerify bool
	}{
		{"disabled", false, true, true, true, true, true, true, false, false},
		{"shared", true, true, false, true, true, true, true, true, true},
		{"no stats", true, true, false, true, true, false, true, true, true},
		{"no quick rejection", true, false, false, true, true, true, true, false, true},
		{"no escalation", true, true, false, true, false, true, true, true, false},
		{"no detection", true, true, false, false, true, true, true, true, false},
		{"no site key", true, true, false, true, true, true, false, true, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			config := system_setting.DefaultBotProtectionConfig()
			config.LoginRegister = false
			config.LoginFloodThreshold = 1
			config.LoginFloodEnabled, config.LoginFloodFastReject, config.LoginFloodPerHost = tc.enabled, tc.fast, tc.independent
			config.LoginFloodCrossIP, config.LoginFloodAutoChallenge, config.LoginFloodStatsEnabled = tc.cross, tc.auto, tc.stats
			f := newFloodLoginFixture(t, config)
			if !tc.ready {
				common.TurnstileSiteKey = ""
			}
			assert.Equal(t, tc.wantBlock, f.submit("a.example", "192.0.2.1", "Mozilla/5.0", "").Code == http.StatusOK)
			f.submit("a.example", "192.0.2.2", "Mozilla/5.0", "")
			w := f.submit("b.example", "192.0.2.3", browserLoginUA, "")
			assert.Equal(t, tc.wantVerify, strings.Contains(w.Body.String(), "Complete Turnstile verification"))
			assert.Equal(t, tc.enabled && tc.stats, len(f.g.stats(config)) > 0)
			for _, path := range []string{"/api/user/login/2fa", "/api/user/login/passkey/begin", "/api/oauth/test", "/v1/chat/completions"} {
				w = httptest.NewRecorder()
				f.router.ServeHTTP(w, httptest.NewRequest(http.MethodPost, path, nil))
				assert.Equal(t, http.StatusAccepted, w.Code)
			}
		})
	}
}
