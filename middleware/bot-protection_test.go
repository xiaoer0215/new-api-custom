package middleware

import (
	"context"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strconv"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func setupBotProtectionHTTPTest(t *testing.T, config system_setting.BotProtectionConfig) {
	t.Helper()
	previousDB, previousMap, previousEnabled := model.DB, common.OptionMap, common.TurnstileCheckEnabled
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "bot.db")), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(&model.BotProtectionState{}))
	connection, err := db.DB()
	require.NoError(t, err)
	connection.SetMaxOpenConns(1)
	model.DB = db
	raw, err := common.Marshal(config)
	require.NoError(t, err)
	common.OptionMap = map[string]string{system_setting.BotProtectionOptionKey: string(raw)}
	common.TurnstileCheckEnabled = true
	t.Cleanup(func() {
		model.DB = previousDB
		common.OptionMap = previousMap
		common.TurnstileCheckEnabled = previousEnabled
		_ = connection.Close()
	})
}

func TestBotProtectionTurnstileScopesAreIndependent(t *testing.T) {
	config := system_setting.DefaultBotProtectionConfig()
	config.LoginRegister, config.Checkin = false, false
	setupBotProtectionHTTPTest(t, config)
	for _, test := range []struct {
		scope   string
		allowed bool
	}{
		{TurnstileLoginRegister, true}, {TurnstileAccountSecurity, false}, {TurnstileCheckin, true},
	} {
		router := gin.New()
		router.GET("/test", TurnstileCheck(test.scope), func(c *gin.Context) { c.Status(http.StatusNoContent) })
		response := httptest.NewRecorder()
		router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/test", nil))
		if test.allowed {
			assert.Equal(t, http.StatusNoContent, response.Code)
		} else {
			assert.Contains(t, response.Body.String(), `"success":false`)
		}
	}
	common.TurnstileCheckEnabled = false
	response := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(response)
	c.Request = httptest.NewRequest(http.MethodGet, "/test", nil)
	assert.True(t, CheckTurnstile(c, TurnstileAccountSecurity))
}

func TestRedemptionBrowserIdentityPersistsAcrossRequests(t *testing.T) {
	setupBotProtectionHTTPTest(t, system_setting.DefaultBotProtectionConfig())
	router := gin.New()
	var identities [2][3]string
	requestCount := 0
	router.POST("/redeem", RedemptionBrowserIdentity(), func(c *gin.Context) {
		browserID, ipHash, deviceHash := GetRedemptionIdentity(c, "stable-device-fingerprint")
		identities[requestCount] = [3]string{browserID, ipHash, deviceHash}
		requestCount++
		c.Status(http.StatusNoContent)
	})

	first := httptest.NewRecorder()
	firstRequest := httptest.NewRequest(http.MethodPost, "/redeem", nil)
	firstRequest.RemoteAddr = "192.0.2.44:12345"
	router.ServeHTTP(first, firstRequest)
	require.Equal(t, http.StatusNoContent, first.Code)
	cookies := first.Result().Cookies()
	require.Len(t, cookies, 1)
	require.True(t, cookies[0].HttpOnly)

	second := httptest.NewRecorder()
	secondRequest := httptest.NewRequest(http.MethodPost, "/redeem", nil)
	secondRequest.RemoteAddr = "192.0.2.44:12345"
	secondRequest.AddCookie(cookies[0])
	router.ServeHTTP(second, secondRequest)
	require.Equal(t, http.StatusNoContent, second.Code)
	assert.Equal(t, identities[0], identities[1])
	assert.NotEmpty(t, identities[0][0])
	assert.NotEmpty(t, identities[0][1])
	assert.NotEmpty(t, identities[0][2])
}

func TestBotProtectionCookieSurvivesIPChangesAndRejectsForgery(t *testing.T) {
	config := system_setting.DefaultBotProtectionConfig()
	config.RateLimitEnabled = true
	setupBotProtectionHTTPTest(t, config)
	identify := func(cookie *http.Cookie, ip string) (string, *httptest.ResponseRecorder) {
		response := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(response)
		c.Request = httptest.NewRequest(http.MethodGet, "/api/status", nil)
		c.Request.RemoteAddr = ip + ":1234"
		c.Request.Header.Set("X-Forwarded-Proto", "https")
		if cookie != nil {
			c.Request.AddCookie(cookie)
		}
		id, _, err := botProtectionBrowserIdentity(c)
		require.NoError(t, err)
		return id, response
	}
	first, response := identify(nil, "10.0.0.1")
	cookies := response.Result().Cookies()
	require.Len(t, cookies, 1)
	assert.True(t, cookies[0].HttpOnly)
	assert.True(t, cookies[0].Secure)
	assert.Equal(t, http.SameSiteLaxMode, cookies[0].SameSite)
	second, _ := identify(cookies[0], "10.0.0.2")
	assert.Equal(t, first, second)
	cookies[0].Value += "forged"
	third, _ := identify(cookies[0], "10.0.0.2")
	assert.NotEqual(t, first, third)
}

func TestBotProtectionHTTPReturnsCooldownAndEnvironmentRiskWithoutAccounts(t *testing.T) {
	config := system_setting.DefaultBotProtectionConfig()
	config.RateLimitEnabled, config.RecoveryGuardEnabled = true, true
	setupBotProtectionHTTPTest(t, config)
	request := func(cookie *http.Cookie, email string) *httptest.ResponseRecorder {
		response := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(response)
		c.Request = httptest.NewRequest(http.MethodGet, "/api/reset_password", nil)
		c.Request.RemoteAddr = "10.0.0.1:1234"
		if cookie != nil {
			c.Request.AddCookie(cookie)
		}
		if AllowBotProtection(c, email, "send", true) {
			c.Status(http.StatusNoContent)
		}
		c.Writer.WriteHeaderNow()
		return response
	}
	first := request(nil, "alice@example.com")
	require.Equal(t, http.StatusNoContent, first.Code)
	cookie := first.Result().Cookies()[0]
	second := request(cookie, "bob@example.com")
	assert.Equal(t, http.StatusTooManyRequests, second.Code)
	retry, err := strconv.Atoi(second.Header().Get("Retry-After"))
	require.NoError(t, err)
	assert.Positive(t, retry)
	assert.LessOrEqual(t, retry, 60)
	assert.Contains(t, second.Body.String(), "BOT-429")
	request(cookie, "carol@example.com")
	fourth := request(cookie, "dave@example.com")
	assert.Equal(t, http.StatusForbidden, fourth.Code)
	assert.Equal(t, "86400", fourth.Header().Get("Retry-After"))
	assert.Contains(t, fourth.Body.String(), "BOT-403")
	assert.Contains(t, fourth.Body.String(), "Environment security risk detected. Please try again in 24 hours.")
	assert.NotContains(t, fourth.Body.String(), "accounts")
	assert.NotContains(t, fourth.Body.String(), "a***@example.com")
	assert.NotContains(t, fourth.Body.String(), "alice@example.com")
	var states []model.BotProtectionState
	require.NoError(t, model.DB.Find(&states).Error)
	for _, state := range states {
		assert.NotContains(t, state.Payload, "alice@example.com")
		assert.NotContains(t, state.Payload, "10.0.0.1")
	}
}

func TestBotProtectionStateFailureRejectsInsteadOfBypassing(t *testing.T) {
	config := system_setting.DefaultBotProtectionConfig()
	config.RateLimitEnabled = true
	setupBotProtectionHTTPTest(t, config)
	_, err := model.BotProtectionSigningSecret(context.Background())
	require.NoError(t, err)
	require.NoError(t, model.DB.Migrator().DropTable(&model.BotProtectionState{}))
	response := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(response)
	c.Request = httptest.NewRequest(http.MethodGet, "/api/reset_password", strings.NewReader(""))
	assert.False(t, AllowBotProtection(c, "alice@example.com", "send", true))
	assert.Equal(t, http.StatusServiceUnavailable, response.Code)
	assert.Contains(t, response.Body.String(), "BOT-503")
	assert.NotContains(t, response.Body.String(), "no such table")
}
