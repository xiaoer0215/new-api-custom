package operation_setting

import (
	"math"
	"sort"
	"strconv"
	"strings"

	"github.com/Calcium-Ion/go-epay/epay"
	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/config"
)

type ProcessingFeeTier struct {
	StartAmount float64 `json:"start_amount"`
	EndAmount   float64 `json:"end_amount"`
	FixedFee    float64 `json:"fixed_fee"`
	Min         float64 `json:"min,omitempty"`
	Max         float64 `json:"max,omitempty"`
	Amount      float64 `json:"amount,omitempty"`
	Rate        float64 `json:"rate,omitempty"`
}

type GroupAmountOverride struct {
	DiscountedPrice *float64 `json:"discounted_price,omitempty"`
	Gift            *int64   `json:"gift,omitempty"`
	Amount          *int64   `json:"amount,omitempty"`
}

type UserPaymentRestriction struct {
	UserID    int      `json:"user_id"`
	Methods   []string `json:"methods"`
	MessageZh string   `json:"message_zh"`
	MessageEn string   `json:"message_en"`
}

func (p *PaymentSetting) UserRestriction(userID int, method string) *UserPaymentRestriction {
	if p == nil || userID <= 0 {
		return nil
	}
	method = strings.TrimSpace(strings.ToLower(method))
	for i := range p.UserRestrictions {
		r := &p.UserRestrictions[i]
		if r.UserID != userID {
			continue
		}
		for _, item := range r.Methods {
			if strings.TrimSpace(strings.ToLower(item)) == method {
				return r
			}
		}
	}
	return nil
}

const maxProcessingFeeTiers = 5

type PaymentSetting struct {
	AmountOptions        []int                                  `json:"amount_options"`
	AmountDiscount       map[int]float64                        `json:"amount_discount"` // 充值金额对应的折扣，例如 100 元 0.9 表示 100 元充值享受 9 折优惠
	AmountGift           map[int]int64                          `json:"amount_gift"`
	CustomDiscount       float64                                `json:"custom_discount"`
	GroupAmountOverrides map[string]map[int]GroupAmountOverride `json:"group_amount_overrides"`
	GroupMinTopup        map[string]int64                       `json:"group_min_topup"`

	ComplianceConfirmed        bool                     `json:"compliance_confirmed"`
	ComplianceTermsVersion     string                   `json:"compliance_terms_version"`
	ComplianceConfirmedAt      int64                    `json:"compliance_confirmed_at"`
	ComplianceConfirmedBy      int                      `json:"compliance_confirmed_by"`
	ComplianceConfirmedIP      string                   `json:"compliance_confirmed_ip"`
	ProcessingFeeThreshold     float64                  `json:"processing_fee_threshold"`
	ProcessingFeeMethods       []string                 `json:"processing_fee_methods"`
	ProcessingFeeTiers         []ProcessingFeeTier      `json:"processing_fee_tiers"`
	ProcessingFeeAmount        float64                  `json:"processing_fee_amount"`
	ProcessingFeeRate          float64                  `json:"processing_fee_rate"`
	DeductFeeModeEnabled       bool                     `json:"deduct_fee_mode_enabled"`
	DeductFeeModeStartUserID   int                      `json:"deduct_fee_mode_start_user_id"`
	DeductFeeModeWhitelistIDs  string                   `json:"deduct_fee_mode_whitelist_ids"`
	DeductFeeModeHiddenMethods []string                 `json:"deduct_fee_mode_hidden_methods"`
	UserRestrictions           []UserPaymentRestriction `json:"user_restrictions"`
	// 易支付签名方式：MD5 使用 EpayKey；RSA 使用商户私钥签名请求、平台公钥验证回调。
	EpaySignType           string `json:"epay_sign_type"`
	EpayMerchantPrivateKey string `json:"epay_merchant_private_key"`
	EpayPlatformPublicKey  string `json:"epay_platform_public_key"`
}

const CurrentComplianceTermsVersion = "v1"

const (
	EpaySignTypeMD5 = "MD5"
	EpaySignTypeRSA = "RSA"

	EpaySignTypeOptionKey           = "payment_setting.epay_sign_type"
	EpayMerchantPrivateKeyOptionKey = "payment_setting.epay_merchant_private_key"
	EpayPlatformPublicKeyOptionKey  = "payment_setting.epay_platform_public_key"
)

// 默认配置
var paymentSetting = PaymentSetting{
	AmountOptions:              []int{10, 20, 50, 100, 200, 500},
	AmountDiscount:             map[int]float64{},
	AmountGift:                 map[int]int64{},
	GroupAmountOverrides:       map[string]map[int]GroupAmountOverride{},
	GroupMinTopup:              map[string]int64{},
	ProcessingFeeThreshold:     0,
	ProcessingFeeAmount:        0,
	ProcessingFeeRate:          0,
	ProcessingFeeMethods:       []string{},
	ProcessingFeeTiers:         []ProcessingFeeTier{},
	DeductFeeModeEnabled:       false,
	DeductFeeModeStartUserID:   0,
	DeductFeeModeWhitelistIDs:  "",
	DeductFeeModeHiddenMethods: []string{},
	UserRestrictions:           []UserPaymentRestriction{},
	// 没有保存过签名方式的站点按 MD5 运行，升级后行为不变。
	EpaySignType: EpaySignTypeMD5,
}

func init() {
	// 注册到全局配置管理器
	config.GlobalConfig.Register("payment_setting", &paymentSetting)
}

func GetPaymentSetting() *PaymentSetting {
	return &paymentSetting
}

func IsPaymentComplianceConfirmed() bool {
	return paymentSetting.ComplianceConfirmed &&
		paymentSetting.ComplianceTermsVersion == CurrentComplianceTermsVersion
}

func (p *PaymentSetting) IsDeductFeeModeUser(userID int) bool {
	if p == nil || !p.DeductFeeModeEnabled || userID <= 0 {
		return false
	}
	if p.IsDeductFeeModeWhitelistUser(userID) {
		return false
	}
	if p.DeductFeeModeStartUserID <= 0 {
		return true
	}
	return userID >= p.DeductFeeModeStartUserID
}

func (p *PaymentSetting) IsDeductFeeModeWhitelistUser(userID int) bool {
	if p == nil || userID <= 0 {
		return false
	}
	for _, item := range strings.FieldsFunc(p.DeductFeeModeWhitelistIDs, func(r rune) bool {
		return r == ',' || r == '\n' || r == '\r' || r == '\t' || r == ' ' || r == '\uFF0C' || r == ';' || r == '\uFF1B'
	}) {
		id, err := strconv.Atoi(strings.TrimSpace(item))
		if err == nil && id == userID {
			return true
		}
	}
	return false
}

func (p *PaymentSetting) IsDeductFeeModeHiddenMethod(method string) bool {
	if p == nil {
		return false
	}
	method = strings.TrimSpace(strings.ToLower(method))
	if method == "" {
		return false
	}
	for _, item := range p.DeductFeeModeHiddenMethods {
		if strings.TrimSpace(strings.ToLower(item)) == method {
			return true
		}
	}
	return false
}

func (p *PaymentSetting) normalizedProcessingFeeTiers() []ProcessingFeeTier {
	if p == nil || len(p.ProcessingFeeTiers) == 0 {
		return nil
	}
	tiers := make([]ProcessingFeeTier, 0, len(p.ProcessingFeeTiers))
	for _, tier := range p.ProcessingFeeTiers {
		if len(tiers) >= maxProcessingFeeTiers {
			break
		}
		legacyFormat := tier.StartAmount == 0 && tier.EndAmount == 0 && tier.FixedFee == 0 &&
			(tier.Min != 0 || tier.Max != 0 || tier.Amount != 0 || tier.Rate != 0)
		if legacyFormat {
			tier.StartAmount = tier.Min
			tier.EndAmount = tier.Max
			tier.FixedFee = tier.Amount
		} else {
			tier.Min = tier.StartAmount
			tier.Max = tier.EndAmount
			tier.Amount = tier.FixedFee
		}
		if tier.StartAmount < 0 || tier.EndAmount < 0 || tier.FixedFee < 0 || tier.Rate < 0 {
			continue
		}
		if math.IsNaN(tier.StartAmount) || math.IsNaN(tier.EndAmount) || math.IsNaN(tier.FixedFee) ||
			math.IsInf(tier.StartAmount, 0) || math.IsInf(tier.EndAmount, 0) || math.IsInf(tier.FixedFee, 0) ||
			math.IsNaN(tier.Rate) || math.IsInf(tier.Rate, 0) {
			continue
		}
		if tier.EndAmount > 0 && tier.EndAmount <= tier.StartAmount {
			continue
		}
		if tier.FixedFee <= 0 && tier.Rate <= 0 {
			continue
		}
		tiers = append(tiers, tier)
	}
	sort.SliceStable(tiers, func(i, j int) bool {
		return tiers[i].StartAmount < tiers[j].StartAmount
	})
	return tiers
}

func (p *PaymentSetting) GetProcessingFeeTiers() []ProcessingFeeTier {
	result := p.normalizedProcessingFeeTiers()
	if result == nil {
		return []ProcessingFeeTier{}
	}
	return append([]ProcessingFeeTier(nil), result...)
}

func (p *PaymentSetting) PaymentMethodHasProcessingFee(method string) bool {
	if p == nil || p.ProcessingFeeThreshold <= 0 ||
		(p.ProcessingFeeAmount <= 0 && p.ProcessingFeeRate <= 0 && len(p.normalizedProcessingFeeTiers()) == 0) {
		return false
	}
	method = strings.TrimSpace(method)
	if method == "" || len(p.ProcessingFeeMethods) == 0 {
		return false
	}
	for _, item := range p.ProcessingFeeMethods {
		if strings.EqualFold(strings.TrimSpace(item), method) {
			return true
		}
	}
	return false
}

func (p *PaymentSetting) GetProcessingFee(payAmount float64, method string) float64 {
	if p == nil || payAmount <= 0 || payAmount > p.ProcessingFeeThreshold || !p.PaymentMethodHasProcessingFee(method) {
		return 0
	}
	for _, tier := range p.normalizedProcessingFeeTiers() {
		if payAmount < tier.StartAmount {
			break
		}
		if tier.EndAmount > 0 && payAmount > tier.EndAmount {
			continue
		}
		fee := tier.FixedFee + payAmount*tier.Rate/100
		if fee > 0 && !math.IsNaN(fee) && !math.IsInf(fee, 0) {
			return fee
		}
	}
	fee := p.ProcessingFeeAmount + payAmount*p.ProcessingFeeRate/100
	if fee <= 0 || math.IsNaN(fee) || math.IsInf(fee, 0) {
		return 0
	}
	return fee
}

func (p *PaymentSetting) GetGroupAmountOverride(group string, amount int64) (GroupAmountOverride, bool) {
	if p == nil || strings.TrimSpace(group) == "" || p.GroupAmountOverrides == nil {
		return GroupAmountOverride{}, false
	}
	items, ok := p.GroupAmountOverrides[strings.TrimSpace(group)]
	if !ok {
		return GroupAmountOverride{}, false
	}
	override, ok := items[int(amount)]
	return override, ok
}

func (p *PaymentSetting) GetAmountForGroup(amount int64, group string) int64 {
	if override, ok := p.GetGroupAmountOverride(group, amount); ok && override.Amount != nil && *override.Amount > 0 {
		return *override.Amount
	}
	return amount
}

// ResolveTopUpAmount resolves a wallet amount against the optional group
// override. The input can be either the configured base amount or the
// effective credited amount returned by the wallet API.
func (p *PaymentSetting) ResolveTopUpAmount(amount int64, group string) (int64, int64, GroupAmountOverride, bool) {
	if amount <= 0 {
		return amount, amount, GroupAmountOverride{}, false
	}
	if override, ok := p.GetGroupAmountOverride(group, amount); ok {
		effectiveAmount := amount
		if override.Amount != nil && *override.Amount > 0 {
			effectiveAmount = *override.Amount
		}
		return amount, effectiveAmount, override, true
	}
	if baseAmount, override, ok := p.GetGroupAmountOverrideByEffectiveAmount(group, amount); ok {
		return baseAmount, amount, override, true
	}
	return amount, amount, GroupAmountOverride{}, false
}

func (p *PaymentSetting) HasGroupPricingOverride(group string) bool {
	if p == nil || strings.TrimSpace(group) == "" {
		return false
	}
	for _, override := range p.GroupAmountOverrides[strings.TrimSpace(group)] {
		if override.DiscountedPrice != nil || (override.Amount != nil && *override.Amount > 0) {
			return true
		}
	}
	return false
}

func (p *PaymentSetting) GetGroupAmountOverrideByEffectiveAmount(group string, effectiveAmount int64) (int64, GroupAmountOverride, bool) {
	if p == nil || strings.TrimSpace(group) == "" || effectiveAmount <= 0 {
		return 0, GroupAmountOverride{}, false
	}
	var (
		matchedBase        int64
		matchedOverride    GroupAmountOverride
		matchedExplicitAmt bool
		found              bool
	)
	for baseAmount, override := range p.GroupAmountOverrides[strings.TrimSpace(group)] {
		overrideAmount := int64(baseAmount)
		explicitAmount := override.Amount != nil && *override.Amount > 0
		if explicitAmount {
			overrideAmount = *override.Amount
		}
		if overrideAmount != effectiveAmount {
			continue
		}
		candidateBase := int64(baseAmount)
		if !found || (explicitAmount && !matchedExplicitAmt) ||
			(explicitAmount == matchedExplicitAmt && candidateBase < matchedBase) {
			matchedBase = candidateBase
			matchedOverride = override
			matchedExplicitAmt = explicitAmount
			found = true
		}
	}
	return matchedBase, matchedOverride, found
}

func (p *PaymentSetting) HasAmountOption(amount int64) bool {
	if p == nil || amount <= 0 {
		return false
	}
	amountInt := int(amount)
	for _, option := range p.AmountOptions {
		if option == amountInt {
			return true
		}
	}
	_, discountExists := p.AmountDiscount[amountInt]
	_, giftExists := p.AmountGift[amountInt]
	return discountExists || giftExists
}

func (p *PaymentSetting) GetPresetDiscountedPrice(amount int64) (float64, bool) {
	if p == nil || amount <= 0 || !p.HasAmountOption(amount) {
		return 0, false
	}
	return float64(amount) * p.GetDiscount(amount), true
}

func (p *PaymentSetting) GetGroupDiscountedPrice(group string, amount int64) (float64, bool) {
	if _, override, found := p.GetGroupAmountOverrideByEffectiveAmount(group, amount); found && override.DiscountedPrice != nil && *override.DiscountedPrice > 0 {
		return *override.DiscountedPrice, true
	}
	if override, ok := p.GetGroupAmountOverride(group, amount); ok && override.DiscountedPrice != nil && *override.DiscountedPrice > 0 {
		return *override.DiscountedPrice, true
	}
	return 0, false
}

func (p *PaymentSetting) GetDiscount(amount int64) float64 {
	if p != nil && p.AmountDiscount != nil && p.AmountDiscount[int(amount)] > 0 {
		return p.AmountDiscount[int(amount)]
	}
	return 1
}

func (p *PaymentSetting) GetDiscountForGroup(amount int64, group string) float64 {
	if discountedPrice, ok := p.GetGroupDiscountedPrice(group, amount); ok && amount > 0 {
		return discountedPrice / float64(amount)
	}
	if discountedPrice, ok := p.GetPresetDiscountedPrice(amount); ok && amount > 0 {
		return discountedPrice / float64(amount)
	}
	return 1
}

// GetTopUpDiscount applies the global amount discount after group pricing has
// been resolved. A group-specific discounted price is handled separately.
func (p *PaymentSetting) GetTopUpDiscount(amount int64, group string) float64 {
	baseAmount, _, _, _ := p.ResolveTopUpAmount(amount, group)
	return p.GetDiscount(baseAmount)
}

func (p *PaymentSetting) GetGift(amount int64) int64 {
	if p != nil && p.AmountGift != nil && p.AmountGift[int(amount)] > 0 {
		return p.AmountGift[int(amount)]
	}
	return 0
}

func (p *PaymentSetting) GetGiftForGroup(amount int64, group string) int64 {
	if _, override, found := p.GetGroupAmountOverrideByEffectiveAmount(group, amount); found && override.Gift != nil && *override.Gift > 0 {
		return *override.Gift
	}
	if override, ok := p.GetGroupAmountOverride(group, amount); ok && override.Gift != nil && *override.Gift > 0 {
		return *override.Gift
	}
	return p.GetGift(amount)
}

func (p *PaymentSetting) GetMinTopupForGroup(group string, fallback int64) int64 {
	if p != nil && p.GroupMinTopup != nil && p.GroupMinTopup[strings.TrimSpace(group)] > 0 {
		return p.GroupMinTopup[strings.TrimSpace(group)]
	}
	if fallback > 0 {
		return fallback
	}
	return 1
}

func (p *PaymentSetting) GetCustomDiscount() float64 {
	if p == nil || p.CustomDiscount <= 0 || p.CustomDiscount >= 1 {
		return 0
	}
	return p.CustomDiscount
}

// ValidateEpaySignOption checks a change to the Epay signing settings against
// the saved ones. While RSA is active, both keys must parse; under MD5 only a
// newly entered key is checked.
func ValidateEpaySignOption(key, value string) error {
	if key != EpaySignTypeOptionKey && key != EpayMerchantPrivateKeyOptionKey && key != EpayPlatformPublicKeyOptionKey {
		return nil
	}
	// Saved values are written under OptionMapRWMutex by the option update path.
	common.OptionMapRWMutex.RLock()
	signType := paymentSetting.EpaySignType
	privateKey := paymentSetting.EpayMerchantPrivateKey
	publicKey := paymentSetting.EpayPlatformPublicKey
	common.OptionMapRWMutex.RUnlock()
	switch key {
	case EpaySignTypeOptionKey:
		if value != EpaySignTypeMD5 && value != EpaySignTypeRSA {
			return common.NewMessage("Epay signature type must be MD5 or RSA")
		}
		signType = value
	case EpayMerchantPrivateKeyOptionKey:
		privateKey = value
	case EpayPlatformPublicKeyOptionKey:
		publicKey = value
	}
	rsaActive := signType == EpaySignTypeRSA
	if rsaActive || (key == EpayMerchantPrivateKeyOptionKey && strings.TrimSpace(value) != "") {
		if _, err := epay.ParseRSAPrivateKey(privateKey); err != nil {
			return common.NewMessage("The Epay merchant private key is missing or invalid")
		}
	}
	if rsaActive || (key == EpayPlatformPublicKeyOptionKey && strings.TrimSpace(value) != "") {
		if _, err := epay.ParseRSAPublicKey(publicKey); err != nil {
			return common.NewMessage("The Epay platform public key is missing or invalid")
		}
	}
	return nil
}
