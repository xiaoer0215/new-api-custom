package middleware

import (
	"crypto/hmac"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

const browserProtectionCookie = "bot_browser"

// Set a persistent, server-signed browser identity before the first protected submission.
func BotProtectionBrowser() gin.HandlerFunc {
	return func(c *gin.Context) {
		config := system_setting.GetBotProtectionConfig()
		if config.RateLimitEnabled || config.RecoveryGuardEnabled {
			if _, _, err := botProtectionBrowserIdentity(c); err != nil {
				common.SysError("bot browser identity: " + err.Error())
			}
		}
		c.Next()
	}
}

func RedemptionBrowserIdentity() gin.HandlerFunc {
	return func(c *gin.Context) {
		browser, secret, err := botProtectionBrowserIdentity(c)
		if err != nil {
			common.SysError("redemption browser identity: " + err.Error())
			c.JSON(http.StatusServiceUnavailable, gin.H{"success": false, "message": "Security identity is temporarily unavailable. Please try again later."})
			c.Abort()
			return
		}
		c.Set("redemption_browser_identity", browser)
		c.Set("redemption_identity_secret", secret)
		c.Next()
	}
}

func GetRedemptionIdentity(c *gin.Context, deviceFingerprint string) (browserID, ipHash, deviceHash string) {
	secret := c.GetString("redemption_identity_secret")
	if secret == "" {
		return "", "", ""
	}
	browserID = c.GetString("redemption_browser_identity")
	deviceFingerprint = strings.TrimSpace(deviceFingerprint)
	if len(deviceFingerprint) > 256 {
		deviceFingerprint = deviceFingerprint[:256]
	}
	clientIP := strings.TrimSpace(c.ClientIP())
	if browserID == "" || clientIP == "" || deviceFingerprint == "" {
		return browserID, "", ""
	}
	ipHash = common.GenerateHMACWithKey([]byte(secret), "ip:"+clientIP)
	deviceHash = common.GenerateHMACWithKey([]byte(secret), "client-device:"+deviceFingerprint)
	return browserID, ipHash, deviceHash
}

func botProtectionBrowserIdentity(c *gin.Context) (string, string, error) {
	if identity, ok := c.Get("bot_browser_identity"); ok {
		return identity.(string), c.GetString("bot_browser_secret"), nil
	}
	secret, err := model.BotProtectionSigningSecret(c.Request.Context())
	if err != nil {
		return "", "", err
	}
	value, _ := c.Cookie(browserProtectionCookie)
	parts := strings.Split(value, ".")
	id := ""
	if len(parts) == 2 && len(parts[0]) == 36 && len(parts[1]) == 64 {
		expected := common.GenerateHMACWithKey([]byte(secret), "browser:"+parts[0])
		if hmac.Equal([]byte(expected), []byte(parts[1])) {
			id = parts[0]
		}
	}
	if id == "" {
		id = uuid.NewString()
		value = id + "." + common.GenerateHMACWithKey([]byte(secret), "browser:"+id)
		c.SetSameSite(http.SameSiteLaxMode)
		secure := c.Request.TLS != nil || strings.EqualFold(strings.TrimSpace(strings.Split(c.GetHeader("X-Forwarded-Proto"), ",")[0]), "https")
		c.SetCookie(browserProtectionCookie, value, 365*24*3600, "/", "", secure, true)
	}
	identity := common.GenerateHMACWithKey([]byte(secret), "identity:"+id)
	c.Set("bot_browser_identity", identity)
	c.Set("bot_browser_secret", secret)
	return identity, secret, nil
}

// operation separates email sending from changing credentials: sending a code must not block using it.
func AllowBotProtection(c *gin.Context, account, operation string, recovery bool) bool {
	config := system_setting.GetBotProtectionConfig()
	if !config.RateLimitEnabled && !(config.RecoveryGuardEnabled && recovery) {
		return true
	}
	browser, secret, err := botProtectionBrowserIdentity(c)
	if err != nil {
		return botProtectionUnavailable(c, err)
	}
	normalized := strings.ToLower(strings.TrimSpace(account))
	label := "***"
	if local, domain, ok := strings.Cut(normalized, "@"); ok && local != "" {
		label = string([]rune(local)[:1]) + "***@" + domain
	}
	decision, err := model.TakeBotProtectionAllowance(c.Request.Context(), model.BotProtectionRequest{
		Browser: browser, IP: common.GenerateHMACWithKey([]byte(secret), "ip:"+c.ClientIP()),
		Account: common.GenerateHMACWithKey([]byte(secret), "account:"+normalized), Label: label, Operation: operation, Recovery: recovery,
	}, config, time.Now().Unix())
	if err != nil {
		return botProtectionUnavailable(c, err)
	}
	if decision.Code == "" {
		return true
	}
	status := http.StatusTooManyRequests
	message := fmt.Sprintf("Too many requests. Retry in %d seconds.", decision.RetryAfter)
	if decision.Code == "BOT-403" {
		status = http.StatusForbidden
		hours := max(int64(1), (decision.RetryAfter+3599)/3600)
		message = fmt.Sprintf("Environment security risk detected. Please try again in %d hours.", hours)
	}
	c.Header("Retry-After", strconv.FormatInt(decision.RetryAfter, 10))
	c.JSON(status, gin.H{"success": false, "code": decision.Code, "message": message, "retry_after": decision.RetryAfter})
	c.Abort()
	return false
}

func botProtectionUnavailable(c *gin.Context, err error) bool {
	common.SysError("bot protection: " + err.Error())
	c.JSON(http.StatusServiceUnavailable, gin.H{"success": false, "code": "BOT-503", "message": "Security verification is temporarily unavailable. Please try again later."})
	c.Abort()
	return false
}
