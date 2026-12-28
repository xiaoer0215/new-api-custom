package middleware

import (
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
)

var turnstileClient = &http.Client{
	Timeout: 10 * time.Second,
	CheckRedirect: func(_ *http.Request, _ []*http.Request) error {
		return http.ErrUseLastResponse
	},
}

const (
	TurnstileLoginRegister   = "login_register"
	TurnstileAccountSecurity = "account_security"
	TurnstileCheckin         = "checkin"
	TurnstileLoginFailures   = "login_failures"
	TurnstileLoginFlood      = "login_flood"
)

func TurnstileCheck(scopes ...string) gin.HandlerFunc {
	return func(c *gin.Context) {
		CheckTurnstile(c, scopes...)
		if !c.IsAborted() {
			c.Next()
		}
	}
}

// Also usable after decoding a mixed-purpose endpoint, such as PUT /user/self.
func CheckTurnstile(c *gin.Context, scopes ...string) bool {
	if len(scopes) > 0 && scopes[0] == TurnstileLoginRegister && c.GetString("turnstile_verified_scope") == TurnstileLoginFlood {
		return true
	}
	config := system_setting.GetBotProtectionConfig()
	scopeEnabled := true
	if len(scopes) > 0 {
		switch scopes[0] {
		case TurnstileLoginRegister:
			scopeEnabled = config.LoginRegister
		case TurnstileAccountSecurity:
			scopeEnabled = config.AccountSecurity
		case TurnstileCheckin:
			scopeEnabled = config.Checkin
		case TurnstileLoginFailures:
			scopeEnabled = config.LoginFailureChallenge
		}
	}
	common.OptionMapRWMutex.RLock()
	enabled, secret := common.TurnstileCheckEnabled, common.TurnstileSecretKey
	common.OptionMapRWMutex.RUnlock()
	if !enabled || !scopeEnabled {
		return true
	}
	token := strings.TrimSpace(c.Query("turnstile"))
	if token == "" {
		common.ApiErrorT(c, "Turnstile token is empty")
		c.Abort()
		return false
	}
	if !verifyTurnstile(c, secret, token) {
		common.ApiErrorT(c, "Turnstile verification failed, please refresh and try again!")
		c.Abort()
		return false
	}
	if len(scopes) > 0 {
		c.Set("turnstile_verified_scope", scopes[0])
	}
	return true
}

func verifyTurnstile(c *gin.Context, secret, token string) bool {
	if strings.TrimSpace(secret) == "" || len(token) > 2048 {
		return false
	}
	form := url.Values{
		"secret":   {secret},
		"response": {token},
		"remoteip": {c.ClientIP()},
	}
	req, err := http.NewRequestWithContext(c.Request.Context(), http.MethodPost,
		"https://challenges.cloudflare.com/turnstile/v0/siteverify", strings.NewReader(form.Encode()))
	if err != nil {
		return false
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	resp, err := turnstileClient.Do(req)
	if err != nil {
		common.SysError(common.LogText("Turnstile verification request failed"))
		return false
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		common.SysError(common.LogText("Turnstile verification returned HTTP %d", resp.StatusCode))
		return false
	}
	var result struct {
		Success bool `json:"success"`
	}
	return common.DecodeJsonBody(io.LimitReader(resp.Body, 64<<10), &result) == nil && result.Success
}
