package controller

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/stretchr/testify/require"
)

func TestMigratedPresetPricingIsSharedByPaymentGateways(t *testing.T) {
	originalPaymentSetting := *operation_setting.GetPaymentSetting()
	originalTopupRatio := common.TopupGroupRatio2JSONString()
	originalPrice := operation_setting.Price
	originalStripeUnitPrice := setting.StripeUnitPrice
	originalWaffoUnitPrice := setting.WaffoUnitPrice
	t.Cleanup(func() {
		*operation_setting.GetPaymentSetting() = originalPaymentSetting
		require.NoError(t, common.UpdateTopupGroupRatioByJSONString(originalTopupRatio))
		operation_setting.Price = originalPrice
		setting.StripeUnitPrice = originalStripeUnitPrice
		setting.WaffoUnitPrice = originalWaffoUnitPrice
	})

	operation_setting.Price = 1
	setting.StripeUnitPrice = 1
	setting.WaffoUnitPrice = 1
	require.NoError(t, common.UpdateTopupGroupRatioByJSONString(`{"default":1,"vip":0.05}`))
	overrideAmount := int64(20)
	overridePrice := 10.0
	*operation_setting.GetPaymentSetting() = operation_setting.PaymentSetting{
		AmountOptions:  []int{100},
		AmountDiscount: map[int]float64{100: 0.5},
		AmountGift:     map[int]int64{},
		GroupAmountOverrides: map[string]map[int]operation_setting.GroupAmountOverride{
			"vip": {100: {Amount: &overrideAmount, DiscountedPrice: &overridePrice}},
		},
	}

	require.InDelta(t, 10, getPayMoney(20, "vip"), 0.000001)
	require.InDelta(t, 10, getStripePayMoney(20, "vip"), 0.000001)
	require.InDelta(t, 10, getWaffoPayMoney(20, "vip"), 0.000001)
}

func TestGroupTopupAmountOptionsPreferConfiguredGroupOptions(t *testing.T) {
	amount := int64(200)
	price := 20.0
	paymentSetting := &operation_setting.PaymentSetting{
		AmountOptions: []int{10, 20, 50},
		GroupAmountOverrides: map[string]map[int]operation_setting.GroupAmountOverride{
			"vip": {
				20:  {Amount: &amount},
				400: {DiscountedPrice: &price},
			},
		},
	}

	require.Equal(t, []int{10, 20, 50, 400}, getTopupBaseAmountOptions(paymentSetting, "vip"))
	require.Equal(t, []int{10, 20, 50}, getTopupBaseAmountOptions(paymentSetting, "default"))
}

func TestGroupRatioIsUsedWhenGroupAmountHasNoOverride(t *testing.T) {
	originalPaymentSetting := *operation_setting.GetPaymentSetting()
	originalTopupRatio := common.TopupGroupRatio2JSONString()
	originalPrice := operation_setting.Price
	t.Cleanup(func() {
		*operation_setting.GetPaymentSetting() = originalPaymentSetting
		require.NoError(t, common.UpdateTopupGroupRatioByJSONString(originalTopupRatio))
		operation_setting.Price = originalPrice
	})

	operation_setting.Price = 1
	require.NoError(t, common.UpdateTopupGroupRatioByJSONString(`{"default":1,"svip":0.5}`))
	*operation_setting.GetPaymentSetting() = operation_setting.PaymentSetting{
		AmountOptions:        []int{400},
		AmountDiscount:       map[int]float64{400: 0.8},
		AmountGift:           map[int]int64{},
		GroupAmountOverrides: map[string]map[int]operation_setting.GroupAmountOverride{},
	}

	require.InDelta(t, 160, getPayMoney(400, "svip"), 0.000001)
}
