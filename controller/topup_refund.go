package controller

import (
	"fmt"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
)

func GetTopUpRefunds(c *gin.Context) {
	order := model.GetTopUpByTradeNo(strings.TrimSpace(c.Query("trade_no")))
	if order == nil || (c.GetInt("role") < common.RoleAdminUser && order.UserId != c.GetInt("id")) {
		common.ApiErrorT(c, "Order not found")
		return
	}
	var refunds []model.TopUpRefund
	if err := model.DB.Where("top_up_id = ?", order.Id).Order("id desc").Find(&refunds).Error; err != nil {
		common.ApiError(c, err)
		return
	}
	// The public journal exposes amounts and reasons, not operator identifiers.
	if c.GetInt("role") < common.RoleAdminUser {
		for i := range refunds {
			refunds[i].ActorId = 0
			refunds[i].RequestId = ""
		}
	}
	common.ApiSuccess(c, refunds)
}

func GetTopUpRefundQuote(c *gin.Context) {
	order := model.GetTopUpByTradeNo(strings.TrimSpace(c.Query("trade_no")))
	if order == nil {
		common.ApiErrorT(c, "Order not found")
		return
	}
	user, err := model.GetUserById(order.UserId, false)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if !canManageTargetRole(c.GetInt("role"), user.Role) {
		common.ApiErrorT(c, "No permission to access users of same or higher level")
		return
	}
	balance := user.Quota
	if common.RedisEnabled {
		available, err := model.GetUserQuota(user.Id, false)
		if err != nil {
			common.ApiError(c, err)
			return
		}
		balance = min(balance, available)
	}
	quote, err := model.QuoteTopUpRefund(order, balance)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, quote)
}

func AdminRecordTopUpRefund(c *gin.Context) {
	var req struct {
		TradeNo   string `json:"trade_no" binding:"required,max=255"`
		Amount    string `json:"amount" binding:"required,max=32"`
		Reason    string `json:"reason" binding:"required,max=500"`
		RequestID string `json:"request_id" binding:"required,min=16,max=64"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	LockOrder(req.TradeNo)
	defer UnlockOrder(req.TradeNo)
	refund, replay, err := model.RecordTopUpRefund(req.TradeNo, c.GetInt("id"), c.GetInt("role"), req.RequestID, req.Amount, req.Reason)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if !replay {
		params := map[string]any{"trade_no": refund.TradeNo, "amount": fmt.Sprintf("%.2f", float64(refund.AmountCents)/100), "quota": refund.Quota, "reason": refund.Reason, "refund_id": refund.Id}
		recordManageAuditFor(c, refund.UserId, "topup.refund", params)
		model.RecordLogWithAdminInfo(refund.UserId, model.LogTypeRefund, fmt.Sprintf("Refund recorded for order %s: %s; %d Credits deducted. %s", refund.TradeNo, params["amount"], refund.Quota, refund.Reason), nil, &model.AuditOperation{Action: "topup.refund", Params: params}, c)
	}
	common.ApiSuccess(c, refund)
}
