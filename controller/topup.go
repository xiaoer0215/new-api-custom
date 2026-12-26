package controller

import (
	"errors"
	"fmt"
	"maps"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/Calcium-Ion/go-epay/epay"
	"github.com/gin-gonic/gin"
	"github.com/samber/lo"
	"github.com/shopspring/decimal"
)

func GetTopUpInfo(c *gin.Context) {
	userId := c.GetInt("id")
	admin := exemptFromPayMethodLimits(c)
	paymentSetting := operation_setting.GetPaymentSetting()
	complianceConfirmed := operation_setting.IsPaymentComplianceConfirmed()

	payMethods := make([]map[string]string, 0, len(operation_setting.PayMethods))
	for _, method := range operation_setting.PayMethods {
		if method == nil {
			continue
		}
		if !admin && isPaymentMethodNotYetVisibleForUser(userId, method) {
			continue
		}
		if isPaymentMethodHiddenForContext(c, userId, method["type"]) {
			continue
		}
		if admin {
			// PayMethods is shared by every account. Only adjust this response.
			method = maps.Clone(method)
			delete(method, "min_topup")
			delete(method, "show_from_user_id")
			delete(method, "show_to_user_id")
		} else if method["min_topup"] != "" && operation_setting.GetQuotaDisplayType() == operation_setting.QuotaDisplayTypeTokens {
			method = maps.Clone(method)
			method["min_topup"] = strconv.FormatInt(topupMinimum(c, method["type"], 0), 10)
		}
		payMethods = append(payMethods, method)
	}
	if !complianceConfirmed {
		payMethods = []map[string]string{}
	}

	if isStripeTopUpEnabled() && !isPaymentMethodHiddenForContext(c, userId, model.PaymentMethodStripe) && !paymentMethodOutsideRange(c, model.PaymentMethodStripe) {
		hasStripe := false
		for _, method := range payMethods {
			if method["type"] == model.PaymentMethodStripe {
				hasStripe = true
				break
			}
		}

		if !hasStripe {
			payMethods = append(payMethods, map[string]string{
				"name":      "Stripe",
				"type":      model.PaymentMethodStripe,
				"color":     "#635BFF",
				"min_topup": strconv.FormatInt(topupMinimum(c, "", int64(setting.StripeMinTopUp)), 10),
			})
		}
	}

	enableWaffoPancake := isWaffoPancakeTopUpEnabled()
	if isPaymentMethodHiddenForContext(c, userId, model.PaymentMethodWaffoPancake) || paymentMethodOutsideRange(c, model.PaymentMethodWaffoPancake) {
		enableWaffoPancake = false
	}
	if enableWaffoPancake {
		hasWaffoPancake := false
		for _, method := range payMethods {
			if method["type"] == model.PaymentMethodWaffoPancake {
				hasWaffoPancake = true
				break
			}
		}

		if !hasWaffoPancake {
			payMethods = append(payMethods, map[string]string{
				"name":      "Waffo Pancake",
				"type":      model.PaymentMethodWaffoPancake,
				"color":     "#F97316",
				"min_topup": strconv.FormatInt(topupMinimum(c, "", int64(setting.WaffoPancakeMinTopUp)), 10),
			})
		}
	}

	enableWaffo := isWaffoTopUpEnabled()
	if isPaymentMethodHiddenForContext(c, userId, model.PaymentMethodWaffo) || paymentMethodOutsideRange(c, model.PaymentMethodWaffo) {
		enableWaffo = false
	}
	if enableWaffo {
		hasWaffo := false
		for _, method := range payMethods {
			if method["type"] == model.PaymentMethodWaffo {
				hasWaffo = true
				break
			}
		}

		if !hasWaffo {
			payMethods = append(payMethods, map[string]string{
				"name":      "Waffo (Global Payment)",
				"type":      model.PaymentMethodWaffo,
				"color":     "#3B82F6",
				"min_topup": strconv.FormatInt(topupMinimum(c, "", int64(setting.WaffoMinTopUp)), 10),
			})
		}
	}

	group, err := model.GetUserGroup(userId, true)
	if err != nil {
		group = "default"
	}
	amountOptions := getTopupBaseAmountOptions(paymentSetting, group)
	effectiveAmountOptions := make([]int, 0, len(amountOptions))
	effectiveDiscount := make(map[int]float64, len(amountOptions))
	effectiveDiscountedPrice := make(map[int]float64, len(amountOptions))
	effectiveGift := make(map[int]int64, len(amountOptions))
	seenAmounts := make(map[int]struct{}, len(amountOptions))
	for _, amountOption := range amountOptions {
		if amountOption <= 0 {
			continue
		}
		effectiveAmount := paymentSetting.GetAmountForGroup(int64(amountOption), group)
		if effectiveAmount <= 0 {
			effectiveAmount = int64(amountOption)
		}
		effectiveAmountInt := int(effectiveAmount)
		groupOverride, hasGroupOverride := paymentSetting.GetGroupAmountOverride(group, int64(amountOption))
		hasExplicitAmountOverride := hasGroupOverride && groupOverride.Amount != nil && *groupOverride.Amount > 0
		if _, exists := seenAmounts[effectiveAmountInt]; exists && !hasExplicitAmountOverride {
			continue
		}
		pricingAmount := int64(amountOption)
		if operation_setting.AutoUSDExchangeRateEnabled {
			// Automatic exchange pricing is based on the amount presented to the
			// user, after any group amount mapping has been applied.
			pricingAmount = effectiveAmount
		}
		discountedPrice := getTopUpPayMoneyForContext(c, pricingAmount, group)
		effectiveDiscountedPrice[effectiveAmountInt] = discountedPrice
		effectiveDiscount[effectiveAmountInt] = discountedPrice / float64(effectiveAmount)
		effectiveGift[effectiveAmountInt] = paymentSetting.GetGiftForGroup(effectiveAmount, group)
		if _, exists := seenAmounts[effectiveAmountInt]; !exists {
			seenAmounts[effectiveAmountInt] = struct{}{}
			effectiveAmountOptions = append(effectiveAmountOptions, effectiveAmountInt)
		}
	}
	sort.Ints(effectiveAmountOptions)
	if operation_setting.AutoUSDExchangeRateEnabled {
		for _, amount := range effectiveAmountOptions {
			effectiveDiscount[amount] = 1
			effectiveGift[amount] = 0
		}
	}
	processingFeeThreshold := paymentSetting.ProcessingFeeThreshold
	processingFeeAmount := paymentSetting.ProcessingFeeAmount
	processingFeeRate := paymentSetting.ProcessingFeeRate
	processingFeeTiers := paymentSetting.GetProcessingFeeTiers()
	processingFeeMethods := paymentSetting.ProcessingFeeMethods
	if !shouldApplyProcessingFeeForUser(userId) {
		processingFeeThreshold = 0
		processingFeeAmount = 0
		processingFeeRate = 0
		processingFeeTiers = []operation_setting.ProcessingFeeTier{}
		processingFeeMethods = []string{}
	}

	data := gin.H{
		"enable_online_topup":              isEpayTopUpEnabled(),
		"enable_stripe_topup":              isStripeTopUpEnabled() && !isPaymentMethodHiddenForContext(c, userId, model.PaymentMethodStripe) && !paymentMethodOutsideRange(c, model.PaymentMethodStripe),
		"enable_creem_topup":               isCreemTopUpEnabled() && !isPaymentMethodHiddenForContext(c, userId, model.PaymentMethodCreem) && !paymentMethodOutsideRange(c, model.PaymentMethodCreem),
		"enable_waffo_topup":               enableWaffo,
		"enable_waffo_pancake_topup":       enableWaffoPancake,
		"enable_redemption":                complianceConfirmed,
		"payment_compliance_confirmed":     complianceConfirmed,
		"payment_compliance_terms_version": operation_setting.CurrentComplianceTermsVersion,
		"waffo_pay_methods": func() any {
			if enableWaffo {
				return setting.GetWaffoPayMethods()
			}
			return nil
		}(),
		"creem_products":                   setting.CreemProducts,
		"pay_methods":                      payMethods,
		"payment_restrictions":             paymentRestrictionResponse(userId, admin),
		"min_topup":                        topupMinimum(c, "", paymentSettingMinTopup(group)),
		"stripe_min_topup":                 topupMinimum(c, "", int64(setting.StripeMinTopUp)),
		"waffo_min_topup":                  topupMinimum(c, "", int64(setting.WaffoMinTopUp)),
		"waffo_pancake_min_topup":          topupMinimum(c, "", int64(setting.WaffoPancakeMinTopUp)),
		"waffo_pancake_exchange_rate":      setting.WaffoPancakeExchangeRate,
		"waffo_pancake_auto_exchange_rate": setting.WaffoPancakeAutoExchangeRate,
		"amount_options":                   effectiveAmountOptions,
		"discount":                         effectiveDiscount,
		"discounted_price":                 effectiveDiscountedPrice,
		"gift":                             effectiveGift,
		"custom_discount":                  paymentSetting.GetCustomDiscount(),
		"processing_fee_threshold":         processingFeeThreshold,
		"processing_fee_amount":            processingFeeAmount,
		"processing_fee_rate":              processingFeeRate,
		"processing_fee_methods":           processingFeeMethods,
		"processing_fee_tiers":             processingFeeTiers,
		"deduct_fee_mode_enabled":          paymentSetting.DeductFeeModeEnabled,
		"deduct_fee_mode_start_user_id":    paymentSetting.DeductFeeModeStartUserID,
		"deduct_fee_mode_whitelist_ids":    paymentSetting.DeductFeeModeWhitelistIDs,
		"deduct_fee_mode_hidden_methods":   paymentSetting.DeductFeeModeHiddenMethods,
		"deduct_fee_mode_active":           paymentSetting.IsDeductFeeModeUser(userId),
		"topup_link":                       common.TopUpLink,
		"topup_group_ratio":                effectiveTopupGroupRatio(group),
		"topup_group_credit_ratio":         common.GetTopupGroupCreditRatio(group),
		"user_group":                       group,
		"auto_usd_exchange_rate_enabled":   operation_setting.AutoUSDExchangeRateEnabled,
	}
	common.ApiSuccess(c, data)
}

func paymentRestrictionResponse(userID int, admin bool) map[string]map[string]string {
	result := make(map[string]map[string]string)
	if admin {
		return result
	}
	for _, restriction := range operation_setting.GetPaymentSetting().UserRestrictions {
		if restriction.UserID != userID {
			continue
		}
		for _, method := range restriction.Methods {
			method = strings.TrimSpace(strings.ToLower(method))
			if method != "" {
				result[method] = map[string]string{"zh": restriction.MessageZh, "en": restriction.MessageEn}
			}
		}
	}
	return result
}

type EpayRequest struct {
	Amount        int64  `json:"amount"`
	PaymentMethod string `json:"payment_method"`
}

type AmountRequest struct {
	Amount        int64  `json:"amount"`
	PaymentMethod string `json:"payment_method"`
}

func getTopupBaseAmountOptions(paymentSetting *operation_setting.PaymentSetting, group string) []int {
	if paymentSetting == nil {
		return nil
	}

	overrides := paymentSetting.GroupAmountOverrides[strings.TrimSpace(group)]
	seen := make(map[int]struct{}, len(paymentSetting.AmountOptions)+len(overrides))
	options := make([]int, 0, len(paymentSetting.AmountOptions)+len(overrides))
	for _, amount := range paymentSetting.AmountOptions {
		if amount <= 0 {
			continue
		}
		if _, exists := seen[amount]; exists {
			continue
		}
		seen[amount] = struct{}{}
		options = append(options, amount)
	}
	for baseAmount, override := range overrides {
		if baseAmount <= 0 {
			continue
		}
		hasConfiguredValue := (override.Amount != nil && *override.Amount > 0) ||
			(override.DiscountedPrice != nil && *override.DiscountedPrice > 0) ||
			(override.Gift != nil && *override.Gift > 0)
		if hasConfiguredValue {
			if _, exists := seen[baseAmount]; exists {
				continue
			}
			seen[baseAmount] = struct{}{}
			options = append(options, baseAmount)
		}
	}
	sort.Ints(options)
	return options
}

func GetEpayClient() *epay.Client {
	if operation_setting.PayAddress == "" || operation_setting.EpayId == "" {
		return nil
	}
	config := &epay.Config{
		PartnerID: operation_setting.EpayId,
		Key:       operation_setting.EpayKey,
	}
	if paymentSetting := operation_setting.GetPaymentSetting(); paymentSetting.EpaySignType == operation_setting.EpaySignTypeRSA {
		config.SignType = epay.SignTypeRSA
		config.MerchantPrivateKey = paymentSetting.EpayMerchantPrivateKey
		config.PlatformPublicKey = paymentSetting.EpayPlatformPublicKey
	} else if operation_setting.EpayKey == "" {
		return nil
	}
	withUrl, err := epay.NewClient(config, operation_setting.PayAddress)
	if err != nil {
		return nil
	}
	return withUrl
}

func epayCallbackPartnerMatches(client *epay.Client, params map[string]string) bool {
	if client == nil || client.Config == nil {
		return false
	}
	if !strings.EqualFold(client.Config.SignType, epay.SignTypeRSA) {
		return true
	}
	expectedPID := client.Config.PartnerID
	if strings.TrimSpace(expectedPID) == "" {
		return false
	}
	return params["pid"] == expectedPID
}

func getPayMoney(amount int64, group string) float64 {
	return getTopUpPayMoneyWithUnitPrice(amount, group, operation_setting.Price)
}

// getTopUpPayMoneyForContext calculates the regular wallet payment amount.
// Automatic USD exchange applies only to the regular gateway, whose payment
// amount is collected in the configured local currency (currently CNY).

func getTopUpPayMoneyForContext(c *gin.Context, amount int64, group string) float64 {
	if !operation_setting.AutoUSDExchangeRateEnabled {
		return getPayMoney(amount, group)
	}

	rate := getBillingUSDExchangeRate(c)
	if rate <= 0 {
		rate = 1
	}
	return regularTopUpAtExchangeRate(amount, rate)
}

func regularTopUpAtExchangeRate(amount int64, rate float64) float64 {
	units := decimal.NewFromInt(amount)
	if operation_setting.GetQuotaDisplayType() == operation_setting.QuotaDisplayTypeTokens {
		if common.QuotaPerUnit <= 0 {
			return 0
		}
		units = units.Div(decimal.NewFromFloat(common.QuotaPerUnit))
	}
	return units.Mul(decimal.NewFromFloat(rate)).InexactFloat64()
}

func getTopUpPayMoneyWithUnitPrice(amount int64, group string, unitPrice float64) float64 {
	if operation_setting.AutoUSDExchangeRateEnabled {
		dAmount := decimal.NewFromInt(amount)
		switch operation_setting.GetQuotaDisplayType() {
		case operation_setting.QuotaDisplayTypeUSD:
			return dAmount.InexactFloat64()
		case operation_setting.QuotaDisplayTypeCNY:
			return dAmount.InexactFloat64()
		}
	}
	paymentSetting := operation_setting.GetPaymentSetting()
	baseAmount, effectiveAmount, override, hasOverride := paymentSetting.ResolveTopUpAmount(amount, group)
	if hasOverride && override.DiscountedPrice != nil && *override.DiscountedPrice > 0 {
		discountedPrice := decimal.NewFromFloat(*override.DiscountedPrice)
		if operation_setting.GetQuotaDisplayType() == operation_setting.QuotaDisplayTypeTokens {
			discountedPrice = discountedPrice.Div(decimal.NewFromFloat(common.QuotaPerUnit))
		}
		return discountedPrice.InexactFloat64()
	}
	dAmount := decimal.NewFromInt(effectiveAmount)
	// 充值金额以“展示类型”为准：
	// - USD/CNY: 前端传 amount 为金额单位；TOKENS: 前端传 tokens，需要换成 USD 金额
	if operation_setting.GetQuotaDisplayType() == operation_setting.QuotaDisplayTypeTokens {
		dQuotaPerUnit := decimal.NewFromFloat(common.QuotaPerUnit)
		dAmount = dAmount.Div(dQuotaPerUnit)
	}

	topupGroupRatio := effectiveTopupGroupRatio(group)

	dTopupGroupRatio := decimal.NewFromFloat(topupGroupRatio)
	dPrice := decimal.NewFromFloat(unitPrice)
	dDiscount := decimal.NewFromFloat(paymentSetting.GetTopUpDiscount(baseAmount, group))

	payMoney := dAmount.Mul(dPrice).Mul(dTopupGroupRatio).Mul(dDiscount)

	return payMoney.InexactFloat64()
}

func isDeductFeeModeUser(userID int) bool {
	return operation_setting.GetPaymentSetting().IsDeductFeeModeUser(userID)
}

func shouldApplyProcessingFeeForUser(userID int) bool {
	paymentSetting := operation_setting.GetPaymentSetting()
	if paymentSetting == nil {
		return false
	}
	if !paymentSetting.DeductFeeModeEnabled {
		return true
	}
	if userID <= 0 {
		return false
	}
	if paymentSetting.IsDeductFeeModeWhitelistUser(userID) {
		return true
	}
	if paymentSetting.DeductFeeModeStartUserID <= 0 {
		return true
	}
	return userID >= paymentSetting.DeductFeeModeStartUserID
}

func getProcessingFeeForUser(payAmount float64, method string, userID int) float64 {
	if !shouldApplyProcessingFeeForUser(userID) {
		return 0
	}
	return operation_setting.GetPaymentSetting().GetProcessingFee(payAmount, method)
}

func isPaymentMethodHiddenForDeductFeeModeUser(userID int, method string) bool {
	paymentSetting := operation_setting.GetPaymentSetting()
	return paymentSetting.IsDeductFeeModeUser(userID) && paymentSetting.IsDeductFeeModeHiddenMethod(method)
}

func isPaymentMethodHiddenForContext(c *gin.Context, userID int, method string) bool {
	return !exemptFromPayMethodLimits(c) && isPaymentMethodHiddenForDeductFeeModeUser(userID, method)
}

func isPaymentMethodRestrictedForUser(userID int, method string) bool {
	return operation_setting.GetPaymentSetting().UserRestriction(userID, method) != nil
}

func isPaymentMethodRestrictedForContext(c *gin.Context, userID int, method string) bool {
	return !exemptFromPayMethodLimits(c) && isPaymentMethodRestrictedForUser(userID, method)
}

func rejectUserPaymentRestriction(c *gin.Context, userID int, method string) bool {
	if exemptFromPayMethodLimits(c) {
		return false
	}
	restriction := operation_setting.GetPaymentSetting().UserRestriction(userID, method)
	if restriction == nil {
		return false
	}
	message := restriction.MessageEn
	if strings.HasPrefix(strings.ToLower(c.GetHeader("Accept-Language")), "zh") {
		message = restriction.MessageZh
	}
	if strings.TrimSpace(message) == "" {
		message = restriction.MessageEn
	}
	paymentError(c, common.NewMessage(message))
	return true
}

func isPaymentMethodNotYetVisibleForUser(userID int, method map[string]string) bool {
	if userID <= 0 || method == nil {
		return false
	}
	rawShowStart := strings.TrimSpace(method["show_from_user_id"])
	rawShowEnd := strings.TrimSpace(method["show_to_user_id"])
	showStartUserID, hasShowStart := parsePaymentMethodUserIDBound(rawShowStart)
	showEndUserID, hasShowEnd := parsePaymentMethodUserIDBound(rawShowEnd)

	// Ignore an invalid reversed range instead of hiding the method from every user.
	if hasShowStart && hasShowEnd && showStartUserID > showEndUserID {
		return false
	}
	outsideRange := (hasShowStart && userID < showStartUserID) || (hasShowEnd && userID > showEndUserID)
	return outsideRange && !model.IsPaymentMethodWhitelisted(userID, method["type"])
}

func parsePaymentMethodUserIDBound(raw string) (int, bool) {
	if raw == "" {
		return 0, false
	}
	value, err := strconv.Atoi(raw)
	return value, err == nil && value > 0
}

// Administrators bypass per-user payment restrictions and method-specific
// limits. Provider availability, group minimums, account restrictions, and fees
// remain independent.
func exemptFromPayMethodLimits(c *gin.Context) bool {
	return c.GetInt("id") > 0 && c.GetInt("role") >= common.RoleAdminUser
}

func paymentMethodOutsideRange(c *gin.Context, methodType string) bool {
	return !exemptFromPayMethodLimits(c) && isConfiguredPayMethodNotYetVisibleForUser(c.GetInt("id"), methodType)
}

func configuredPayMethod(methodType string) map[string]string {
	methodType = strings.TrimSpace(methodType)
	if methodType == "" {
		return nil
	}
	for _, method := range operation_setting.PayMethods {
		if strings.EqualFold(strings.TrimSpace(method["type"]), methodType) {
			return method
		}
	}
	return nil
}

func isConfiguredPayMethodNotYetVisibleForUser(userID int, methodType string) bool {
	return isPaymentMethodNotYetVisibleForUser(userID, configuredPayMethod(methodType))
}

// Convert the effective minimum once, in the same units used for the quote
// and the order. An empty method returns the group or provider floor alone.
func topupMinimum(c *gin.Context, methodType string, base int64) int64 {
	amount := decimal.NewFromInt(base)
	if methodType != "" && !exemptFromPayMethodLimits(c) {
		raw := strings.TrimSpace(configuredPayMethod(methodType)["min_topup"])
		if minimum, err := strconv.ParseFloat(raw, 64); err == nil && minimum > float64(base) {
			if minimum > common.MaxWalletQuota {
				return common.MaxWalletQuota
			}
			amount = decimal.NewFromFloat(minimum)
		}
	}
	if operation_setting.GetQuotaDisplayType() == operation_setting.QuotaDisplayTypeTokens {
		amount = amount.Mul(decimal.NewFromFloat(common.QuotaPerUnit))
	}
	minimum, err := common.WalletQuotaFromDecimalStrict(amount.Ceil())
	if err != nil {
		return common.MaxWalletQuota
	}
	return int64(minimum)
}

func effectiveTopupGroupRatio(group string) float64 {
	ratio := common.GetTopupGroupRatio(group)
	if ratio <= 0 {
		return 1
	}
	return ratio
}

func paymentSettingMinTopup(group string) int64 {
	return operation_setting.GetPaymentSetting().GetMinTopupForGroup(group, int64(operation_setting.MinTopUp))
}

func getTopUpQuota(amount int64) (int, error) {
	quota := decimal.NewFromInt(amount)
	if operation_setting.GetQuotaDisplayType() == operation_setting.QuotaDisplayTypeTokens {
		quotaPerUnit := decimal.NewFromFloat(common.QuotaPerUnit)
		quota = decimal.NewFromInt(quota.Div(quotaPerUnit).IntPart()).Mul(quotaPerUnit)
	} else {
		quota = quota.Mul(decimal.NewFromFloat(common.QuotaPerUnit))
	}
	return common.WalletQuotaFromDecimalStrict(quota)
}

func getMaxTopUpAmount() int64 {
	if common.QuotaPerUnit <= 0 {
		return 0
	}
	quotaPerUnit := decimal.NewFromFloat(common.QuotaPerUnit)
	maxStoredAmount := decimal.NewFromInt(common.MaxWalletQuota).
		Div(quotaPerUnit).
		Floor()
	if operation_setting.GetQuotaDisplayType() == operation_setting.QuotaDisplayTypeTokens {
		return maxStoredAmount.Add(decimal.NewFromInt(1)).
			Mul(quotaPerUnit).
			Ceil().
			Sub(decimal.NewFromInt(1)).
			IntPart()
	}
	return maxStoredAmount.IntPart()
}

func validateCreditedQuota(quota decimal.Decimal) (int, error) {
	value, err := common.WalletQuotaFromDecimalStrict(quota)
	if err != nil {
		return 0, common.NewMessage("Top-up quota exceeds the range the system can represent")
	}
	if value <= 0 {
		return 0, common.NewMessage("Top-up quota must be greater than 0")
	}
	return value, nil
}

func validateTopUpQuota(amount int64) (int, error) {
	quota, err := getTopUpQuota(amount)
	if err == nil && quota > 0 {
		return quota, nil
	}
	maxAmount := getMaxTopUpAmount()
	if maxAmount > 0 && amount > maxAmount {
		return 0, common.NewMessage("Top-up amount cannot exceed {{max}}", map[string]any{"max": maxAmount})
	}
	return 0, common.NewMessage("Invalid top-up amount")
}

// paymentError answers payment endpoints in their {"message": "error",
// "data": text} shape. When err is or wraps a *common.Message, the response
// also carries message_key and message_params for the web console.
func paymentError(c *gin.Context, err error) {
	if errors.Is(err, model.ErrTopUpQuotaLimitExceeded) {
		err = common.NewMessage("Top-up quota limit exceeded")
	}
	err = common.PublicError(err)
	body := gin.H{"message": "error", "data": err.Error()}
	var message *common.Message
	if errors.As(err, &message) {
		maps.Copy(body, message.Fields())
	}
	c.JSON(http.StatusOK, body)
}

func rejectInvalidCreditedQuota(c *gin.Context, userId int, quota decimal.Decimal) bool {
	creditedQuota, err := validateCreditedQuota(quota)
	if err == nil {
		err = model.ValidateTopUpQuotaCapacity(userId, creditedQuota)
	}
	if err != nil {
		paymentError(c, err)
		return true
	}
	return false
}

// Quotes and orders must both fit the wallet after promotional credit is added.
func checkedTopUpCredit(c *gin.Context, userID int, amount int64, group string) (stored, gift, credit int64, ok bool) {
	stored, gift, credit = model.BuildTopUpStoredCredit(amount, group)
	quota := decimal.NewFromInt(credit).Mul(decimal.NewFromFloat(common.QuotaPerUnit))
	return stored, gift, credit, !rejectInvalidCreditedQuota(c, userID, quota)
}

func rejectInvalidTopUpQuota(c *gin.Context, userId int, amount int64) bool {
	creditedQuota, err := validateTopUpQuota(amount)
	if err == nil {
		err = model.ValidateTopUpQuotaCapacity(userId, creditedQuota)
	}
	if err != nil {
		paymentError(c, err)
		return true
	}
	return false
}

// rejectRestrictedTopup blocks topup and recharge attempts for accounts that
// an administrator restricted or explicitly blocked from topping up.
func rejectRestrictedTopup(c *gin.Context, userId int) bool {
	user, err := model.GetUserCache(userId)
	if err != nil || user == nil {
		return false
	}
	if !user.AccessRestricted && !user.BlockTopup {
		return false
	}
	message := user.RestrictionMessageEn
	if message == "" {
		message = "Your account has been flagged by platform risk control, so some features are temporarily suspended. Please contact customer support for assistance."
	}
	c.JSON(http.StatusOK, gin.H{"message": "error", "data": message})
	return true
}

func RequestEpay(c *gin.Context) {
	if !isEpayTopUpEnabled() {
		paymentError(c, common.NewMessage("Payment method is unavailable"))
		return
	}
	var req EpayRequest
	err := c.ShouldBindJSON(&req)
	if err != nil {
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": "参数错误"})
		return
	}
	id := c.GetInt("id")
	if rejectRestrictedTopup(c, id) {
		return
	}
	if rejectUserPaymentRestriction(c, id, req.PaymentMethod) {
		return
	}
	if paymentMethodOutsideRange(c, req.PaymentMethod) || isPaymentMethodHiddenForContext(c, id, req.PaymentMethod) || isPaymentMethodRestrictedForContext(c, id, req.PaymentMethod) {
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": "Payment method is unavailable"})
		return
	}
	if rejectInvalidTopUpQuota(c, id, req.Amount) {
		return
	}
	group, err := model.GetUserGroup(id, true)
	if err != nil {
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": "获取用户分组失败"})
		return
	}
	minTopup := topupMinimum(c, req.PaymentMethod, paymentSettingMinTopup(group))
	if req.Amount < minTopup {
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": fmt.Sprintf("充值数量不能小于 %d", minTopup)})
		return
	}
	payMoney := getTopUpPayMoneyForContext(c, req.Amount, group)
	payMoney += getProcessingFeeForUser(payMoney, req.PaymentMethod, id)
	if payMoney < 0.01 {
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": "充值金额过低"})
		return
	}

	if !operation_setting.ContainsPayMethod(req.PaymentMethod) {
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": "支付方式不存在"})
		return
	}

	callBackAddress := service.GetCallbackAddress(c)
	returnUrl, _ := url.Parse(paymentReturnPathForRequest(c, "/api/user/epay/return"))
	notifyUrl, _ := url.Parse(callBackAddress + "/api/user/epay/notify")
	tradeNo := fmt.Sprintf("%s%d", common.GetRandomString(6), time.Now().Unix())
	tradeNo = fmt.Sprintf("USR%dNO%s", id, tradeNo)
	storedAmount, giftAmount, creditAmount, ok := checkedTopUpCredit(c, id, req.Amount, group)
	if !ok {
		return
	}
	topUp := &model.TopUp{
		UserId:          id,
		Amount:          storedAmount,
		GiftAmount:      giftAmount,
		CreditAmount:    creditAmount,
		Money:           payMoney,
		TradeNo:         tradeNo,
		PaymentMethod:   req.PaymentMethod,
		PaymentProvider: model.PaymentProviderEpay,
		GroupSnapshot:   group,
		ClientIP:        c.ClientIP(),
		FeeDeductMode:   isDeductFeeModeUser(id),
		CreateTime:      time.Now().Unix(),
		Status:          common.TopUpStatusPending,
	}
	if err = topUp.Insert(); err != nil {
		logger.LogError(c.Request.Context(), fmt.Sprintf("易支付 创建充值订单失败 user_id=%d trade_no=%s payment_method=%s amount=%d error=%q", id, tradeNo, req.PaymentMethod, req.Amount, err.Error()))
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": "创建订单失败"})
		return
	}
	client := GetEpayClient()
	if client == nil {
		_ = model.UpdatePendingTopUpStatus(tradeNo, model.PaymentProviderEpay, common.TopUpStatusFailed)
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": "当前管理员未配置支付信息"})
		return
	}
	uri, params, err := client.Purchase(&epay.PurchaseArgs{
		Type:           req.PaymentMethod,
		ServiceTradeNo: tradeNo,
		Name:           fmt.Sprintf("TUC%d", req.Amount),
		Money:          strconv.FormatFloat(payMoney, 'f', 2, 64),
		Device:         epay.PC,
		NotifyUrl:      notifyUrl,
		ReturnUrl:      returnUrl,
	})
	if err != nil {
		_ = model.UpdatePendingTopUpStatus(tradeNo, model.PaymentProviderEpay, common.TopUpStatusFailed)
		logger.LogError(c.Request.Context(), fmt.Sprintf("易支付 拉起支付失败 user_id=%d trade_no=%s payment_method=%s amount=%d error=%q", id, tradeNo, req.PaymentMethod, req.Amount, err.Error()))
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": "拉起支付失败"})
		return
	}
	logger.LogInfo(c.Request.Context(), fmt.Sprintf("易支付 充值订单创建成功 user_id=%d trade_no=%s payment_method=%s amount=%d money=%.2f uri=%q params=%q", id, tradeNo, req.PaymentMethod, req.Amount, payMoney, uri, common.GetJsonString(params)))
	c.JSON(http.StatusOK, gin.H{"message": "success", "data": params, "url": uri})
}

// tradeNo lock
var orderLocks sync.Map
var createLock sync.Mutex

// refCountedMutex 带引用计数的互斥锁，确保最后一个使用者才从 map 中删除
type refCountedMutex struct {
	mu       sync.Mutex
	refCount int
}

// LockOrder 尝试对给定订单号加锁
func LockOrder(tradeNo string) {
	createLock.Lock()
	var rcm *refCountedMutex
	if v, ok := orderLocks.Load(tradeNo); ok {
		rcm = v.(*refCountedMutex)
	} else {
		rcm = &refCountedMutex{}
		orderLocks.Store(tradeNo, rcm)
	}
	rcm.refCount++
	createLock.Unlock()
	rcm.mu.Lock()
}

// UnlockOrder 释放给定订单号的锁
func UnlockOrder(tradeNo string) {
	v, ok := orderLocks.Load(tradeNo)
	if !ok {
		return
	}
	rcm := v.(*refCountedMutex)
	rcm.mu.Unlock()

	createLock.Lock()
	rcm.refCount--
	if rcm.refCount == 0 {
		orderLocks.Delete(tradeNo)
	}
	createLock.Unlock()
}

func EpayNotify(c *gin.Context) {
	if !isEpayWebhookEnabled() {
		logger.LogWarn(c.Request.Context(), common.LogText("Epay webhook rejected reason=webhook_disabled path=%q client_ip=%s", c.Request.RequestURI, c.ClientIP()))
		_, _ = c.Writer.Write([]byte("fail"))
		return
	}

	var params map[string]string

	if c.Request.Method == "POST" {
		// POST 请求：从 POST body 解析参数
		if err := c.Request.ParseForm(); err != nil {
			logger.LogError(c.Request.Context(), common.LogText("Epay webhook failed to parse POST form path=%q client_ip=%s error=%q", c.Request.RequestURI, c.ClientIP(), err.Error()))
			_, _ = c.Writer.Write([]byte("fail"))
			return
		}
		params = lo.Reduce(lo.Keys(c.Request.PostForm), func(r map[string]string, t string, i int) map[string]string {
			r[t] = c.Request.PostForm.Get(t)
			return r
		}, map[string]string{})
	} else {
		// GET 请求：从 URL Query 解析参数
		params = lo.Reduce(lo.Keys(c.Request.URL.Query()), func(r map[string]string, t string, i int) map[string]string {
			r[t] = c.Request.URL.Query().Get(t)
			return r
		}, map[string]string{})
	}
	logger.LogInfo(c.Request.Context(), common.LogText("Epay webhook received request path=%q client_ip=%s method=%s params=%q", c.Request.RequestURI, c.ClientIP(), c.Request.Method, common.GetJsonString(params)))

	if len(params) == 0 {
		logger.LogWarn(c.Request.Context(), common.LogText("Epay webhook params are empty path=%q client_ip=%s", c.Request.RequestURI, c.ClientIP()))
		_, _ = c.Writer.Write([]byte("fail"))
		return
	}
	client := GetEpayClient()
	if client == nil {
		logger.LogError(c.Request.Context(), common.LogText("Epay client is not initialized path=%q client_ip=%s", c.Request.RequestURI, c.ClientIP()))
		_, err := c.Writer.Write([]byte("fail"))
		if err != nil {
			logger.LogError(c.Request.Context(), common.LogText("Epay webhook failed to write response path=%q client_ip=%s error=%q", c.Request.RequestURI, c.ClientIP(), err.Error()))
		}
		return
	}
	verifyInfo, err := client.Verify(params)
	if err != nil || !verifyInfo.VerifyStatus {
		if _, writeErr := c.Writer.Write([]byte("fail")); writeErr != nil {
			logger.LogError(c.Request.Context(), common.LogText("Epay webhook failed to write response path=%q client_ip=%s error=%q", c.Request.RequestURI, c.ClientIP(), writeErr.Error()))
		}
		if err != nil {
			logger.LogWarn(c.Request.Context(), common.LogText("Epay webhook signature verification failed path=%q client_ip=%s verify_error=%q", c.Request.RequestURI, c.ClientIP(), err.Error()))
		} else {
			logger.LogWarn(c.Request.Context(), common.LogText("Epay webhook signature verification failed path=%q client_ip=%s verify_status=false", c.Request.RequestURI, c.ClientIP()))
		}
		return
	}
	if !epayCallbackPartnerMatches(client, params) {
		if _, writeErr := c.Writer.Write([]byte("fail")); writeErr != nil {
			logger.LogError(c.Request.Context(), common.LogText("Epay webhook failed to write response path=%q client_ip=%s error=%q", c.Request.RequestURI, c.ClientIP(), writeErr.Error()))
		}
		logger.LogWarn(c.Request.Context(), common.LogText("Epay webhook partner id mismatch path=%q client_ip=%s callback_pid=%q", c.Request.RequestURI, c.ClientIP(), params["pid"]))
		return
	}
	logger.LogInfo(c.Request.Context(), common.LogText("Epay webhook signature verified trade_no=%s callback_type=%s trade_status=%s client_ip=%s verify_info=%q", verifyInfo.ServiceTradeNo, verifyInfo.Type, verifyInfo.TradeStatus, c.ClientIP(), common.GetJsonString(verifyInfo)))

	if verifyInfo.TradeStatus == epay.StatusTradeSuccess {
		// 进程内锁只是优化；重复/并发回调的正确性由 RechargeEpay 的
		// 数据库行锁 + 事务内状态校验保证（多实例部署下同样安全）。
		LockOrder(verifyInfo.ServiceTradeNo)
		defer UnlockOrder(verifyInfo.ServiceTradeNo)
		quotaAdded, err := model.RechargeEpay(verifyInfo.ServiceTradeNo, verifyInfo.Type, c.ClientIP(), model.TopUpPaidReceipt{Currency: "CNY", Amount: params["money"]})
		capturePaymentWhitelistReceipt(verifyInfo.ServiceTradeNo, model.PaymentProviderEpay, "CNY", params["money"])
		if err != nil {
			switch {
			case errors.Is(err, model.ErrTopUpNotFound):
				logger.LogWarn(c.Request.Context(), common.LogText("Epay callback order not found trade_no=%s callback_type=%s client_ip=%s verify_info=%q", verifyInfo.ServiceTradeNo, verifyInfo.Type, c.ClientIP(), common.GetJsonString(verifyInfo)))
			case errors.Is(err, model.ErrPaymentMethodMismatch):
				logger.LogWarn(c.Request.Context(), common.LogText("Epay order payment gateway mismatch trade_no=%s callback_type=%s client_ip=%s", verifyInfo.ServiceTradeNo, verifyInfo.Type, c.ClientIP()))
			case errors.Is(err, model.ErrTopUpStatusInvalid):
				logger.LogWarn(c.Request.Context(), common.LogText("Epay order status invalid trade_no=%s callback_type=%s client_ip=%s", verifyInfo.ServiceTradeNo, verifyInfo.Type, c.ClientIP()))
			default:
				logger.LogError(c.Request.Context(), common.LogText("Epay top-up processing failed trade_no=%s client_ip=%s error=%q", verifyInfo.ServiceTradeNo, c.ClientIP(), err.Error()))
			}
			if _, writeErr := c.Writer.Write([]byte("fail")); writeErr != nil {
				logger.LogError(c.Request.Context(), common.LogText("Epay webhook failed to write response trade_no=%s client_ip=%s error=%q", verifyInfo.ServiceTradeNo, c.ClientIP(), writeErr.Error()))
			}
			return
		}
		logger.LogInfo(c.Request.Context(), common.LogText("Epay top-up succeeded trade_no=%s callback_type=%s credited_quota=%d client_ip=%s", verifyInfo.ServiceTradeNo, verifyInfo.Type, quotaAdded, c.ClientIP()))
	} else {
		logger.LogInfo(c.Request.Context(), common.LogText("Epay webhook ignored event trade_no=%s callback_type=%s trade_status=%s client_ip=%s verify_info=%q", verifyInfo.ServiceTradeNo, verifyInfo.Type, verifyInfo.TradeStatus, c.ClientIP(), common.GetJsonString(verifyInfo)))
	}
	if _, writeErr := c.Writer.Write([]byte("success")); writeErr != nil {
		logger.LogError(c.Request.Context(), common.LogText("Epay webhook failed to write response trade_no=%s client_ip=%s error=%q", verifyInfo.ServiceTradeNo, c.ClientIP(), writeErr.Error()))
	}
}

// EpayReturn handles the browser return from Epay. The server notification is
// still the primary callback, but completing here closes the gap when a
// provider or reverse proxy drops the asynchronous notification.
func EpayReturn(c *gin.Context) {
	var params map[string]string
	if c.Request.Method == http.MethodPost {
		if err := c.Request.ParseForm(); err != nil {
			c.Redirect(http.StatusFound, paymentReturnPathForRequest(c, "/wallet?show_history=true&pay=fail"))
			return
		}
		params = lo.Reduce(lo.Keys(c.Request.PostForm), func(result map[string]string, key string, _ int) map[string]string {
			result[key] = c.Request.PostForm.Get(key)
			return result
		}, map[string]string{})
	} else {
		params = lo.Reduce(lo.Keys(c.Request.URL.Query()), func(result map[string]string, key string, _ int) map[string]string {
			result[key] = c.Request.URL.Query().Get(key)
			return result
		}, map[string]string{})
	}

	client := GetEpayClient()
	if len(params) == 0 || client == nil {
		c.Redirect(http.StatusFound, paymentReturnPathForRequest(c, "/wallet?show_history=true&pay=fail"))
		return
	}
	verifyInfo, err := client.Verify(params)
	if err != nil || !verifyInfo.VerifyStatus {
		c.Redirect(http.StatusFound, paymentReturnPathForRequest(c, "/wallet?show_history=true&pay=fail"))
		return
	}
	if verifyInfo.TradeStatus != epay.StatusTradeSuccess {
		c.Redirect(http.StatusFound, paymentReturnPathForRequest(c, "/wallet?show_history=true&pay=pending"))
		return
	}

	tradeNo := verifyInfo.ServiceTradeNo
	LockOrder(tradeNo)
	topUp := model.GetTopUpByTradeNo(tradeNo)
	if topUp != nil && topUp.PaymentProvider == model.PaymentProviderEpay && topUp.Status == common.TopUpStatusPending {
		_, err = model.RechargeEpay(tradeNo, verifyInfo.Type, c.ClientIP(), model.TopUpPaidReceipt{Currency: "CNY", Amount: params["money"]})
	}
	UnlockOrder(tradeNo)

	topUp = model.GetTopUpByTradeNo(tradeNo)
	if err == nil && topUp != nil && topUp.Status == common.TopUpStatusSuccess {
		capturePaymentWhitelistReceipt(tradeNo, model.PaymentProviderEpay, "CNY", params["money"])
		c.Redirect(http.StatusFound, paymentReturnPathForRequest(c, "/wallet?show_history=true&pay=success"))
		return
	}
	c.Redirect(http.StatusFound, paymentReturnPathForRequest(c, "/wallet?show_history=true&pay=fail"))
}

func RequestAmount(c *gin.Context) {
	var req AmountRequest
	err := c.ShouldBindJSON(&req)
	if err != nil {
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": "参数错误"})
		return
	}

	id := c.GetInt("id")
	if rejectRestrictedTopup(c, id) {
		return
	}
	if req.PaymentMethod != "" && (!operation_setting.ContainsPayMethod(req.PaymentMethod) || paymentMethodOutsideRange(c, req.PaymentMethod) || isPaymentMethodHiddenForContext(c, id, req.PaymentMethod) || isPaymentMethodRestrictedForContext(c, id, req.PaymentMethod)) {
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": "Payment method is unavailable"})
		return
	}
	if rejectInvalidTopUpQuota(c, id, req.Amount) {
		return
	}
	group, err := model.GetUserGroup(id, true)
	if err != nil {
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": "获取用户分组失败"})
		return
	}
	minTopup := topupMinimum(c, req.PaymentMethod, paymentSettingMinTopup(group))
	if req.Amount < minTopup {
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": fmt.Sprintf("充值数量不能小于 %d", minTopup)})
		return
	}
	if _, _, _, ok := checkedTopUpCredit(c, id, req.Amount, group); !ok {
		return
	}
	payMoney := getTopUpPayMoneyForContext(c, req.Amount, group)
	if req.PaymentMethod != "" {
		payMoney += getProcessingFeeForUser(payMoney, req.PaymentMethod, id)
	}
	if payMoney <= 0.01 {
		c.JSON(http.StatusOK, gin.H{"message": "error", "data": "充值金额过低"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "success", "data": strconv.FormatFloat(payMoney, 'f', 2, 64)})
}

func GetUserTopUps(c *gin.Context) {
	userId := c.GetInt("id")
	pageInfo := common.GetPageQuery(c)
	keyword := c.Query("keyword")
	if c.Query("include_redemptions") == "true" {
		records, total, err := model.GetWalletHistory(userId, keyword, pageInfo)
		if err != nil {
			common.ApiError(c, err)
			return
		}
		pageInfo.SetTotal(int(total))
		pageInfo.SetItems(records)
		common.ApiSuccess(c, pageInfo)
		return
	}

	var (
		topups []*model.TopUp
		total  int64
		err    error
	)
	if keyword != "" {
		topups, total, err = model.SearchUserTopUps(userId, keyword, pageInfo)
	} else {
		topups, total, err = model.GetUserTopUps(userId, pageInfo)
	}
	if err != nil {
		common.ApiError(c, err)
		return
	}

	pageInfo.SetTotal(int(total))
	pageInfo.SetItems(topups)
	common.ApiSuccess(c, pageInfo)
}

// GetAllTopUps 管理员获取全平台充值记录
func GetAllTopUps(c *gin.Context) {
	pageInfo := common.GetPageQuery(c)
	keyword := c.Query("keyword")
	if c.Query("include_redemptions") == "true" {
		records, total, err := model.GetWalletHistory(0, keyword, pageInfo)
		if err != nil {
			common.ApiError(c, err)
			return
		}
		pageInfo.SetTotal(int(total))
		pageInfo.SetItems(records)
		common.ApiSuccess(c, pageInfo)
		return
	}

	var (
		topups []*model.TopUp
		total  int64
		err    error
	)
	if keyword != "" {
		topups, total, err = model.SearchAllTopUps(keyword, pageInfo)
	} else {
		topups, total, err = model.GetAllTopUps(pageInfo)
	}
	if err != nil {
		common.ApiError(c, err)
		return
	}

	pageInfo.SetTotal(int(total))
	pageInfo.SetItems(topups)
	common.ApiSuccess(c, pageInfo)
}

type AdminCompleteTopupRequest struct {
	TradeNo string `json:"trade_no"`
}

// AdminCompleteTopUp 管理员补单接口
func AdminCompleteTopUp(c *gin.Context) {
	var req AdminCompleteTopupRequest
	if err := c.ShouldBindJSON(&req); err != nil || req.TradeNo == "" {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}

	// 订单级互斥，防止并发补单
	LockOrder(req.TradeNo)
	defer UnlockOrder(req.TradeNo)

	if err := model.ManualCompleteTopUp(req.TradeNo, c.ClientIP()); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, nil)
}
