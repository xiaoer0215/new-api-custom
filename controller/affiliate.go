package controller

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
)

type AffiliateTransferRequest struct {
	Quota int `json:"quota" binding:"required"`
}

type AffiliateWithdrawRequest struct {
	Amount      int    `json:"amount" binding:"required"`
	AccountType string `json:"account_type" binding:"required"`
	AccountNo   string `json:"account_no"`
	AccountName string `json:"account_name"`
	Note        string `json:"note"`
}

type AffiliateReviewRequest struct {
	Status     string          `json:"status" binding:"required"`
	ReviewNote string          `json:"review_note"`
	PaidAmount json.RawMessage `json:"paid_amount"`
}

type AffiliateSettingsUpdateRequest struct {
	AffiliateHoldDays                       *int                             `json:"affiliate_hold_days"`
	AffiliateEnabled                        bool                             `json:"affiliate_enabled"`
	AffiliateUserDefaultVisible             bool                             `json:"affiliate_user_default_visible"`
	AffiliateTransferEnabled                bool                             `json:"affiliate_transfer_enabled"`
	AffiliateWithdrawEnabled                bool                             `json:"affiliate_withdraw_enabled"`
	AffiliateWithdrawBalanceEnabled         bool                             `json:"affiliate_withdraw_balance_enabled"`
	AffiliateWithdrawAlipayEnabled          bool                             `json:"affiliate_withdraw_alipay_enabled"`
	AffiliateWithdrawUSDTEnabled            bool                             `json:"affiliate_withdraw_usdt_enabled"`
	AffiliateMinWithdrawQuota               int                              `json:"affiliate_min_withdraw_quota"`
	AffiliateWithdrawNotice                 string                           `json:"affiliate_withdraw_notice"`
	AffiliateCommissionPercentage           float64                          `json:"affiliate_commission_percentage"`
	AffiliateBackfillHistoricalTopupEnabled bool                             `json:"affiliate_backfill_historical_topup_enabled"`
	AffiliateLeaderboardEnabled             bool                             `json:"affiliate_leaderboard_enabled"`
	AffiliateCodeResetLimit                 int                              `json:"affiliate_code_reset_limit"`
	AffiliateCommissionTiers                []common.AffiliateCommissionTier `json:"affiliate_commission_tiers"`
}

type affiliateCommissionRecordPayload struct {
	State                        string  `json:"state"`
	AvailableAt                  int64   `json:"available_at"`
	ReleasedAt                   int64   `json:"released_at"`
	OriginalPaidCents            int64   `json:"original_paid_cents"`
	ReversedQuota                int     `json:"reversed_quota"`
	CommissionKind               string  `json:"commission_kind"`
	Id                           int     `json:"id"`
	UserId                       int     `json:"user_id"`
	InviterId                    int     `json:"inviter_id"`
	TopUpId                      int     `json:"top_up_id"`
	TradeNo                      string  `json:"trade_no"`
	TopUpQuota                   int     `json:"top_up_quota"`
	TopUpMoney                   float64 `json:"top_up_money"`
	CommissionQuota              int     `json:"commission_quota"`
	CommissionPercentageSnapshot float64 `json:"commission_percentage_snapshot"`
	CreatedAt                    int64   `json:"created_at"`
}

type affiliateInviteRelationPayload struct {
	InviterId          int     `json:"inviter_id"`
	InviterUsername    string  `json:"inviter_username"`
	InviterDisplayName string  `json:"inviter_display_name"`
	InviteeId          int     `json:"invitee_id"`
	InviteeUsername    string  `json:"invitee_username"`
	InviteeDisplayName string  `json:"invitee_display_name"`
	InviteeEmail       string  `json:"invitee_email"`
	InviteeStatus      int     `json:"invitee_status"`
	CreatedAt          int64   `json:"created_at"`
	TopUpMoney         float64 `json:"top_up_money"`
	CommissionQuota    int     `json:"commission_quota"`
	CommissionCount    int     `json:"commission_count"`
}

type affiliateLeaderboardItemPayload struct {
	InviterId          int     `json:"inviter_id"`
	InviterUsername    string  `json:"inviter_username"`
	InviterDisplayName string  `json:"inviter_display_name"`
	InviteCount        int     `json:"invite_count"`
	TopUpMoney         float64 `json:"top_up_money"`
	CommissionQuota    int     `json:"commission_quota"`
	CommissionCount    int     `json:"commission_count"`
}

func maskAffiliateText(value string) string {
	runes := []rune(strings.TrimSpace(value))
	if len(runes) == 0 {
		return ""
	}
	if len(runes) <= 2 {
		return string(runes[:1]) + "****"
	}
	if len(runes) <= 5 {
		return string(runes[:1]) + "****" + string(runes[len(runes)-1:])
	}
	return string(runes[:3]) + "****" + string(runes[len(runes)-2:])
}

func maskAffiliateEmail(value string) string {
	trimmed := strings.TrimSpace(value)
	if trimmed == "" {
		return ""
	}
	at := strings.Index(trimmed, "@")
	if at <= 0 {
		return maskAffiliateText(trimmed)
	}
	local := trimmed[:at]
	domain := trimmed[at+1:]
	if domain == "" {
		return maskAffiliateText(local)
	}
	return maskAffiliateText(local) + "@" + domain
}

func maskAffiliateTradeNo(value string) string {
	runes := []rune(strings.TrimSpace(value))
	if len(runes) == 0 {
		return ""
	}
	if len(runes) <= 6 {
		return string(runes[:1]) + "****" + string(runes[len(runes)-1:])
	}
	if len(runes) <= 10 {
		return string(runes[:2]) + "****" + string(runes[len(runes)-2:])
	}
	return string(runes[:4]) + "****" + string(runes[len(runes)-4:])
}

func buildAffiliateSettingsPayload() gin.H {
	first, repeat := model.AffiliateCommissionRates(0)
	return gin.H{
		"affiliate_hold_days":                         model.GetAffiliateHoldDays(),
		"commission_scheme":                           "first_repeat",
		"first_topup_percentage":                      first,
		"repeat_topup_percentage":                     repeat,
		"affiliate_enabled":                           common.AffiliateEnabled,
		"affiliate_user_default_visible":              common.AffiliateUserDefaultVisible,
		"affiliate_transfer_enabled":                  common.AffiliateTransferEnabled,
		"affiliate_withdraw_enabled":                  common.AffiliateWithdrawEnabled,
		"affiliate_withdraw_balance_enabled":          common.AffiliateWithdrawBalanceEnabled,
		"affiliate_withdraw_alipay_enabled":           common.AffiliateWithdrawAlipayEnabled,
		"affiliate_withdraw_usdt_enabled":             common.AffiliateWithdrawUSDTEnabled,
		"affiliate_min_withdraw_quota":                common.AffiliateMinWithdrawQuota,
		"affiliate_withdraw_notice":                   strings.TrimSpace(common.OptionMap["AffiliateWithdrawNotice"]),
		"affiliate_commission_percentage":             repeat,
		"affiliate_backfill_historical_topup_enabled": common.AffiliateBackfillHistoricalTopupEnabled,
		"affiliate_leaderboard_enabled":               common.AffiliateLeaderboardEnabled,
		"affiliate_code_reset_limit":                  common.AffiliateCodeResetLimit,
		"affiliate_commission_tiers":                  []common.AffiliateCommissionTier{},
	}
}

func CheckAffiliateAccess(c *gin.Context) bool {
	if c.GetInt("role") >= common.RoleAdminUser {
		return true
	}
	if !common.AffiliateEnabled {
		common.ApiErrorMsg(c, "affiliate center is disabled")
		return false
	}
	user, err := model.GetUserById(c.GetInt("id"), true)
	if err != nil {
		common.ApiError(c, err)
		return false
	}
	if !model.IsUserAffiliateVisible(user) {
		common.ApiErrorMsg(c, "affiliate center is not available for this user")
		return false
	}
	return true
}

func toAffiliateCommissionRecordPayload(item *model.AffiliateCommissionRecord) affiliateCommissionRecordPayload {
	return affiliateCommissionRecordPayload{
		State: item.State, AvailableAt: item.AvailableAt, ReleasedAt: item.ReleasedAt,
		OriginalPaidCents: item.OriginalPaidCents, ReversedQuota: item.ReversedQuota,
		CommissionKind:               item.CommissionKind,
		Id:                           item.Id,
		UserId:                       item.UserId,
		InviterId:                    item.InviterId,
		TopUpId:                      item.TopUpId,
		TradeNo:                      maskAffiliateTradeNo(item.TradeNo),
		TopUpQuota:                   item.TopUpQuota,
		TopUpMoney:                   item.TopUpMoney,
		CommissionQuota:              item.CommissionQuota,
		CommissionPercentageSnapshot: item.CommissionPercentageSnapshot,
		CreatedAt:                    item.CreatedAt,
	}
}

func toAffiliateInviteRelationPayload(item *model.AffiliateInviteRelation) affiliateInviteRelationPayload {
	return affiliateInviteRelationPayload{
		InviterId:          item.InviterId,
		InviterUsername:    maskAffiliateText(item.InviterUsername),
		InviterDisplayName: maskAffiliateText(item.InviterDisplayName),
		InviteeId:          item.InviteeId,
		InviteeUsername:    maskAffiliateText(item.InviteeUsername),
		InviteeDisplayName: maskAffiliateText(item.InviteeDisplayName),
		InviteeEmail:       maskAffiliateEmail(item.InviteeEmail),
		InviteeStatus:      item.InviteeStatus,
		CreatedAt:          item.CreatedAt,
		TopUpMoney:         item.TopUpMoney,
		CommissionQuota:    item.CommissionQuota,
		CommissionCount:    item.CommissionCount,
	}
}

func toAffiliateLeaderboardItemPayload(item *model.AffiliateLeaderboardItem) affiliateLeaderboardItemPayload {
	return affiliateLeaderboardItemPayload{
		InviterId:          item.InviterId,
		InviterUsername:    maskAffiliateText(item.InviterUsername),
		InviterDisplayName: maskAffiliateText(item.InviterDisplayName),
		InviteCount:        item.InviteCount,
		TopUpMoney:         item.TopUpMoney,
		CommissionQuota:    item.CommissionQuota,
		CommissionCount:    item.CommissionCount,
	}
}

func GetAffiliateSummary(c *gin.Context) {
	if !CheckAffiliateAccess(c) {
		return
	}
	userId := c.GetInt("id")
	summary, err := model.GetAffiliateSummary(userId)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, summary)
}

func ResetAffiliateCode(c *gin.Context) {
	if !CheckAffiliateAccess(c) {
		return
	}
	code, err := model.ResetAffiliateCode(c.GetInt("id"))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, code)
}

func GetAffiliateRecords(c *gin.Context) {
	if !CheckAffiliateAccess(c) {
		return
	}
	userId := c.GetInt("id")
	pageInfo := common.GetPageQuery(c)
	items, total, err := model.GetUserAffiliateCommissionRecords(userId, pageInfo, model.AffiliateRecordFilter{Month: c.Query("month"), Kind: c.Query("kind")})
	if err != nil {
		common.ApiError(c, err)
		return
	}
	payload := make([]affiliateCommissionRecordPayload, 0, len(items))
	for _, item := range items {
		payload = append(payload, toAffiliateCommissionRecordPayload(item))
	}
	pageInfo.SetTotal(int(total))
	pageInfo.SetItems(payload)
	common.ApiSuccess(c, pageInfo)
}

func GetAffiliateInvitees(c *gin.Context) {
	if !CheckAffiliateAccess(c) {
		return
	}
	userId := c.GetInt("id")
	pageInfo := common.GetPageQuery(c)
	items, total, err := model.GetAffiliateInvitees(userId, pageInfo, c.Query("keyword"))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	payload := make([]affiliateInviteRelationPayload, 0, len(items))
	for _, item := range items {
		payload = append(payload, toAffiliateInviteRelationPayload(item))
	}
	pageInfo.SetTotal(int(total))
	pageInfo.SetItems(payload)
	common.ApiSuccess(c, pageInfo)
}

func GetAffiliateLeaderboard(c *gin.Context) {
	if !CheckAffiliateAccess(c) {
		return
	}
	if !common.AffiliateLeaderboardEnabled {
		common.ApiSuccess(c, gin.H{"items": []any{}})
		return
	}
	limit, _ := strconv.Atoi(c.Query("limit"))
	items, err := model.GetAffiliateLeaderboard(limit)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	payload := make([]affiliateLeaderboardItemPayload, 0, len(items))
	for _, item := range items {
		payload = append(payload, toAffiliateLeaderboardItemPayload(item))
	}
	common.ApiSuccess(c, gin.H{"items": payload})
}

func TransferAffiliateQuota(c *gin.Context) {
	if !CheckAffiliateAccess(c) {
		return
	}
	if !common.AffiliateTransferEnabled {
		common.ApiErrorMsg(c, "affiliate transfer is disabled")
		return
	}
	userId := c.GetInt("id")
	user, err := model.GetUserById(userId, true)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	req := AffiliateTransferRequest{}
	if err := c.ShouldBindJSON(&req); err != nil {
		common.ApiError(c, err)
		return
	}
	if err := user.TransferAffQuotaToQuota(req.Quota); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"quota": req.Quota})
}

func CreateAffiliateWithdrawal(c *gin.Context) {
	if !CheckAffiliateAccess(c) {
		return
	}
	userId := c.GetInt("id")
	req := AffiliateWithdrawRequest{}
	if err := c.ShouldBindJSON(&req); err != nil {
		common.ApiError(c, err)
		return
	}
	withdrawal, err := model.CreateAffiliateWithdrawal(
		userId,
		req.Amount,
		req.AccountType,
		req.AccountNo,
		req.AccountName,
		req.Note,
	)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	service.NotifyAffiliateWithdrawalEmail(*withdrawal)
	common.ApiSuccess(c, withdrawal)
}

func AdminGetAffiliateSettings(c *gin.Context) {
	common.ApiSuccess(c, buildAffiliateSettingsPayload())
}

func AdminUpdateAffiliateSettings(c *gin.Context) {
	req := AffiliateSettingsUpdateRequest{}
	if err := c.ShouldBindJSON(&req); err != nil {
		common.ApiError(c, err)
		return
	}
	if req.AffiliateMinWithdrawQuota < 0 {
		common.ApiErrorMsg(c, "minimum withdrawal quota must be greater than or equal to zero")
		return
	}
	holdDays := model.GetAffiliateHoldDays()
	if req.AffiliateHoldDays != nil {
		holdDays = *req.AffiliateHoldDays
	}
	if holdDays < 0 || holdDays > 365 {
		common.ApiErrorMsg(c, "affiliate hold days must be an integer between 0 and 365")
		return
	}
	if req.AffiliateCodeResetLimit < 0 {
		common.ApiErrorMsg(c, "affiliate code reset limit must be greater than or equal to zero")
		return
	}
	tiersBytes, err := common.Marshal(req.AffiliateCommissionTiers)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	normalizedTiers, err := common.ParseAffiliateCommissionTiersJSONString(string(tiersBytes))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	tiersBytes, err = common.Marshal(normalizedTiers)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	updates := []struct {
		key   string
		value string
	}{
		{"AffiliateEnabled", strconv.FormatBool(req.AffiliateEnabled)},
		{"AffiliateHoldDays", strconv.Itoa(holdDays)},
		{"AffiliateUserDefaultVisible", strconv.FormatBool(req.AffiliateUserDefaultVisible)},
		{"AffiliateTransferEnabled", strconv.FormatBool(req.AffiliateTransferEnabled)},
		{"AffiliateWithdrawEnabled", strconv.FormatBool(req.AffiliateWithdrawEnabled)},
		{"AffiliateWithdrawBalanceEnabled", strconv.FormatBool(req.AffiliateWithdrawBalanceEnabled)},
		{"AffiliateWithdrawAlipayEnabled", strconv.FormatBool(req.AffiliateWithdrawAlipayEnabled)},
		{"AffiliateWithdrawUSDTEnabled", strconv.FormatBool(req.AffiliateWithdrawUSDTEnabled)},
		{"AffiliateMinWithdrawQuota", strconv.Itoa(req.AffiliateMinWithdrawQuota)},
		{"AffiliateWithdrawNotice", strings.TrimSpace(req.AffiliateWithdrawNotice)},
		{"AffiliateCommissionPercentage", strconv.FormatFloat(req.AffiliateCommissionPercentage, 'f', -1, 64)},
		{"AffiliateBackfillHistoricalTopupEnabled", strconv.FormatBool(req.AffiliateBackfillHistoricalTopupEnabled)},
		{"AffiliateLeaderboardEnabled", strconv.FormatBool(req.AffiliateLeaderboardEnabled)},
		{"AffiliateCodeResetLimit", strconv.Itoa(req.AffiliateCodeResetLimit)},
		{"AffiliateCommissionTiers", string(tiersBytes)},
	}
	for _, item := range updates {
		if err := model.UpdateOption(item.key, item.value); err != nil {
			common.ApiError(c, err)
			return
		}
	}
	common.SetAffiliateCommissionTiers(normalizedTiers, common.AffiliateCommissionPercentage)
	payload := buildAffiliateSettingsPayload()
	if req.AffiliateBackfillHistoricalTopupEnabled {
		backfilledCount, err := model.BackfillHistoricalAffiliateCommissions(200)
		if err != nil {
			common.ApiError(c, err)
			return
		}
		payload["affiliate_backfilled_count"] = backfilledCount
	}
	common.ApiSuccess(c, payload)
}

func GetAffiliateWithdrawals(c *gin.Context) {
	if !CheckAffiliateAccess(c) {
		return
	}
	userId := c.GetInt("id")
	pageInfo := common.GetPageQuery(c)
	items, total, err := model.GetUserAffiliateWithdrawals(userId, pageInfo)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	pageInfo.SetTotal(int(total))
	pageInfo.SetItems(items)
	common.ApiSuccess(c, pageInfo)
}

func AdminGetAffiliateWithdrawals(c *gin.Context) {
	pageInfo := common.GetPageQuery(c)
	status := c.Query("status")
	keyword := c.Query("keyword")
	items, total, err := model.GetAffiliateWithdrawals(pageInfo, status, keyword)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	pageInfo.SetTotal(int(total))
	pageInfo.SetItems(items)
	common.ApiSuccess(c, pageInfo)
}

func AdminGetAffiliateInviteRelations(c *gin.Context) {
	pageInfo := common.GetPageQuery(c)
	keyword := c.Query("keyword")
	items, total, err := model.GetAdminAffiliateInviteRelations(pageInfo, keyword)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	pageInfo.SetTotal(int(total))
	pageInfo.SetItems(items)
	common.ApiSuccess(c, pageInfo)
}

func AdminUnbindAffiliateInvite(c *gin.Context) {
	if c.GetInt("role") < common.RoleAdminUser || c.GetInt("id") <= 0 {
		common.ApiErrorStatus(c, http.StatusForbidden, common.NewMessage("You do not have permission to perform this action."))
		return
	}
	var req struct {
		InviterID int `json:"inviter_id" binding:"gt=0"`
		InviteeID int `json:"invitee_id" binding:"gt=0"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	at, changed, err := model.UnbindAffiliateInvite(req.InviterID, req.InviteeID)
	if errors.Is(err, model.ErrAffiliateRelationMismatch) {
		common.ApiErrorT(c, "No relations found")
		return
	}
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if changed {
		model.RecordAuditLog(c, model.AuditLog{
			UserId: c.GetInt("id"), Username: c.GetString("username"), ActorRole: c.GetInt("role"),
			Category: model.AuditCategoryOperation, Action: "affiliate.invite.unbind", Success: true,
			Content: fmt.Sprintf("解除邀请关系，邀请人 ID %d，受邀人 ID %d", req.InviterID, req.InviteeID),
		})
	}
	common.ApiSuccess(c, gin.H{"unbound_at": at})
}

func AdminGetAffiliateCommissionRecords(c *gin.Context) {
	pageInfo := common.GetPageQuery(c)
	keyword := c.Query("keyword")
	items, total, err := model.GetAdminAffiliateCommissionRecords(pageInfo, keyword)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	pageInfo.SetTotal(int(total))
	pageInfo.SetItems(items)
	common.ApiSuccess(c, pageInfo)
}

func AdminGetAffiliateTotalRanking(c *gin.Context) {
	pageInfo := common.GetPageQuery(c)
	keyword := c.Query("keyword")
	items, total, err := model.GetAdminAffiliateTotalRanking(pageInfo, keyword)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	pageInfo.SetTotal(int(total))
	pageInfo.SetItems(items)
	common.ApiSuccess(c, pageInfo)
}

func AdminReviewAffiliateWithdrawal(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil || id <= 0 {
		common.ApiErrorMsg(c, "invalid id")
		return
	}
	req := AffiliateReviewRequest{}
	if err := c.ShouldBindJSON(&req); err != nil {
		common.ApiError(c, err)
		return
	}
	// Only omission requests the legacy full payout. An explicit null or
	// malformed amount must never silently become a full payout.
	var paidAmount *int
	if req.PaidAmount != nil {
		var amount int
		if err := common.Unmarshal(req.PaidAmount, &amount); err != nil || amount <= 0 {
			common.ApiErrorT(c, "Enter a valid amount")
			return
		}
		paidAmount = &amount
	}
	withdrawal, err := model.ReviewAffiliateWithdrawalWithAmount(id, c.GetInt("id"), req.Status, req.ReviewNote, paidAmount)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	service.NotifyAffiliateWithdrawalEmail(*withdrawal)
	common.ApiSuccess(c, withdrawal)
}
