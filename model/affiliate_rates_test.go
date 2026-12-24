package model

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestAffiliateSummaryReflectsCurrentInviterRates(t *testing.T) {
	inviter, other := affiliateFixture(t)
	for _, tc := range []struct {
		name             string
		override, repeat float64
	}{
		{"default", 0, 5},
		{"custom", 1, 1},
		{"fractional", 12.5, 12.5},
		{"reset", 0, 5},
	} {
		t.Run(tc.name, func(t *testing.T) {
			require.NoError(t, DB.Model(&inviter).Update("affiliate_commission_percentage", tc.override).Error)
			summary, err := GetAffiliateSummary(inviter.Id)
			require.NoError(t, err)
			require.NotNil(t, summary)
			assert.Equal(t, 10.0, summary.FirstTopupPercentage)
			assert.Equal(t, tc.repeat, summary.RepeatTopupPercentage)
			assert.Equal(t, tc.repeat, summary.AffiliateCommissionPercentage)

			unchanged, err := GetAffiliateSummary(other.Id)
			require.NoError(t, err)
			require.NotNil(t, unchanged)
			assert.Equal(t, 10.0, unchanged.FirstTopupPercentage)
			assert.Equal(t, 5.0, unchanged.RepeatTopupPercentage)
			assert.Equal(t, 5.0, unchanged.AffiliateCommissionPercentage)
		})
	}
}

func TestAffiliateRankingUsesEachInvitersEffectiveRates(t *testing.T) {
	inviter, other := affiliateFixture(t)
	require.NoError(t, DB.Model(&inviter).Update("affiliate_commission_percentage", 11).Error)
	otherID, err := GetUserIdByAffCode(other.AffCode)
	require.NoError(t, err)
	friend := User{Username: "another-friend", Role: common.RoleCommonUser, Group: "default", Status: common.UserStatusEnabled, InviterId: otherID}
	require.NoError(t, friend.InsertWithTx(DB, otherID))
	page := &common.PageInfo{Page: 1, PageSize: 10}
	rows, total, err := GetAdminAffiliateTotalRanking(page, "")
	require.NoError(t, err)
	require.EqualValues(t, 2, total)
	require.Len(t, rows, 2)
	for _, row := range rows {
		summary, err := GetAffiliateSummary(row.UserId)
		require.NoError(t, err)
		require.NotNil(t, summary)
		assert.EqualValues(t, 1, row.InviteCount)
		assert.Equal(t, 10.0, row.FirstTopupPercentage)
		assert.Equal(t, summary.RepeatTopupPercentage, row.RepeatTopupPercentage)
	}
	require.NoError(t, DB.Model(&inviter).Update("affiliate_commission_percentage", 0).Error)
	rows, _, err = GetAdminAffiliateTotalRanking(page, inviter.Username)
	require.NoError(t, err)
	require.Len(t, rows, 1)
	assert.Equal(t, inviter.Id, rows[0].UserId)
	assert.Equal(t, 5.0, rows[0].RepeatTopupPercentage)
}

func TestAffiliateRateChangePreservesSettledOrders(t *testing.T) {
	inviter, payer := affiliateFixture(t)
	require.NoError(t, DB.Model(&inviter).Update("affiliate_commission_percentage", 1).Error)
	originalOrders := []struct {
		tradeNo, kind string
		paidAt        int64
		percentage    float64
		quota         int
	}{
		{"rate-first", "first", 100, 10, 1000},
		{"rate-repeat", "repeat", 200, 1, 100},
	}
	for _, tc := range originalOrders {
		order := TopUp{UserId: payer.Id, TradeNo: tc.tradeNo, Money: 10, CompleteTime: tc.paidAt,
			PaymentProvider: PaymentProviderEpay, PaymentMethod: "alipay", Status: common.TopUpStatusSuccess}
		require.NoError(t, DB.Create(&order).Error)
		record, err := SettleAffiliateCommissionByTradeNo(order.TradeNo)
		require.NoError(t, err)
		require.NotNil(t, record)
		assert.Equal(t, tc.kind, record.CommissionKind)
		assert.Equal(t, tc.percentage, record.CommissionPercentageSnapshot)
		assert.Equal(t, tc.quota, record.CommissionQuota)
	}

	require.NoError(t, DB.Model(&inviter).Update("affiliate_commission_percentage", 12.5).Error)
	newOrder := TopUp{UserId: payer.Id, TradeNo: "rate-updated", Money: 10, CompleteTime: 300,
		PaymentProvider: PaymentProviderEpay, PaymentMethod: "alipay", Status: common.TopUpStatusSuccess}
	require.NoError(t, DB.Create(&newOrder).Error)
	record, err := SettleAffiliateCommissionByTradeNo(newOrder.TradeNo)
	require.NoError(t, err)
	require.NotNil(t, record)
	assert.Equal(t, "repeat", record.CommissionKind)
	assert.Equal(t, 12.5, record.CommissionPercentageSnapshot)
	assert.Equal(t, 1250, record.CommissionQuota)

	for _, tc := range originalOrders {
		original, err := SettleAffiliateCommissionByTradeNo(tc.tradeNo)
		require.NoError(t, err)
		require.NotNil(t, original)
		assert.Equal(t, tc.kind, original.CommissionKind)
		assert.Equal(t, tc.percentage, original.CommissionPercentageSnapshot)
		assert.Equal(t, tc.quota, original.CommissionQuota)
	}
	require.NoError(t, DB.First(&inviter, inviter.Id).Error)
	assert.Equal(t, 2350, inviter.AffHistoryQuota)
}
