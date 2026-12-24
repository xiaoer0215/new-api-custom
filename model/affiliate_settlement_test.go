package model

import (
	"math"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func affiliateFixture(t *testing.T) (User, User) {
	t.Helper()
	truncateTables(t)
	require.NoError(t, DB.AutoMigrate(&AffiliateCommissionRecord{}, &AffiliateWithdrawal{}))
	require.NoError(t, DB.Exec("DELETE FROM affiliate_commission_records").Error)
	require.NoError(t, DB.Exec("DELETE FROM affiliate_withdrawals").Error)
	t.Cleanup(func() {
		DB.Exec("DELETE FROM affiliate_commission_records")
		DB.Exec("DELETE FROM affiliate_withdrawals")
	})
	enabled, visible, unit, price := common.AffiliateEnabled, common.AffiliateUserDefaultVisible, common.QuotaPerUnit, operation_setting.Price
	holdDays := common.AffiliateHoldDays
	common.AffiliateHoldDays = 0
	common.AffiliateEnabled, common.AffiliateUserDefaultVisible, common.QuotaPerUnit, operation_setting.Price = true, true, 1000, 1
	t.Cleanup(func() {
		common.AffiliateEnabled, common.AffiliateUserDefaultVisible, common.QuotaPerUnit, operation_setting.Price = enabled, visible, unit, price
		common.AffiliateHoldDays = holdDays
	})
	inviter := User{Username: "affiliate-owner", AffCode: "aff-owner", Role: common.RoleCommonUser, Status: common.UserStatusEnabled, Group: "default"}
	require.NoError(t, DB.Create(&inviter).Error)
	payer := User{Username: "affiliate-friend", AffCode: "aff-friend", InviterId: inviter.Id, Status: common.UserStatusEnabled, Group: "default"}
	require.NoError(t, DB.Create(&payer).Error)
	return inviter, payer
}

func TestAffiliateBackfillSkipsDeletedPayersAndContinuesValidOrders(t *testing.T) {
	inviter, deletedPayer := affiliateFixture(t)
	deletedOrder := TopUp{UserId: deletedPayer.Id, TradeNo: "backfill-deleted", Money: 10, Status: common.TopUpStatusSuccess, CompleteTime: 100, PaymentMethod: "alipay"}
	require.NoError(t, DB.Create(&deletedOrder).Error)
	require.NoError(t, DB.Delete(&deletedPayer).Error)
	activePayer := User{Username: "backfill-active", AffCode: "backfill-active", InviterId: inviter.Id, Status: common.UserStatusEnabled, Group: "default"}
	require.NoError(t, DB.Create(&activePayer).Error)
	activeOrder := TopUp{UserId: activePayer.Id, TradeNo: "backfill-active", Money: 10, Status: common.TopUpStatusSuccess, CompleteTime: 200, PaymentMethod: "alipay"}
	require.NoError(t, DB.Create(&activeOrder).Error)

	count, err := BackfillHistoricalAffiliateCommissions(1)
	require.NoError(t, err)
	assert.Equal(t, 1, count)
	require.NoError(t, DB.First(&inviter, inviter.Id).Error)
	assert.Equal(t, 1000, inviter.AffQuota)
	var invalidRecords int64
	require.NoError(t, DB.Model(&AffiliateCommissionRecord{}).Where("user_id = ?", deletedPayer.Id).Count(&invalidRecords).Error)
	assert.Zero(t, invalidRecords)
	count, err = BackfillHistoricalAffiliateCommissions(1)
	require.NoError(t, err)
	assert.Zero(t, count)

	// A payer can disappear between candidate selection and settlement.
	record, err := SettleAffiliateCommissionByTradeNo(deletedOrder.TradeNo)
	require.NoError(t, err)
	assert.Nil(t, record)
	require.NoError(t, DB.Unscoped().Delete(&deletedPayer).Error)
	record, err = SettleAffiliateCommissionByTradeNo(deletedOrder.TradeNo)
	require.NoError(t, err)
	assert.Nil(t, record)
}

func TestAffiliatePaidRechargeCommitsOnceAndKeepsFirstRepeatSnapshots(t *testing.T) {
	inviter, payer := affiliateFixture(t)
	first := TopUp{UserId: payer.Id, TradeNo: "aff-first", Money: 10, Amount: 100, CreditAmount: 100, PaymentProvider: PaymentProviderEpay, PaymentMethod: "alipay", GroupSnapshot: "default", Status: common.TopUpStatusPending}
	require.NoError(t, DB.Create(&first).Error)
	_, err := RechargeEpay(first.TradeNo, "alipay", "")
	require.NoError(t, err)
	_, err = RechargeEpay(first.TradeNo, "alipay", "")
	require.ErrorIs(t, err, ErrTopUpStatusInvalid)
	record, err := SettleAffiliateCommissionByTradeNo(first.TradeNo)
	require.NoError(t, err)
	require.NotNil(t, record)
	assert.Equal(t, "first", record.CommissionKind)
	assert.Equal(t, 1000, record.CommissionQuota, "10 percent of paid money, not multiplied credits")
	assert.Equal(t, 10.0, record.CommissionPercentageSnapshot)
	second := TopUp{UserId: payer.Id, TradeNo: "aff-repeat", Money: 20, Amount: 20, CreditAmount: 20, PaymentProvider: PaymentProviderEpay, PaymentMethod: "alipay", GroupSnapshot: "default", Status: common.TopUpStatusPending}
	require.NoError(t, DB.Create(&second).Error)
	_, err = RechargeEpay(second.TradeNo, "alipay", "")
	require.NoError(t, err)
	record, err = SettleAffiliateCommissionByTradeNo(second.TradeNo)
	require.NoError(t, err)
	assert.Equal(t, "repeat", record.CommissionKind)
	assert.Equal(t, 1000, record.CommissionQuota)
	require.NoError(t, DB.First(&inviter, inviter.Id).Error)
	assert.Equal(t, 2000, inviter.AffQuota)
	assert.Equal(t, 2000, inviter.AffHistoryQuota)
	var count int64
	require.NoError(t, DB.Model(&AffiliateCommissionRecord{}).Count(&count).Error)
	assert.EqualValues(t, 2, count)
}

func TestAffiliatePaidRechargeUsesInviterCommissionOverride(t *testing.T) {
	inviter, payer := affiliateFixture(t)
	inviter.AffiliateCommissionPercentage = 11
	require.NoError(t, DB.Transaction(func(tx *gorm.DB) error {
		return inviter.EditWithTx(tx, false)
	}))

	// Read the ledger immediately after the provider callback. Running a
	// separate settlement here would mask a broken payment integration.
	for _, tc := range []struct {
		kind       string
		percentage float64
		quota      int
	}{
		{"first", 10, 1000},
		{"repeat", 11, 1100},
	} {
		order := TopUp{UserId: payer.Id, TradeNo: "aff-custom-rate-" + tc.kind, Money: 10, Amount: 10, CreditAmount: 10,
			PaymentProvider: PaymentProviderEpay, PaymentMethod: "alipay", GroupSnapshot: "default", Status: common.TopUpStatusPending}
		require.NoError(t, DB.Create(&order).Error)
		_, err := RechargeEpay(order.TradeNo, "alipay", "")
		require.NoError(t, err)

		var record AffiliateCommissionRecord
		require.NoError(t, DB.Where("trade_no = ?", order.TradeNo).First(&record).Error)
		assert.Equal(t, inviter.Id, record.InviterId)
		assert.Equal(t, tc.kind, record.CommissionKind)
		assert.Equal(t, tc.percentage, record.CommissionPercentageSnapshot)
		assert.Equal(t, tc.quota, record.CommissionQuota)
		assert.Equal(t, AffiliateCommissionAvailable, record.State)
	}

	_, err := RechargeEpay("aff-custom-rate-repeat", "alipay", "")
	require.ErrorIs(t, err, ErrTopUpStatusInvalid)
	summary, err := GetAffiliateSummary(inviter.Id)
	require.NoError(t, err)
	require.NotNil(t, summary)
	assert.Equal(t, 2100, summary.AffQuota)
	assert.Equal(t, 2100, summary.AffHistoryQuota)
	assert.Equal(t, 10.0, summary.FirstTopupPercentage)
	assert.Equal(t, 11.0, summary.RepeatTopupPercentage)
}

func TestAffiliateHistoricalPaymentsDoNotBecomeFirstAgain(t *testing.T) {
	_, payer := affiliateFixture(t)
	old := TopUp{UserId: payer.Id, TradeNo: "historical-paid", Money: 10, Status: common.TopUpStatusSuccess, CompleteTime: 100, PaymentMethod: "alipay", PaymentProvider: PaymentProviderEpay}
	require.NoError(t, DB.Create(&old).Error)
	current := TopUp{UserId: payer.Id, TradeNo: "current-paid", Money: 10, Status: common.TopUpStatusSuccess, CompleteTime: 200, PaymentMethod: "alipay", PaymentProvider: PaymentProviderEpay}
	require.NoError(t, DB.Create(&current).Error)
	row, err := SettleAffiliateCommissionByTradeNo(current.TradeNo)
	require.NoError(t, err)
	assert.Equal(t, "repeat", row.CommissionKind)
	assert.Equal(t, 500, row.CommissionQuota)
	// Backfill preserves the original first payment and never rewrites a prior snapshot.
	oldRow, err := SettleAffiliateCommissionByTradeNo(old.TradeNo)
	require.NoError(t, err)
	assert.Equal(t, "first", oldRow.CommissionKind)
	repeated, err := SettleAffiliateCommissionByTradeNo(current.TradeNo)
	require.NoError(t, err)
	assert.Equal(t, row.Id, repeated.Id)
	assert.Equal(t, 5.0, repeated.CommissionPercentageSnapshot)
}

func TestAffiliateTransferPreservesBalancesAtWalletLimit(t *testing.T) {
	inviter, _ := affiliateFixture(t)
	for _, tc := range []struct {
		name    string
		amount  int
		wantErr bool
	}{
		{"negative", -1000, true},
		{"zero", 0, true},
		{"oversized", common.MaxWalletQuota + 1, true},
		{"insufficient affiliate balance", 4000, true},
		{"wallet overflow", 2000, true},
		{"exact wallet limit", 1000, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			require.NoError(t, DB.Model(&User{}).Where("id = ?", inviter.Id).Updates(map[string]interface{}{
				"quota": common.MaxWalletQuota - 1000, "aff_quota": 3000,
			}).Error)
			user := User{Id: inviter.Id}
			err := user.TransferAffQuotaToQuota(tc.amount)
			if tc.wantErr {
				require.Error(t, err)
			} else {
				require.NoError(t, err)
			}
			require.NoError(t, DB.First(&user, inviter.Id).Error)
			if tc.wantErr {
				assert.Equal(t, common.MaxWalletQuota-1000, user.Quota)
				assert.Equal(t, 3000, user.AffQuota)
			} else {
				assert.Equal(t, common.MaxWalletQuota, user.Quota)
				assert.Equal(t, 2000, user.AffQuota)
			}
		})
	}
}

func TestAffiliateSettlementRollsBackWalletOnOverflow(t *testing.T) {
	inviter, payer := affiliateFixture(t)
	require.NoError(t, DB.Model(&inviter).Update("aff_quota", common.MaxWalletQuota).Error)
	order := TopUp{UserId: payer.Id, TradeNo: "aff-overflow", Money: 10, Status: common.TopUpStatusPending, PaymentMethod: "alipay", PaymentProvider: PaymentProviderEpay}
	require.NoError(t, DB.Create(&order).Error)
	err := DB.Transaction(func(tx *gorm.DB) error {
		order.Status = common.TopUpStatusSuccess
		if err := tx.Save(&order).Error; err != nil {
			return err
		}
		return creditTopUpWithAffiliate(tx, &order, 10000, nil)
	})
	require.EqualError(t, err, "affiliate balance limit exceeded")
	require.NoError(t, DB.First(&payer, payer.Id).Error)
	assert.Zero(t, payer.Quota)
	require.NoError(t, DB.First(&order, order.Id).Error)
	assert.Equal(t, common.TopUpStatusPending, order.Status)
	var count int64
	require.NoError(t, DB.Model(&AffiliateCommissionRecord{}).Count(&count).Error)
	assert.Zero(t, count)
}

func TestAffiliateRejectsInvalidBasesAndSkipsIneligibleRecharges(t *testing.T) {
	_, payer := affiliateFixture(t)
	for _, tc := range []struct {
		name     string
		money    float64
		method   string
		disabled bool
		wantErr  bool
	}{
		{"zero", 0, "alipay", false, false},
		{"internal", 10, PaymentMethodBalance, false, false},
		{"disabled", 10, "alipay", true, false},
		{"infinite", math.Inf(1), "alipay", false, true},
		{"nan", math.NaN(), "alipay", false, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			common.AffiliateEnabled = !tc.disabled
			order := TopUp{UserId: payer.Id, TradeNo: tc.name, Money: tc.money, PaymentMethod: tc.method, Status: common.TopUpStatusSuccess}
			var record *AffiliateCommissionRecord
			err := DB.Transaction(func(tx *gorm.DB) error {
				var err error
				record, err = settlePaidAffiliateCommission(tx, &order)
				return err
			})
			if tc.wantErr {
				require.Error(t, err)
			} else {
				require.NoError(t, err)
			}
			assert.Nil(t, record)
		})
	}
}

func TestAffiliateActivityAndSearchIncludeRecordsBeyondFirstPage(t *testing.T) {
	inviter, payer := affiliateFixture(t)
	now := time.Now().UTC()
	records := []AffiliateCommissionRecord{
		{InviterId: inviter.Id, UserId: payer.Id, TradeNo: "stats-a", CommissionQuota: 100, CommissionKind: "first", CreatedAt: now.Unix()},
		{InviterId: inviter.Id, UserId: payer.Id, TradeNo: "stats-b", CommissionQuota: 50, CommissionKind: "repeat", CreatedAt: now.Unix()},
		{InviterId: inviter.Id, UserId: payer.Id, TradeNo: "stats-old", CommissionQuota: 900, CreatedAt: time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC).Add(-time.Second).Unix()},
	}
	require.NoError(t, DB.Create(&records).Error)
	summary := AffiliateSummary{}
	require.NoError(t, fillAffiliateActivity(&summary, inviter.Id))
	assert.EqualValues(t, 150, summary.MonthCommissionQuota)
	assert.EqualValues(t, 150, summary.DailyCommissions[29].Quota)
	rows, total, err := GetAffiliateInvitees(inviter.Id, &common.PageInfo{Page: 1, PageSize: 1}, payer.Username)
	require.NoError(t, err)
	require.Len(t, rows, 1)
	assert.EqualValues(t, 1, total)
	assert.Equal(t, 1050, rows[0].CommissionQuota)
	query, err := (AffiliateRecordFilter{Month: now.Format("2006-01"), Kind: "repeat"}).Apply(DB.Model(&AffiliateCommissionRecord{}).Where("inviter_id = ?", inviter.Id))
	require.NoError(t, err)
	var filtered []AffiliateCommissionRecord
	require.NoError(t, query.Find(&filtered).Error)
	require.Len(t, filtered, 1)
	assert.Equal(t, "stats-b", filtered[0].TradeNo)
	_, err = (AffiliateRecordFilter{Month: "invalid"}).Apply(DB)
	require.Error(t, err)
}
