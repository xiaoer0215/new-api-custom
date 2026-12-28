package controller

import (
	"strings"
	"sync"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
)

var botProtectionSettingsMutex sync.Mutex

type botProtectionSettingsRequest struct {
	Enabled   bool                               `json:"enabled"`
	SiteKey   string                             `json:"site_key"`
	SecretKey *string                            `json:"secret_key"`
	Policy    system_setting.BotProtectionConfig `json:"policy"`
}

func GetBotProtectionSettings(c *gin.Context) {
	common.OptionMapRWMutex.RLock()
	enabled, siteKey, configured := common.TurnstileCheckEnabled, common.TurnstileSiteKey, common.TurnstileSecretKey != ""
	common.OptionMapRWMutex.RUnlock()
	policy := system_setting.GetBotProtectionConfig()
	common.ApiSuccess(c, gin.H{
		"enabled": enabled, "site_key": siteKey, "secret_configured": configured,
		"policy": policy, "login_stats": middleware.GetLoginProtectionStats(),
		"login_flood_stats": middleware.GetLoginFloodStats(policy),
	})
}

func UpdateBotProtectionSettings(c *gin.Context) {
	request := botProtectionSettingsRequest{
		Policy: system_setting.DefaultBotProtectionConfig(),
	}
	if err := common.DecodeJson(c.Request.Body, &request); err != nil {
		common.ApiErrorMsg(c, "Invalid bot protection configuration")
		return
	}
	policy, err := common.Marshal(request.Policy)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if _, err = system_setting.ParseBotProtectionConfig(string(policy)); err != nil {
		common.ApiErrorMsg(c, err.Error())
		return
	}
	if len(request.SiteKey) > 256 || (request.SecretKey != nil && len(*request.SecretKey) > 256) {
		common.ApiErrorMsg(c, "Turnstile key is too long")
		return
	}
	botProtectionSettingsMutex.Lock()
	defer botProtectionSettingsMutex.Unlock()
	common.OptionMapRWMutex.RLock()
	secret := common.TurnstileSecretKey
	common.OptionMapRWMutex.RUnlock()
	if request.SecretKey != nil && strings.TrimSpace(*request.SecretKey) != "" {
		secret = strings.TrimSpace(*request.SecretKey)
	}
	request.SiteKey = strings.TrimSpace(request.SiteKey)
	if request.Enabled && (request.SiteKey == "" || secret == "") {
		common.ApiErrorMsg(c, "Configure both Turnstile Site Key and Secret Key before enabling verification")
		return
	}
	if request.Policy.LoginFailureChallenge && (!request.Enabled || request.SiteKey == "" || secret == "") {
		common.ApiErrorMsg(c, "Enable and configure Turnstile before enabling the failed-login challenge")
		return
	}
	values := map[string]string{system_setting.BotProtectionOptionKey: string(policy), "TurnstileSiteKey": request.SiteKey, "TurnstileSecretKey": secret, "TurnstileCheckEnabled": "false"}
	if request.Enabled {
		values["TurnstileCheckEnabled"] = "true"
	}
	if err := model.UpdateOptionsBulk(values); err != nil {
		common.ApiError(c, err)
		return
	}
	GetBotProtectionSettings(c)
}
