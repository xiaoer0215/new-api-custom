package router

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type unreadLoginBody struct{ t *testing.T }

func (b unreadLoginBody) Read([]byte) (int, error) {
	b.t.Fatal("early rejection must not read the request body")
	return 0, nil
}

func TestLoginFloodShortCircuitsBeforeBodyAndController(t *testing.T) {
	prev, enabled, site, secret := common.OptionMap, common.TurnstileCheckEnabled, common.TurnstileSiteKey, common.TurnstileSecretKey
	t.Cleanup(func() {
		common.OptionMap, common.TurnstileCheckEnabled, common.TurnstileSiteKey, common.TurnstileSecretKey = prev, enabled, site, secret
	})
	common.OptionMap = map[string]string{system_setting.BotProtectionOptionKey: `{"login_register":false,"login_flood_threshold":1}`}
	common.TurnstileCheckEnabled, common.TurnstileSiteKey, common.TurnstileSecretKey = true, "test-site", "test-secret"
	router := gin.New()
	SetApiRouter(router)
	for _, tc := range []struct{ ua, ref, want string }{
		{"Mozilla/5.0", "", "Too many requests"},
		{"short", "-", "Too many requests"},
		{"Mozilla/5.0 (Windows NT 10.0) Chrome/120.0 Safari/537.36", "https://flood.example/login", "Complete Turnstile verification to continue."},
	} {
		r := httptest.NewRequest(http.MethodPost, "/api/user/login?turnstile=", unreadLoginBody{t})
		r.Host = "flood.example"
		r.Header.Set("User-Agent", tc.ua)
		r.Header.Set("Referer", tc.ref)
		w := httptest.NewRecorder()
		router.ServeHTTP(w, r)
		require.Equal(t, http.StatusOK, w.Code)
		assert.Contains(t, w.Body.String(), `"success":false`)
		assert.Contains(t, w.Body.String(), tc.want)
	}
}

// Measure the actual Gin API chain in process. No socket, external verification,
// credential lookup or live instance is involved.
func BenchmarkLoginFloodEarlyRejection(b *testing.B) {
	previous := common.OptionMap
	b.Cleanup(func() { common.OptionMap = previous })
	raw, err := common.Marshal(system_setting.DefaultBotProtectionConfig())
	require.NoError(b, err)
	common.OptionMap = map[string]string{system_setting.BotProtectionOptionKey: string(raw)}
	router := gin.New()
	SetApiRouter(router)
	request := httptest.NewRequest(http.MethodPost, "/api/user/login?turnstile=", http.NoBody)
	request.Host = "benchmark.example"
	request.Header.Set("User-Agent", "Mozilla/5.0")
	b.ReportAllocs()
	for b.Loop() {
		response := httptest.NewRecorder()
		router.ServeHTTP(response, request)
		if response.Code != http.StatusOK || response.Body.Len() == 0 {
			b.Fatal("unexpected response from login middleware")
		}
	}
}
