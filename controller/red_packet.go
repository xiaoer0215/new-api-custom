package controller

import (
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
)

type redPacketRequest struct {
	Title                     string            `json:"title" binding:"required,max=200"`
	Description               string            `json:"description" binding:"max=2000"`
	TitleI18n                 map[string]string `json:"title_i18n"`
	DescriptionI18n           map[string]string `json:"description_i18n"`
	TotalQuota                int               `json:"total_quota" binding:"gt=0"`
	PacketCount               int               `json:"packet_count" binding:"gt=0,lte=200"`
	StartAt                   int64             `json:"start_at"`
	ExpireAt                  int64             `json:"expire_at"`
	Template                  int               `json:"template" binding:"omitempty,gte=1,lte=6"`
	MinRegistrationDays       int               `json:"min_registration_days" binding:"gte=0,lte=3650"`
	MinConsumedQuota          int               `json:"min_consumed_quota" binding:"gte=0"`
	EligibilityMode           string            `json:"eligibility_mode" binding:"omitempty,oneof=any all"`
	AllowedGroups             string            `json:"allowed_groups" binding:"max=2000"`
	WhitelistUserIds          string            `json:"whitelist_user_ids" binding:"max=4000"`
	BlacklistUserIds          string            `json:"blacklist_user_ids" binding:"max=4000"`
	PreventDuplicateIP        *bool             `json:"prevent_duplicate_ip"`
	PreventDuplicateDevice    *bool             `json:"prevent_duplicate_device"`
	PreventAssociatedAccounts *bool             `json:"prevent_associated_accounts"`
	SecurityKey               string            `json:"security_key"`
	VerificationCode          string            `json:"verification_code"`
}

func redPacketBool(value *bool, fallback bool) bool {
	if value == nil {
		return fallback
	}
	return *value
}

type redPacketListResponse struct {
	Items []model.RedPacket `json:"items"`
	Total int64             `json:"total"`
}

func FindRedPacketRecipient(c *gin.Context) {
	username := strings.TrimSpace(c.Query("username"))
	if username == "" {
		common.ApiSuccess(c, []gin.H{})
		return
	}
	user, err := model.FindEnabledUserByExactUsername(username)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if user == nil {
		common.ApiSuccess(c, []gin.H{})
		return
	}
	common.ApiSuccess(c, []gin.H{{"id": user.Id, "username": user.Username, "display_name": user.DisplayName}})
}

func normalizeRedPacketTimes(req *redPacketRequest) error {
	now := common.GetTimestamp()
	if req.StartAt <= 0 {
		req.StartAt = now
	}
	if req.ExpireAt <= 0 {
		req.ExpireAt = req.StartAt + int64((24 * time.Hour).Seconds())
	}
	if req.ExpireAt <= req.StartAt || req.ExpireAt-req.StartAt > int64((30*24*time.Hour).Seconds()) {
		return model.ErrRedPacketInvalid
	}
	return nil
}

func marshalRedPacketTranslations(values map[string]string, maxLength int) string {
	if len(values) == 0 {
		return ""
	}
	normalized := make(map[string]string, len(values))
	for key, value := range values {
		key = strings.TrimSpace(key)
		value = strings.TrimSpace(value)
		if maxLength > 0 {
			runes := []rune(value)
			if len(runes) > maxLength {
				value = string(runes[:maxLength])
			}
		}
		if key != "" && value != "" {
			normalized[key] = value
		}
	}
	if len(normalized) == 0 {
		return ""
	}
	data, err := common.Marshal(normalized)
	if err != nil {
		return ""
	}
	return string(data)
}

func CreateRedPacket(c *gin.Context) {
	var req redPacketRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiError(c, err)
		return
	}
	if err := normalizeRedPacketTimes(&req); err != nil {
		common.ApiErrorMsg(c, "invalid start or expiration time")
		return
	}
	userID := c.GetInt("id")
	if err := model.VerifySecurityKey(userID, req.SecurityKey); err != nil {
		switch {
		case errors.Is(err, model.ErrSecurityKeyMissing):
			common.ApiErrorMsg(c, "security key is required; configure it in /security")
		case errors.Is(err, model.ErrSecurityKeyIncorrect):
			common.ApiErrorMsg(c, "incorrect security key")
		case errors.Is(err, model.ErrSecurityKeyLocked):
			common.ApiErrorMsg(c, "security key is locked; retry in 24 hours")
		case errors.Is(err, model.ErrSecurityKeyJustLocked):
			user, userErr := model.GetUserById(userID, false)
			if userErr == nil {
				sendSecurityKeyLockAlert(user, requestEmailOrigin(c))
			}
			recordUserSecurityAudit(c, userID, "user.payment_password_locked", map[string]any{"duration_hours": 24})
			common.ApiErrorMsg(c, "security key is locked for 24 hours; a security alert was sent by email")
		default:
			common.ApiError(c, err)
		}
		return
	}
	if req.TotalQuota > common.QuotaFromFloat(50*common.QuotaPerUnit) {
		user, err := model.GetUserById(userID, false)
		if err != nil {
			common.ApiError(c, err)
			return
		}
		if err := model.ConfirmRedPacketVerificationCode(userID, user.Email, req.VerificationCode, req.TotalQuota); err != nil {
			common.ApiErrorMsg(c, "large red packet email verification code is incorrect or expired")
			return
		}
	}
	maxRedPacketQuota := common.QuotaFromFloat(1000 * common.QuotaPerUnit)
	if strings.TrimSpace(req.Title) == "" || req.TotalQuota < req.PacketCount || req.TotalQuota > maxRedPacketQuota {
		common.ApiErrorMsg(c, "total amount must be at least the packet count and within wallet limits")
		return
	}
	if req.MinConsumedQuota > common.MaxWalletQuota {
		common.ApiErrorMsg(c, "minimum consumed quota is too high")
		return
	}
	if req.EligibilityMode == "" {
		req.EligibilityMode = "any"
	}
	packet := &model.RedPacket{
		Title: strings.TrimSpace(req.Title), Description: strings.TrimSpace(req.Description), TotalQuota: req.TotalQuota,
		TitleI18n: marshalRedPacketTranslations(req.TitleI18n, 200), DescriptionI18n: marshalRedPacketTranslations(req.DescriptionI18n, 2000),
		PacketCount: req.PacketCount, StartAt: req.StartAt, ExpireAt: req.ExpireAt, Template: req.Template,
		MinRegistrationDays: req.MinRegistrationDays, MinConsumedQuota: req.MinConsumedQuota,
		EligibilityMode: req.EligibilityMode, AllowedGroups: strings.TrimSpace(req.AllowedGroups),
		WhitelistUserIds: strings.TrimSpace(req.WhitelistUserIds), BlacklistUserIds: strings.TrimSpace(req.BlacklistUserIds),
		PreventDuplicateIP:        redPacketBool(req.PreventDuplicateIP, false),
		PreventDuplicateDevice:    redPacketBool(req.PreventDuplicateDevice, true),
		PreventAssociatedAccounts: redPacketBool(req.PreventAssociatedAccounts, true),
		CreatedBy:                 userID,
	}
	if err := model.CreateRedPacket(packet); err != nil {
		if errors.Is(err, model.ErrRedPacketInsufficient) {
			common.ApiErrorMsg(c, "insufficient administrator wallet balance")
			return
		}
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, packet)
}

func ListActiveRedPackets(c *gin.Context) {
	var items []model.RedPacket
	var err error
	if c.Query("include_history") == "true" {
		items, err = model.ListRedPacketsForDisplay(common.GetTimestamp(), c.GetInt("id"))
	} else if c.Query("include_claimed") == "true" {
		items, err = model.ListActiveRedPacketsForDisplay(common.GetTimestamp(), c.GetInt("id"))
	} else {
		items, err = model.ListActiveRedPacketsForUser(common.GetTimestamp(), c.GetInt("id"))
	}
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, items)
}

func ClaimRedPacket(c *gin.Context) {
	packetID, err := parsePositiveID(c.Param("id"))
	if err != nil {
		common.ApiErrorMsg(c, "invalid red packet id")
		return
	}
	deviceFingerprint := strings.TrimSpace(c.GetHeader("X-Device-Fingerprint"))
	if len(deviceFingerprint) > 256 {
		deviceFingerprint = deviceFingerprint[:256]
	}
	claim, err := model.ClaimRedPacket(packetID, c.GetInt("id"), c.ClientIP(), deviceFingerprint)
	if err != nil {
		var eligibilityErr *model.RedPacketEligibilityError
		if errors.As(err, &eligibilityErr) {
			common.ApiErrorMsg(c, "not eligible: "+strings.Join(eligibilityErr.Reasons, "; "))
			return
		}
		switch {
		case errors.Is(err, model.ErrRedPacketAlreadyClaimed):
			common.ApiErrorMsg(c, "red packet already claimed")
		case errors.Is(err, model.ErrRedPacketUnavailable):
			common.ApiErrorMsg(c, "red packet is no longer available")
		case errors.Is(err, model.ErrRedPacketNotFound):
			c.JSON(http.StatusNotFound, gin.H{"success": false, "message": "red packet not found"})
		default:
			common.ApiError(c, err)
		}
		return
	}
	common.ApiSuccess(c, claim)
}

func AdminListRedPackets(c *gin.Context) {
	page := parsePositiveInt(c.Query("p"), 1)
	pageSize := parsePositiveInt(c.Query("page_size"), 20)
	items, total, err := model.ListRedPackets(page, pageSize)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, redPacketListResponse{Items: items, Total: total})
}

func parsePositiveID(value string) (int, error) {
	id, err := strconv.Atoi(value)
	if err != nil || id <= 0 {
		return 0, errors.New("invalid id")
	}
	return id, nil
}

func parsePositiveInt(value string, fallback int) int {
	parsed, err := strconv.Atoi(value)
	if err != nil || parsed <= 0 {
		return fallback
	}
	return parsed
}
