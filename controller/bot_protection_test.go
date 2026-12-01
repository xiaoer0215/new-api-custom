package controller

import (
	"net/http"
	"net/http/httptest"
	"path/filepath"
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

func TestBotProtectionSettingsPreserveSecretAndRejectPartialInvalidSaves(t *testing.T) {
	previousDB, previousMap := model.DB, common.OptionMap
	previousEnabled, previousSite, previousSecret := common.TurnstileCheckEnabled, common.TurnstileSiteKey, common.TurnstileSecretKey
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "options.db")), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(&model.Option{}))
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
	response := send()
	assert.Contains(t, response, `"success":true`)
	assert.Contains(t, response, `"secret_configured":true`)
	assert.NotContains(t, response, secret)
	assert.False(t, system_setting.GetBotProtectionConfig().LoginRegister)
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
