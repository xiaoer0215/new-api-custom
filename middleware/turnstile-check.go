package middleware

import (
	"net/http"
	"net/url"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
)

type turnstileCheckResponse struct {
	Success bool `json:"success"`
}

const (
	TurnstileLoginRegister   = "login_register"
	TurnstileAccountSecurity = "account_security"
	TurnstileCheckin         = "checkin"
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
		}
	}
	if common.TurnstileCheckEnabled && scopeEnabled {
		response := c.Query("turnstile")
		if response == "" {
			c.JSON(http.StatusOK, gin.H{
				"success": false,
				"message": "Turnstile token 为空",
			})
			c.Abort()
			return false
		}
		client := &http.Client{Timeout: 10 * time.Second}
		rawRes, err := client.PostForm("https://challenges.cloudflare.com/turnstile/v0/siteverify", url.Values{
			"secret":   {common.TurnstileSecretKey},
			"response": {response},
			"remoteip": {c.ClientIP()},
		})
		if err != nil {
			common.SysLog(err.Error())
			c.JSON(http.StatusOK, gin.H{
				"success": false,
				"message": err.Error(),
			})
			c.Abort()
			return false
		}
		defer rawRes.Body.Close()
		var res turnstileCheckResponse
		err = common.DecodeJson(rawRes.Body, &res)
		if err != nil {
			common.SysLog(err.Error())
			c.JSON(http.StatusOK, gin.H{
				"success": false,
				"message": err.Error(),
			})
			c.Abort()
			return false
		}
		if !res.Success {
			c.JSON(http.StatusOK, gin.H{
				"success": false,
				"message": "Turnstile 校验失败，请刷新重试！",
			})
			c.Abort()
			return false
		}
	}
	return true
}
