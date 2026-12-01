package model

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestPendingDefaultTopUpCreditsCurrentSvipEquivalentAfterUpgrade(t *testing.T) {
	truncateTables(t)

	originalPayRatios := common.TopupGroupRatio2JSONString()
	originalPrice := operation_setting.Price
	originalPaymentSetting := *operation_setting.GetPaymentSetting()
	t.Cleanup(func() {
		require.NoError(t, common.UpdateTopupGroupRatioByJSONString(originalPayRatios))
		operation_setting.Price = originalPrice
		*operation_setting.GetPaymentSetting() = originalPaymentSetting
	})

	require.NoError(t, common.UpdateTopupGroupRatioByJSONString(`{"default":0.05,"svip":0.5}`))
	operation_setting.Price = 1
	paymentSetting := operation_setting.GetPaymentSetting()
	paymentSetting.AmountOptions = []int{20, 200}
	paymentSetting.AmountDiscount = map[int]float64{}
	paymentSetting.AmountGift = map[int]int64{}
	paymentSetting.GroupAmountOverrides = map[string]map[int]operation_setting.GroupAmountOverride{}

	quotaPerUnit := int(common.QuotaPerUnit)
	user := User{
		Username: "pending-topup-group-transition",
		Password: "unused-password-hash",
		Role:     common.RoleCommonUser,
		Status:   common.UserStatusEnabled,
		Group:    "default",
		Quota:    200 * quotaPerUnit,
	}
	require.NoError(t, DB.Create(&user).Error)

	upgradedQuota, err := updateUserGroupWithScaledQuotaTx(
		DB, user.Id, "default", user.Quota, "svip",
	)
	require.NoError(t, err)
	assert.Equal(t, 20*quotaPerUnit, upgradedQuota)

	pendingOrder := &TopUp{
		UserId:          user.Id,
		Amount:          200,
		CreditAmount:    200,
		Money:           10,
		PaymentMethod:   "alipay",
		PaymentProvider: PaymentProviderEpay,
		GroupSnapshot:   "default",
		Status:          common.TopUpStatusPending,
	}
	quotaToAdd, err := applyCurrentGroupTopUpCredit(DB, pendingOrder, "")
	require.NoError(t, err)
	assert.EqualValues(t, 20, pendingOrder.CreditAmount)
	assert.Equal(t, 20*quotaPerUnit, quotaToAdd)
	require.NoError(t, creditTopUpQuota(DB, user.Id, quotaToAdd, nil))

	var updated User
	require.NoError(t, DB.First(&updated, user.Id).Error)
	assert.Equal(t, "svip", updated.Group)
	assert.Equal(t, 40*quotaPerUnit, updated.Quota)
}

func TestPendingTopUpInSameGroupKeepsOriginalCredit(t *testing.T) {
	truncateTables(t)

	originalPayRatios := common.TopupGroupRatio2JSONString()
	originalPrice := operation_setting.Price
	t.Cleanup(func() {
		require.NoError(t, common.UpdateTopupGroupRatioByJSONString(originalPayRatios))
		operation_setting.Price = originalPrice
	})
	require.NoError(t, common.UpdateTopupGroupRatioByJSONString(`{"default":0.05}`))
	operation_setting.Price = 1

	user := User{
		Username: "pending-topup-same-group",
		Password: "unused-password-hash",
		Role:     common.RoleCommonUser,
		Status:   common.UserStatusEnabled,
		Group:    "default",
	}
	require.NoError(t, DB.Create(&user).Error)
	pendingOrder := &TopUp{
		UserId:          user.Id,
		Amount:          200,
		CreditAmount:    200,
		Money:           10,
		PaymentMethod:   "alipay",
		PaymentProvider: PaymentProviderEpay,
		GroupSnapshot:   "default",
		Status:          common.TopUpStatusPending,
	}

	_, err := applyCurrentGroupTopUpCredit(DB, pendingOrder, "")
	require.NoError(t, err)
	assert.EqualValues(t, 200, pendingOrder.CreditAmount)
}

func TestPendingFeeDeductTopUpUsesCurrentGroupRatioAfterUpgrade(t *testing.T) {
	truncateTables(t)

	originalPayRatios := common.TopupGroupRatio2JSONString()
	t.Cleanup(func() {
		require.NoError(t, common.UpdateTopupGroupRatioByJSONString(originalPayRatios))
	})
	require.NoError(t, common.UpdateTopupGroupRatioByJSONString(`{"default":0.05,"svip":0.5}`))

	user := User{
		Username: "pending-fixed-topup-group-transition",
		Password: "unused-password-hash",
		Role:     common.RoleCommonUser,
		Status:   common.UserStatusEnabled,
		Group:    "svip",
	}
	require.NoError(t, DB.Create(&user).Error)
	pendingOrder := &TopUp{
		UserId:          user.Id,
		Amount:          200,
		CreditAmount:    200,
		Money:           10,
		PaymentMethod:   "alipay",
		PaymentProvider: PaymentProviderEpay,
		GroupSnapshot:   "default",
		FeeDeductMode:   true,
		Status:          common.TopUpStatusPending,
	}

	quotaToAdd, err := applyCurrentGroupTopUpCredit(DB, pendingOrder, "")
	require.NoError(t, err)
	assert.EqualValues(t, 20, pendingOrder.CreditAmount)
	assert.Equal(t, 20*int(common.QuotaPerUnit), quotaToAdd)
}
