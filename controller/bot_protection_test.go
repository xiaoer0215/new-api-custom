package controller

import (
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestBotProtectionSettingsPreserveSecretAndRejectPartialInvalidSaves(t *testing.T) {
	previousDB, previousMap := model.DB, common.OptionMap
	previousEnabled, previousSite, previousSecret := common.TurnstileCheckEnabled, common.TurnstileSiteKey, common.TurnstileSecretKey
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "options.db")), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(&model.Option{}, &model.SystemTask{}))
	connection, err := db.DB()
	require.NoError(t, err)
	model.DB, common.OptionMap = db, map[string]string{}
	common.TurnstileCheckEnabled, common.TurnstileSiteKey, common.TurnstileSecretKey = false, "", ""
	t.Cleanup(func() {
		model.DB, common.OptionMap = previousDB, previousMap
		common.TurnstileCheckEnabled, common.TurnstileSiteKey, common.TurnstileSecretKey = previousEnabled, previousSite, previousSecret
		_ = connection.Close()
	})
	request := botProtectionSettingsRequest{Enabled: true, SiteKey: "public-site", Policy: system_setting.DefaultBotProtectionConfig()}
	send := func() string {
		body, err := common.Marshal(request)
		require.NoError(t, err)
		response := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(response)
		c.Request = httptest.NewRequest(http.MethodPut, "/api/option/bot-protection", strings.NewReader(string(body)))
		UpdateBotProtectionSettings(c)
		return response.Body.String()
	}
	assert.Contains(t, send(), `"success":false`, "cannot enable without a secret")
	var count int64
	require.NoError(t, db.Model(&model.Option{}).Count(&count).Error)
	assert.Zero(t, count)
	secret := "private-turnstile-secret"
	request.SecretKey = &secret
	request.Policy.LoginRegister = false
	request.Policy.LoginFloodExcludedHosts = []string{"safe.example"}
	request.Policy.LoginFloodThreshold = 75
	response := send()
	assert.Contains(t, response, `"success":true`)
	assert.Contains(t, response, `"secret_configured":true`)
	assert.NotContains(t, response, secret)
	assert.False(t, system_setting.GetBotProtectionConfig().LoginRegister)
	assert.Contains(t, response, `"login_flood_stats":`)
	assert.Contains(t, response, `"login_flood_threshold":75`)
	assert.Equal(t, []string{"safe.example"}, system_setting.GetBotProtectionConfig().LoginFloodExcludedHosts)
	request.Policy.LoginFloodExcludedHosts = []string{"https://invalid.example/path"}
	assert.Contains(t, send(), `"success":false`)
	assert.Equal(t, []string{"safe.example"}, system_setting.GetBotProtectionConfig().LoginFloodExcludedHosts)
	request.Policy.LoginFloodExcludedHosts = []string{}
	empty := ""
	request.SecretKey, request.SiteKey = &empty, "new-public-site"
	assert.Contains(t, send(), `"success":true`)
	assert.Equal(t, secret, common.TurnstileSecretKey)
	request.SiteKey, request.Policy.SameIPHourlyLimit = "must-not-save", 0
	assert.Contains(t, send(), `"success":false`)
	assert.Equal(t, "new-public-site", common.TurnstileSiteKey)
	assert.Equal(t, 3, system_setting.GetBotProtectionConfig().SameIPHourlyLimit)
	responseRecorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(responseRecorder)
	GetBotProtectionSettings(c)
	assert.NotContains(t, responseRecorder.Body.String(), secret)
	assert.Contains(t, responseRecorder.Body.String(), `"site_key":"new-public-site"`)
}

func TestLoginFloodBrowserCanStillCreateSession(t *testing.T) {
	t.Setenv("TEST_SECURITY_DIALECT", "sqlite")
	user, _ := setupSecurityEnrollmentTest(t)
	prev, login, turnstile := common.OptionMap, common.PasswordLoginEnabled, common.TurnstileCheckEnabled
	t.Cleanup(func() {
		common.OptionMap, common.PasswordLoginEnabled, common.TurnstileCheckEnabled = prev, login, turnstile
	})
	common.OptionMap = map[string]string{system_setting.BotProtectionOptionKey: `{"login_register":false}`}
	common.PasswordLoginEnabled, common.TurnstileCheckEnabled = true, true
	router := gin.New()
	router.POST("/api/user/login", middleware.LoginFloodProtection(), middleware.LoginRateLimit(),
		middleware.AnonymousRequestBodyLimit(), middleware.TurnstileCheck(middleware.TurnstileLoginRegister),
		middleware.LoginFailureChallengeCheck(), middleware.LoginValidationConcurrencyLimit(), Login)
	var queries int
	require.NoError(t, model.DB.Callback().Query().Before("gorm:query").Register("count_login_queries", func(tx *gorm.DB) { queries++ }))
	t.Cleanup(func() { _ = model.DB.Callback().Query().Remove("count_login_queries") })
	for _, browser := range []bool{false, true} {
		request := httptest.NewRequest(http.MethodPost, "/api/user/login?turnstile=", strings.NewReader(`{"username":"enrollment-user","password":"enrollment-password"}`))
		request.Host = "browser-flow.example"
		request.Header.Set("Content-Type", "application/json")
		request.Header.Set("User-Agent", "Mozilla/5.0")
		if browser {
			request.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0 Safari/537.36")
			request.Header.Set("Referer", "https://browser-flow.example/login")
		}
		response := httptest.NewRecorder()
		router.ServeHTTP(response, request)
		require.Equal(t, http.StatusOK, response.Code)
		var result struct {
			Success bool `json:"success"`
			Data    struct {
				AccessToken string `json:"access_token"`
				User        struct {
					ID int `json:"id"`
				} `json:"user"`
			} `json:"data"`
		}
		require.NoError(t, common.Unmarshal(response.Body.Bytes(), &result))
		require.Equal(t, browser, result.Success)
		if !browser {
			assert.Zero(t, queries)
			assert.Empty(t, result.Data.AccessToken)
			continue
		}
		assert.NotEmpty(t, result.Data.AccessToken)
		assert.Equal(t, user.Id, result.Data.User.ID)
	}
}
