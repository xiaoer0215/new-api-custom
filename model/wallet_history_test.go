package model

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestWalletHistoryIncludesUsedCodesWithStablePaginationAndOwnerScope(t *testing.T) {
	truncateTables(t)
	require.NoError(t, DB.AutoMigrate(&Redemption{}))
	require.NoError(t, DB.Session(&gorm.Session{AllowGlobalUpdate: true}).Unscoped().Delete(&Redemption{}).Error)
	t.Cleanup(func() {
		require.NoError(t, DB.Session(&gorm.Session{AllowGlobalUpdate: true}).Unscoped().Delete(&Redemption{}).Error)
	})
	users := []User{
		{Username: "history-alice", Password: "unused", AffCode: "history-a"},
		{Username: "history-bob", Password: "unused", AffCode: "history-b"},
	}
	require.NoError(t, DB.Create(&users).Error)
	order := TopUp{UserId: users[0].Id, TradeNo: "ORDER-history", CreateTime: 200, Status: common.TopUpStatusSuccess, Money: 10}
	require.NoError(t, DB.Create(&order).Error)
	codes := []Redemption{
		{Key: "secret-old", Name: "old-code", UsedUserId: users[0].Id, RedeemedTime: 100, Status: common.RedemptionCodeStatusUsed, Quota: 500000},
		{Key: "secret-new", Name: "new-code", UsedUserId: users[0].Id, RedeemedTime: 300, Status: common.RedemptionCodeStatusUsed, Quota: 500000, CreditedQuota: 1000000},
		{Key: "secret-other", Name: "other-code", UsedUserId: users[1].Id, RedeemedTime: 400, Status: common.RedemptionCodeStatusUsed, Quota: 500000},
		{Key: "secret-unused", Name: "unused-code", Status: common.RedemptionCodeStatusEnabled},
	}
	require.NoError(t, DB.Create(&codes).Error)
	require.NoError(t, DB.Delete(&codes[0]).Error)
	rows, total, err := GetWalletHistory(users[0].Id, "", &common.PageInfo{Page: 1, PageSize: 2})
	require.NoError(t, err)
	assert.EqualValues(t, 3, total)
	require.Len(t, rows, 2)
	assert.Equal(t, "redemption", rows[0].RecordType)
	assert.Equal(t, 1000000, rows[0].CreditedQuota)
	assert.Equal(t, order.TradeNo, rows[1].TradeNo)
	encoded, err := common.Marshal(rows)
	require.NoError(t, err)
	assert.NotContains(t, string(encoded), "secret-")
	rows, _, err = GetWalletHistory(users[0].Id, "", &common.PageInfo{Page: 2, PageSize: 2})
	require.NoError(t, err)
	require.Len(t, rows, 1)
	assert.Equal(t, "old-code", rows[0].RedemptionName)
	assert.Zero(t, rows[0].CreditedQuota, "Historical face value must not be passed off as an exact credit snapshot")
	assert.Equal(t, 500000, rows[0].RedemptionQuota)
	rows, total, err = GetWalletHistory(0, "history-alice", &common.PageInfo{Page: 1, PageSize: 10})
	require.NoError(t, err)
	assert.EqualValues(t, 3, total)
	assert.Len(t, rows, 3)
	rows, total, err = GetWalletHistory(users[0].Id, "other-code", &common.PageInfo{Page: 1, PageSize: 10})
	require.NoError(t, err)
	assert.Zero(t, total)
	assert.Empty(t, rows)
}

func TestWalletHistoryIncludesSubscriptionOrdersOnceWithoutCreditingWallet(t *testing.T) {
	truncateTables(t)
	require.NoError(t, DB.AutoMigrate(&Redemption{}))
	users := []User{
		{Username: "subscription-history-alice", Password: "unused", AffCode: "sub-history-a", Quota: 123456},
		{Username: "subscription-history-bob", Password: "unused", AffCode: "sub-history-b"},
	}
	require.NoError(t, DB.Create(&users).Error)
	plan := SubscriptionPlan{Title: "Studio"}
	require.NoError(t, DB.Create(&plan).Error)
	orders := []SubscriptionOrder{
		{UserId: users[0].Id, PlanId: plan.Id, Money: 49, TradeNo: "SUB-BALANCE", PaymentMethod: "balance", Status: "success", CreateTime: 300, CompleteTime: 301},
		{UserId: users[0].Id, PlanId: plan.Id, Money: 49, TradeNo: "SUB-ALIPAY", PaymentMethod: "alipay", Status: "success", CreateTime: 200, CompleteTime: 201},
		{UserId: users[1].Id, PlanId: plan.Id, Money: 49, TradeNo: "SUB-OTHER", PaymentMethod: "alipay", Status: "pending", CreateTime: 400},
	}
	require.NoError(t, DB.Create(&orders).Error)
	require.NoError(t, DB.Create(&TopUp{UserId: users[0].Id, TradeNo: "SUB-ALIPAY", Money: 49, PaymentMethod: "alipay", Status: "success", CreateTime: 200}).Error)
	require.NoError(t, DB.Create(&TopUp{UserId: users[0].Id, TradeNo: "NORMAL-TOPUP", Money: 10, Status: "success", CreateTime: 100}).Error)

	rows, total, err := GetWalletHistory(users[0].Id, "", &common.PageInfo{Page: 1, PageSize: 2})
	require.NoError(t, err)
	assert.EqualValues(t, 3, total)
	require.Len(t, rows, 2)
	assert.Equal(t, "SUB-BALANCE", rows[0].TradeNo)
	assert.Equal(t, "SUB-ALIPAY", rows[1].TradeNo)
	for _, row := range rows {
		assert.Equal(t, "subscription", row.RecordType)
		assert.Equal(t, "Studio", row.SubscriptionPlanTitle)
		assert.Equal(t, float64(49), row.Money)
		assert.Zero(t, row.CreditedQuota)
	}
	rows, _, err = GetWalletHistory(users[0].Id, "", &common.PageInfo{Page: 2, PageSize: 2})
	require.NoError(t, err)
	require.Len(t, rows, 1)
	assert.Equal(t, "NORMAL-TOPUP", rows[0].TradeNo)
	rows, total, err = GetWalletHistory(0, "subscription-history-alice", &common.PageInfo{Page: 1, PageSize: 10})
	require.NoError(t, err)
	assert.EqualValues(t, 3, total)
	assert.Len(t, rows, 3)
	rows, total, err = GetWalletHistory(users[0].Id, "Studio", &common.PageInfo{Page: 1, PageSize: 10})
	require.NoError(t, err)
	assert.EqualValues(t, 2, total)
	assert.Len(t, rows, 2)
	rows, total, err = GetWalletHistory(users[0].Id, "SUB-OTHER", &common.PageInfo{Page: 1, PageSize: 10})
	require.NoError(t, err)
	assert.Zero(t, total)
	assert.Empty(t, rows)
	var user User
	require.NoError(t, DB.First(&user, users[0].Id).Error)
	assert.Equal(t, 123456, user.Quota)
	var topupCount int64
	require.NoError(t, DB.Model(&TopUp{}).Count(&topupCount).Error)
	assert.EqualValues(t, 2, topupCount)
}
