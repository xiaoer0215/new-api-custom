package service

import (
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/gin-gonic/gin"
	"github.com/shopspring/decimal"
)

func ChargePromptAuditViolationFee(ctx *gin.Context, relayInfo *relaycommon.RelayInfo, amount float64) bool {
	if ctx == nil || relayInfo == nil || amount <= 0 {
		return false
	}

	groupRatio := GetUserGroupRatio(relayInfo.UserGroup, relayInfo.UsingGroup)
	if relayInfo.PriceData.GroupRatioInfo.CompensationID > 0 {
		groupRatio = relayInfo.PriceData.GroupRatioInfo.GroupRatio
	}
	feeQuota := decimal.NewFromFloat(amount).
		Mul(decimal.NewFromFloat(common.QuotaPerUnit)).
		Mul(decimal.NewFromFloat(groupRatio)).
		Round(0)
	maxInt := int64(^uint(0) >> 1)
	if feeQuota.LessThanOrEqual(decimal.Zero) || feeQuota.GreaterThan(decimal.NewFromInt(maxInt)) {
		return false
	}
	quota := int(feeQuota.IntPart())
	if err := PostConsumeQuota(relayInfo, quota, 0, false); err != nil {
		logger.LogError(ctx, common.LogText("failed to charge prompt audit violation fee: %s", err.Error()))
		return false
	}
	model.UpdateUserUsedQuotaAndRequestCount(relayInfo.UserId, quota)

	other := model.NewLogOther()
	other.MergePublic(map[string]any{
		"prompt_audit_violation_fee": true,
		"fee_quota":                  quota,
		"base_amount":                amount,
		"group_ratio":                groupRatio,
	})
	model.RecordConsumeLog(ctx, relayInfo.UserId, model.RecordConsumeLogParams{
		ModelName:      relayInfo.OriginModelName,
		TokenName:      ctx.GetString("token_name"),
		Quota:          quota,
		Content:        common.NewMessage("Prompt audit violation fee").Error(),
		TokenId:        relayInfo.TokenId,
		UseTimeSeconds: int(time.Since(relayInfo.StartTime).Seconds()),
		IsStream:       relayInfo.IsStream,
		Group:          relayInfo.UsingGroup,
		Other:          other,
	})
	return true
}
