package controller

import (
	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
	"github.com/shopspring/decimal"
	"strconv"
	"strings"
)

func capturePaymentWhitelistReceipt(tradeNo, provider, currency, amount string) {
	if err := model.RecordTopUpPaidReceipt(tradeNo, provider, currency, amount); err != nil {
		common.SysError("payment whitelist receipt/scan failed for " + tradeNo + ": " + err.Error())
	}
}

func paymentMinorUnitsToAmount(raw, currency string) string {
	amount, err := decimal.NewFromString(raw)
	if err != nil {
		return ""
	}
	divisor := int64(100)
	switch strings.ToUpper(currency) {
	case "BIF", "CLP", "DJF", "GNF", "JPY", "KMF", "KRW", "MGA", "PYG", "RWF", "UGX", "VND", "VUV", "XAF", "XOF", "XPF":
		divisor = 1
	case "BHD", "JOD", "KWD", "OMR", "TND":
		divisor = 1000
	}
	return amount.Div(decimal.NewFromInt(divisor)).String()
}

func configuredWhitelistPaymentMethod(method string) bool {
	method = strings.ToLower(strings.TrimSpace(method))
	switch method {
	case model.PaymentMethodStripe, model.PaymentMethodCreem, model.PaymentMethodWaffo, model.PaymentMethodWaffoPancake:
		return true
	case "", model.PaymentMethodBalance:
		return false
	}
	for _, candidate := range operation_setting.PayMethods {
		if strings.ToLower(strings.TrimSpace(candidate["type"])) == method {
			return true
		}
	}
	return false
}

func rejectPaymentMethodAccess(c *gin.Context, userID int, method string) bool {
	if rejectUserPaymentRestriction(c, userID, method) {
		return true
	}
	if isConfiguredPayMethodNotYetVisibleForUser(userID, method) || isPaymentMethodHiddenForDeductFeeModeUser(userID, method) {
		paymentError(c, common.NewMessage("Payment method is unavailable"))
		return true
	}
	return false
}

func AdminPaymentWhitelistRules(c *gin.Context) {
	rules := []model.PaymentWhitelistRule{}
	if err := model.DB.Order("id desc").Find(&rules).Error; err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"rules": rules})
}

func AdminSavePaymentWhitelistRule(c *gin.Context) {
	var req model.PaymentWhitelistRule
	if err := c.ShouldBindJSON(&req); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	if !configuredWhitelistPaymentMethod(req.PaymentMethod) {
		common.ApiErrorT(c, "Payment channel does not exist")
		return
	}
	rule, err := model.SavePaymentWhitelistRule(req, c.GetInt("id"))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, rule)
}

func AdminPaymentWhitelistEntries(c *gin.Context) {
	query := model.DB.Model(&model.PaymentWhitelistEntry{})
	if status := c.Query("status"); status != "" {
		if status != "pending" && status != "approved" && status != "rejected" && status != "revoked" {
			common.ApiErrorT(c, "Invalid parameters")
			return
		}
		query = query.Where("status = ?", status)
	}
	if raw := c.Query("user_id"); raw != "" {
		id, err := strconv.Atoi(raw)
		if err != nil || id <= 0 {
			common.ApiErrorT(c, "Invalid parameters")
			return
		}
		query = query.Where("user_id = ?", id)
	}
	if method := c.Query("payment_method"); method != "" {
		query = query.Where("payment_method = ?", method)
	}
	var total int64
	if err := query.Count(&total).Error; err != nil {
		common.ApiError(c, err)
		return
	}
	page := common.GetPageQuery(c)
	entries := []model.PaymentWhitelistEntry{}
	if err := query.Order("id desc").Limit(page.GetPageSize()).Offset(page.GetStartIdx()).Find(&entries).Error; err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"items": entries, "total": total, "page": page.GetPage(), "page_size": page.GetPageSize()})
}

func AdminScanPaymentWhitelist(c *gin.Context) {
	created, err := model.ScanPaymentWhitelistCandidates(0)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"created": created})
}

func AdminManualPaymentWhitelist(c *gin.Context) {
	var req struct {
		UserId        int    `json:"user_id"`
		PaymentMethod string `json:"payment_method"`
		Reason        string `json:"reason"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	if !configuredWhitelistPaymentMethod(req.PaymentMethod) {
		common.ApiErrorT(c, "Payment channel does not exist")
		return
	}
	entry, err := model.ManualPaymentWhitelist(req.UserId, req.PaymentMethod, req.Reason, c.GetInt("id"), c.GetInt("role"))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, entry)
}

func AdminReviewPaymentWhitelist(c *gin.Context) {
	var req struct {
		Action string `json:"action"`
		Reason string `json:"reason"`
	}
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil || id <= 0 {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	entry, err := model.ReviewPaymentWhitelistEntry(id, req.Action, req.Reason, c.GetInt("id"), c.GetInt("role"))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, entry)
}

func AdminPaymentWhitelistEvents(c *gin.Context) {
	query := model.DB.Model(&model.PaymentWhitelistEvent{})
	if raw := c.Query("entry_id"); raw != "" {
		id, err := strconv.Atoi(raw)
		if err != nil || id <= 0 {
			common.ApiErrorT(c, "Invalid parameters")
			return
		}
		query = query.Where("entry_id = ?", id)
	}
	var total int64
	if err := query.Count(&total).Error; err != nil {
		common.ApiError(c, err)
		return
	}
	page := common.GetPageQuery(c)
	events := []model.PaymentWhitelistEvent{}
	if err := query.Order("id desc").Limit(page.GetPageSize()).Offset(page.GetStartIdx()).Find(&events).Error; err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"items": events, "total": total})
}
