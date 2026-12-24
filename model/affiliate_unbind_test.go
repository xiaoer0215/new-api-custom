package model

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestAffiliateUnbindKeepsEarnedCommissionAndStopsFuturePayments(t *testing.T) {
	inviter, payer := affiliateFixture(t)
	common.AffiliateHoldDays = 7
	require.NoError(t, DB.Model(&inviter).Update("affiliate_commission_percentage", 11).Error)
	order, frozen := heldAffiliateOrder(t, payer, "unbind-existing", 10)
	pending := TopUp{UserId: payer.Id, TradeNo: "unbind-pending", Money: 10, Amount: 10, CreditAmount: 10,
		PaymentProvider: PaymentProviderEpay, PaymentMethod: "alipay", GroupSnapshot: "default", Status: common.TopUpStatusPending}
	require.NoError(t, DB.Create(&pending).Error)
	at, changed, err := UnbindAffiliateInvite(inviter.Id, payer.Id)
	require.NoError(t, err)
	require.True(t, changed)
	require.Positive(t, at)
	credit, err := RechargeEpay(pending.TradeNo, "alipay", "")
	require.NoError(t, err)
	assert.Positive(t, credit)
	require.NoError(t, DB.First(&payer, payer.Id).Error)
	assert.Equal(t, order.CreditedQuota+credit, payer.Quota)
	assert.Equal(t, inviter.Id, payer.InviterId)
	replayed, changed, err := UnbindAffiliateInvite(inviter.Id, payer.Id)
	require.NoError(t, err)
	assert.False(t, changed)
	assert.Equal(t, at, replayed)
	count, err := BackfillHistoricalAffiliateCommissions(1)
	require.NoError(t, err)
	assert.Zero(t, count)
	skipped, err := SettleAffiliateCommissionByTradeNo(pending.TradeNo)
	require.NoError(t, err)
	assert.Nil(t, skipped)
	existing, err := SettleAffiliateCommissionByTradeNo(order.TradeNo)
	require.NoError(t, err)
	require.NotNil(t, existing)
	assert.Equal(t, frozen.Id, existing.Id)
	assert.Equal(t, frozen.CommissionPercentageSnapshot, existing.CommissionPercentageSnapshot)

	page := &common.PageInfo{Page: 1, PageSize: 10}
	rows, total, err := GetAffiliateInvitees(inviter.Id, page)
	require.NoError(t, err)
	require.EqualValues(t, 1, total)
	require.Len(t, rows, 1)
	assert.Equal(t, at, rows[0].UnboundAt)
	assert.Equal(t, 1, rows[0].CommissionCount)
	assert.Equal(t, 1000, rows[0].CommissionQuota)
	summary, err := GetAffiliateSummary(inviter.Id)
	require.NoError(t, err)
	assert.Equal(t, 1, summary.AffCount)
	assert.EqualValues(t, 1, summary.PaidInvitees)
	assert.Equal(t, 1000, summary.AffFrozenQuota)
	assert.Equal(t, 1000, summary.AffHistoryQuota)
	assert.Zero(t, summary.AffQuota)
	ranking, _, err := GetAdminAffiliateTotalRanking(page, inviter.Username)
	require.NoError(t, err)
	require.Len(t, ranking, 1)
	assert.EqualValues(t, 1, ranking[0].InviteCount)
	assert.EqualValues(t, 1, ranking[0].CommissionCount)
	assert.EqualValues(t, 1000, ranking[0].CommissionQuota)

	require.NoError(t, DB.Model(frozen).Update("available_at", common.GetTimestamp()-1).Error)
	require.NoError(t, ReleaseAffiliateCommissions(inviter.Id))
	require.NoError(t, DB.First(&inviter, inviter.Id).Error)
	assert.Equal(t, 1000, inviter.AffQuota)
	assert.Zero(t, inviter.AffFrozenQuota)
	_, _, err = RecordTopUpRefund(order.TradeNo, 99, common.RoleRootUser, "refund-after-unbind-01", "2.00", "partial")
	require.NoError(t, err)
	require.NoError(t, DB.First(&inviter, inviter.Id).Error)
	assert.Equal(t, 800, inviter.AffQuota)
}

func TestAffiliateUnbindBeforeFirstPaymentIsLimitedToOneInvitee(t *testing.T) {
	inviter, payer := affiliateFixture(t)
	require.NoError(t, DB.AutoMigrate(&InvitationReward{}))
	legacy := InvitationReward{InviteeId: payer.Id, InviterId: inviter.Id, RegisterRewardStatus: InvitationRewardStatusApproved}
	require.NoError(t, DB.Create(&legacy).Error)
	t.Cleanup(func() { require.NoError(t, DB.Delete(&legacy).Error) })
	other := User{Username: "still-bound", AffCode: "still-bound", InviterId: inviter.Id, Status: common.UserStatusEnabled, Group: "default"}
	require.NoError(t, DB.Create(&other).Error)
	_, _, err := UnbindAffiliateInvite(other.Id, payer.Id)
	require.ErrorIs(t, err, ErrAffiliateRelationMismatch)
	_, changed, err := UnbindAffiliateInvite(inviter.Id, payer.Id)
	require.NoError(t, err)
	require.True(t, changed)
	for _, friend := range []User{payer, other} {
		order := TopUp{UserId: friend.Id, TradeNo: "unbind-" + friend.Username, Money: 10, Amount: 10, CreditAmount: 10,
			PaymentProvider: PaymentProviderEpay, PaymentMethod: "alipay", GroupSnapshot: "default", Status: common.TopUpStatusPending}
		require.NoError(t, DB.Create(&order).Error)
		_, err = RechargeEpay(order.TradeNo, "alipay", "")
		require.NoError(t, err)
	}
	require.NoError(t, SyncInvitationFirstTopupRewards())
	require.NoError(t, DB.First(&legacy, legacy.Id).Error)
	assert.Equal(t, InvitationRewardStatusApproved, legacy.RegisterRewardStatus)
	assert.Empty(t, legacy.FirstTopupTradeNo)
	assert.Zero(t, legacy.FirstTopupRewardQuota)
	summary, err := GetAffiliateSummary(inviter.Id)
	require.NoError(t, err)
	assert.Equal(t, 2, summary.AffCount)
	assert.EqualValues(t, 1, summary.PaidInvitees)
	assert.Equal(t, 1000, summary.AffQuota)
	page := &common.PageInfo{Page: 1, PageSize: 10}
	rows, _, err := GetAffiliateInvitees(inviter.Id, page, payer.Username)
	require.NoError(t, err)
	require.Len(t, rows, 1)
	assert.Zero(t, rows[0].CommissionCount)
	assert.Zero(t, rows[0].CommissionQuota)
	records, _, err := GetUserAffiliateCommissionRecords(inviter.Id, page)
	require.NoError(t, err)
	require.Len(t, records, 1)
	assert.Equal(t, other.Id, records[0].UserId)
}
