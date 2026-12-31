package model

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestAffiliateCampaignAttributionAndSettlement(t *testing.T) {
	owner, legacy := affiliateFixture(t)
	require.NoError(t, DB.AutoMigrate(&AffiliateCampaign{}, &AffiliateAttribution{}))
	t.Cleanup(func() {
		require.NoError(t, DB.Exec("DELETE FROM affiliate_attributions").Error)
		require.NoError(t, DB.Exec("DELETE FROM affiliate_campaigns").Error)
	})
	require.NoError(t, DB.Model(&owner).Update("affiliate_commission_percentage", 1).Error)
	first, err := SaveAffiliateCampaign(owner.Id, 0, "首页", "网站", true)
	require.NoError(t, err)
	second, err := SaveAffiliateCampaign(owner.Id, 0, "海报", "门店", true)
	require.NoError(t, err)
	assert.NotEqual(t, first.Code, second.Code)
	_, err = SaveAffiliateCampaign(legacy.Id, first.ID, "foreign", "", false)
	require.ErrorIs(t, err, gorm.ErrRecordNotFound)
	inviter, campaignID, err := ResolveAffiliateCode(first.Code)
	require.NoError(t, err)
	require.Equal(t, owner.Id, inviter)
	require.Equal(t, first.ID, campaignID)
	friend := User{Username: "registered", Role: common.RoleCommonUser, Status: common.UserStatusEnabled, InviterId: inviter, SignupCampaignID: campaignID}
	require.NoError(t, friend.Insert(inviter))
	ownerID, otherID, err := ResolveAffiliateCode(second.Code)
	require.NoError(t, err)
	oauth := User{Username: "oauth-friend", Role: common.RoleCommonUser, Status: common.UserStatusEnabled, InviterId: ownerID, SignupCampaignID: otherID}
	require.NoError(t, DB.Transaction(func(tx *gorm.DB) error {
		return oauth.InsertWithTx(tx, ownerID)
	}))
	edited, err := SaveAffiliateCampaign(owner.Id, first.ID, "旧首页", "网站", false)
	require.NoError(t, err)
	assert.Equal(t, first.Code, edited.Code)
	_, err = GetUserIdByAffCode(first.Code)
	require.ErrorIs(t, err, gorm.ErrRecordNotFound)
	oldID, err := GetUserIdByAffCode(owner.AffCode)
	require.NoError(t, err)
	assert.Equal(t, owner.Id, oldID)
	stale := User{Username: "stale", InviterId: inviter, SignupCampaignID: campaignID}
	require.Error(t, stale.Insert(inviter))
	var staleCount int64
	require.NoError(t, DB.Model(&User{}).Where("username = ?", "stale").Count(&staleCount).Error)
	assert.Zero(t, staleCount)
	for _, order := range []struct {
		id      int
		tradeNo string
		paidAt  int64
		want    int
	}{
		{friend.Id, "first", 100, 1000},
		{friend.Id, "repeat", 200, 100},
		{legacy.Id, "legacy", 300, 1000},
	} {
		topUp := TopUp{UserId: order.id, TradeNo: order.tradeNo, Money: 10, CompleteTime: order.paidAt,
			PaymentProvider: PaymentProviderEpay, PaymentMethod: "alipay", Status: common.TopUpStatusSuccess}
		require.NoError(t, DB.Create(&topUp).Error)
		entry, err := SettleAffiliateCommissionByTradeNo(order.tradeNo)
		require.NoError(t, err)
		require.NotNil(t, entry)
		assert.Equal(t, order.want, entry.CommissionQuota)
	}
	report, err := GetAffiliateCampaignReport(owner.Id)
	require.NoError(t, err)
	require.Len(t, report.Items, 3)
	assert.Equal(t, owner.AffCode, report.Items[0].Code)
	assert.EqualValues(t, 1000, report.Items[0].CommissionQuota)
	assert.Equal(t, second.ID, report.Items[1].ID)
	assert.Zero(t, report.Items[1].CommissionQuota)
	assert.Equal(t, "旧首页", report.Items[2].Name)
	assert.False(t, report.Items[2].Enabled)
	assert.EqualValues(t, 20000, report.Items[2].TopUpQuota)
	assert.EqualValues(t, 1100, report.Items[2].CommissionQuota)
	for _, row := range report.Items {
		assert.EqualValues(t, 1, row.InviteCount)
	}
	assert.EqualValues(t, 2100, report.HistoryQuota)
	assert.Zero(t, report.AdjustmentQuota)
}
