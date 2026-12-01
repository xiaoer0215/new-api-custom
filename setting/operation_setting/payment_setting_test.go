package operation_setting

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestPaymentSettingGroupPricingAndGift(t *testing.T) {
	price := 90.0
	gift := int64(20)
	p := &PaymentSetting{
		AmountOptions:  []int{100},
		AmountDiscount: map[int]float64{100: 0.9},
		AmountGift:     map[int]int64{100: 10},
		GroupAmountOverrides: map[string]map[int]GroupAmountOverride{
			"vip": {100: {Amount: int64Ptr(120), DiscountedPrice: &price, Gift: &gift}},
		},
	}
	if got := p.GetAmountForGroup(100, "vip"); got != 120 {
		t.Fatalf("expected group amount 120, got %d", got)
	}
	if got := p.GetDiscountForGroup(120, "vip"); got != 0.75 {
		t.Fatalf("expected group discount 0.75, got %v", got)
	}
	if got := p.GetGiftForGroup(120, "vip"); got != 20 {
		t.Fatalf("expected group gift 20, got %d", got)
	}
}

func TestResolveTopUpAmountUsesEffectiveGroupAmount(t *testing.T) {
	creditedAmount := int64(40)
	price := 20.0
	paymentSetting := &PaymentSetting{
		AmountDiscount: map[int]float64{400: 0.8},
		GroupAmountOverrides: map[string]map[int]GroupAmountOverride{
			"svip": {400: {Amount: &creditedAmount, DiscountedPrice: &price}},
		},
	}

	baseAmount, effectiveAmount, override, ok := paymentSetting.ResolveTopUpAmount(40, "svip")
	require.True(t, ok)
	assert.Equal(t, int64(400), baseAmount)
	assert.Equal(t, int64(40), effectiveAmount)
	require.NotNil(t, override.DiscountedPrice)
	assert.Equal(t, 20.0, *override.DiscountedPrice)
	assert.Equal(t, 0.8, paymentSetting.GetTopUpDiscount(40, "svip"))
}

func int64Ptr(value int64) *int64 { return &value }
