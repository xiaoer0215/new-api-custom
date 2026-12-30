package controller

import (
	"errors"
	"fmt"
	"html"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
)

type securityKeySetupRequest struct {
	SecurityKey        string `json:"security_key"`
	ConfirmSecurityKey string `json:"confirm_security_key"`
	CurrentSecurityKey string `json:"current_security_key"`
	VerificationCode   string `json:"verification_code"`
	Recovery           bool   `json:"recovery"`
}

func sendSecurityKeyLockAlert(user *model.User, origin string) {
	if user == nil || strings.TrimSpace(user.Email) == "" {
		return
	}
	content := fmt.Sprintf(`<div style="font-family:Arial,sans-serif;line-height:1.7"><h2>Security key alert</h2><p>Your security key was entered incorrectly five times and has been locked for 24 hours.</p><p>This may indicate an unauthorized attempt to use your wallet balance. No red packet was sent. Please review your account security and recent login sessions.</p><p>Security settings: <a href="%s/security">%s/security</a></p><p>If this was you, wait for the lock to expire. The lock cannot be bypassed by changing browsers or devices.</p></div>`, html.EscapeString(strings.TrimRight(origin, "/")), html.EscapeString(strings.TrimRight(origin, "/")))
	if err := common.SendEmail("Security key locked - security alert", user.Email, content); err != nil {
		common.SysError("failed to send security key lock alert: " + err.Error())
	}
}

type redPacketVerificationRequest struct {
	TotalQuota int `json:"total_quota"`
}

func SendRedPacketVerificationCode(c *gin.Context) {
	var req redPacketVerificationRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiError(c, err)
		return
	}
	threshold := common.QuotaFromFloat(50 * common.QuotaPerUnit)
	if req.TotalQuota <= threshold || req.TotalQuota > common.QuotaFromFloat(1000*common.QuotaPerUnit) {
		common.ApiErrorMsg(c, "email verification is only required for red packets over $50")
		return
	}
	user, err := model.GetUserById(c.GetInt("id"), false)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	email := strings.TrimSpace(user.Email)
	if email == "" {
		common.ApiErrorMsg(c, "bind an email address before sending a large red packet")
		return
	}
	if !middleware.AllowBotProtection(c, email, "send", false) {
		return
	}
	code := common.GenerateVerificationCode(6)
	if err := model.StoreRedPacketVerificationCode(user.Id, email, code, req.TotalQuota); err != nil {
		common.ApiError(c, err)
		return
	}
	content := buildEmailVerificationContent(common.SystemName, common.Logo, code, common.VerificationValidMinutes, requestEmailOrigin(c))
	if err := common.SendAuthEmail("Confirm a large wallet balance transfer", email, content); err != nil {
		common.ApiErrorMsg(c, "failed to send verification email")
		return
	}
	common.ApiSuccess(c, gin.H{"sent": true})
}

func GetSecurityKeyStatus(c *gin.Context) {
	user, err := model.GetUserById(c.GetInt("id"), false)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	hasKey, err := model.HasSecurityKey(user.Id)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	attemptsRemaining, lockedUntil, err := model.SecurityKeyAttemptStatus(user.Id)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"has_security_key": hasKey, "has_email": strings.TrimSpace(user.Email) != "", "locked_until": lockedUntil, "attempts_remaining": attemptsRemaining})
}

func SendSecurityKeyCode(c *gin.Context) {
	user, err := model.GetUserById(c.GetInt("id"), false)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	email := strings.TrimSpace(user.Email)
	if email == "" {
		common.ApiErrorMsg(c, "bind an email address before setting a security key")
		return
	}
	if lockedUntil, lockErr := model.SecurityKeyLockedUntil(user.Id); lockErr != nil {
		common.ApiError(c, lockErr)
		return
	} else if lockedUntil > 0 {
		common.ApiErrorMsg(c, "security key is locked; retry in 24 hours")
		return
	}
	if !middleware.AllowBotProtection(c, email, "send", false) {
		return
	}
	code := common.GenerateVerificationCode(6)
	if err := model.StoreSecurityKeyCode(user.Id, email, code); err != nil {
		common.ApiError(c, err)
		return
	}
	content := buildEmailVerificationContent(common.SystemName, common.Logo, code, common.VerificationValidMinutes, requestEmailOrigin(c))
	if err := common.SendAuthEmail("Security key verification code", email, content); err != nil {
		_ = model.DeleteSecurityKeyCode(user.Id, code)
		common.ApiErrorMsg(c, "failed to send verification email")
		return
	}
	common.ApiSuccess(c, gin.H{"sent": true})
}

func SetSecurityKey(c *gin.Context) {
	var req securityKeySetupRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiError(c, err)
		return
	}
	if strings.TrimSpace(req.SecurityKey) != req.ConfirmSecurityKey {
		common.ApiErrorMsg(c, "security keys do not match")
		return
	}
	if err := model.ValidateSecurityKey(req.SecurityKey); err != nil {
		if errors.Is(err, model.ErrSecurityKeyTooSimple) {
			common.ApiErrorMsg(c, "security key is too simple")
		} else {
			common.ApiErrorMsg(c, "security key must be 6-10 non-space characters")
		}
		return
	}
	user, err := model.GetUserById(c.GetInt("id"), false)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if strings.TrimSpace(user.Email) == "" {
		common.ApiErrorMsg(c, "bind an email address before setting a security key")
		return
	}
	hasKey, err := model.HasSecurityKey(user.Id)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if !middleware.AllowBotProtection(c, user.Email, "change", false) {
		return
	}
	if hasKey && !req.Recovery {
		if err := model.VerifySecurityKey(user.Id, req.CurrentSecurityKey); err != nil {
			switch {
			case errors.Is(err, model.ErrSecurityKeyIncorrect):
				common.ApiErrorMsg(c, "current security key is incorrect")
			case errors.Is(err, model.ErrSecurityKeyLocked):
				common.ApiErrorMsg(c, "security key is locked; retry in 24 hours")
			case errors.Is(err, model.ErrSecurityKeyJustLocked):
				sendSecurityKeyLockAlert(user, requestEmailOrigin(c))
				recordUserSecurityAudit(c, user.Id, "user.payment_password_locked", map[string]any{"duration_hours": 24})
				common.ApiErrorMsg(c, "security key is locked for 24 hours; a security alert was sent by email")
			default:
				common.ApiError(c, err)
			}
			return
		}
	}
	if err := model.ConfirmSecurityKey(user.Id, user.Email, req.SecurityKey, strings.TrimSpace(req.VerificationCode)); err != nil {
		if errors.Is(err, model.ErrSecurityKeyLocked) {
			common.ApiErrorMsg(c, "security key is locked; retry in 24 hours")
		} else if errors.Is(err, model.ErrSecurityKeyIncorrect) {
			common.ApiErrorMsg(c, "verification code is incorrect or expired")
		} else {
			common.ApiError(c, err)
		}
		return
	}
	recordUserSecurityAudit(c, user.Id, "user.security_key_set", nil)
	common.ApiSuccess(c, gin.H{"configured": true})
}
