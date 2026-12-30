package controller

import (
	"crypto/sha256"
	"fmt"
	"net/http"
	"sync"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
)

var ipRiskSettingsMutex sync.Mutex

func ipRiskRevision(config system_setting.IPRiskConfig) string {
	// The configuration contains only booleans, integers and string lists.
	data, _ := common.Marshal(config)
	return fmt.Sprintf("%x", sha256.Sum256(data))
}

func GetIPRisk(c *gin.Context) {
	cfg := system_setting.GetIPRiskConfig()
	policy := system_setting.GetBotProtectionConfig()
	common.OptionMapRWMutex.RLock()
	ready := common.TurnstileCheckEnabled && common.TurnstileSiteKey != "" && common.TurnstileSecretKey != ""
	common.OptionMapRWMutex.RUnlock()
	common.ApiSuccess(c, gin.H{
		"config": cfg, "revision": ipRiskRevision(cfg),
		"runtime":            middleware.GetIPRiskSnapshot(),
		"login_stats":        middleware.GetLoginProtectionStats(),
		"hosts":              middleware.GetLoginFloodStats(policy),
		"flood_enabled":      policy.LoginFloodEnabled,
		"host_stats_enabled": policy.LoginFloodEnabled && policy.LoginFloodStatsEnabled,
		"turnstile_ready":    ready,
		"auto_challenge":     ready && policy.LoginFloodAutoChallenge,
	})
}

func UpdateIPRiskRules(c *gin.Context) {
	var request struct {
		Config   *system_setting.IPRiskConfig `json:"config"`
		Revision string                       `json:"revision"`
	}
	if err := common.DecodeJson(http.MaxBytesReader(c.Writer, c.Request.Body, 40<<10), &request); err != nil || request.Config == nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	raw, err := common.Marshal(request.Config)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	cfg, err := system_setting.ParseIPRiskConfig(string(raw))
	if err != nil {
		common.ApiErrorMsg(c, "Check the IP addresses, country codes and limits.")
		return
	}
	if cfg.Enabled && !cfg.ObserveOnly && middleware.IPRiskBlocksCurrentClient(c, cfg) {
		common.ApiErrorMsg(c, "These rules would block your current address.")
		return
	}

	ipRiskSettingsMutex.Lock()
	defer ipRiskSettingsMutex.Unlock()
	if request.Revision != ipRiskRevision(system_setting.GetIPRiskConfig()) {
		common.ApiErrorMsg(c, "Rules changed. Refresh and try again.")
		return
	}
	normalized, err := common.Marshal(cfg)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if err := model.UpdateOptionsBulk(map[string]string{system_setting.IPRiskOptionKey: string(normalized)}); err != nil {
		common.ApiError(c, err)
		return
	}
	GetIPRisk(c)
}

func ReleaseIPRiskBan(c *gin.Context) {
	var request struct {
		ID string `json:"id"`
	}
	if err := common.DecodeJson(http.MaxBytesReader(c.Writer, c.Request.Body, 1024), &request); err != nil || request.ID == "" || len(request.ID) > 64 {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	if !middleware.ReleaseIPRiskBan(request.ID) {
		common.ApiErrorMsg(c, "This restriction has already expired.")
		return
	}
	GetIPRisk(c)
}
