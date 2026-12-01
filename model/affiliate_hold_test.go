package model

import (
	"fmt"
	"sync"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func heldAffiliateOrder(t *testing.T, payer User, name string, money float64) (TopUp, *AffiliateCommissionRecord) {
	t.Helper()
	order := TopUp{UserId: payer.Id, TradeNo: name, Money: money, CreditedQuota: int(money * 1000), Status: common.TopUpStatusSuccess,
		CompleteTime: common.GetTimestamp(), PaymentProvider: PaymentProviderEpay, PaymentMethod: "alipay"}
	require.NoError(t, DB.Create(&order).Error)
	require.NoError(t, DB.Model(&User{}).Where("id = ?", payer.Id).Update("quota", gorm.Expr("quota + ?", order.CreditedQuota)).Error)
	record, err := SettleAffiliateCommissionByTradeNo(order.TradeNo)
	require.NoError(t, err)
	require.NotNil(t, record)
	require.NoError(t, DB.AutoMigrate(&TopUpRefund{}))
	t.Cleanup(func() { DB.Exec("DELETE FROM top_up_refunds") })
	return order, record
}

func TestAffiliateHoldReleaseOnceAndProtectWithdrawals(t *testing.T) {
	inviter, payer := affiliateFixture(t)
	common.AffiliateHoldDays = 7
	order, record := heldAffiliateOrder(t, payer, "hold-release", 10)
	assert.Equal(t, AffiliateCommissionFrozen, record.State)
	assert.Equal(t, order.CompleteTime+7*86400, record.AvailableAt)
	require.NoError(t, DB.First(&inviter, inviter.Id).Error)
	assert.Zero(t, inviter.AffQuota)
	assert.Equal(t, 1000, inviter.AffFrozenQuota)
	require.Error(t, inviter.TransferAffQuotaToQuota(1000))
	require.NoError(t, ReleaseAffiliateCommissions(inviter.Id))
	require.NoError(t, DB.First(&inviter, inviter.Id).Error)
	assert.Zero(t, inviter.AffQuota)
	require.NoError(t, DB.Model(record).Update("available_at", common.GetTimestamp()-1).Error)
	for i := 0; i < 3; i++ {
		require.NoError(t, ReleaseAffiliateCommissions(inviter.Id))
	}
	require.NoError(t, DB.First(&inviter, inviter.Id).Error)
	assert.Equal(t, 1000, inviter.AffQuota)
	assert.Zero(t, inviter.AffFrozenQuota)
	require.NoError(t, DB.First(record, record.Id).Error)
	assert.Equal(t, AffiliateCommissionAvailable, record.State)
	assert.Positive(t, record.ReleasedAt)
}

func TestAffiliateFrozenPartialRefundReplayAndFullRefund(t *testing.T) {
	inviter, payer := affiliateFixture(t)
	common.AffiliateHoldDays = 7
	order, record := heldAffiliateOrder(t, payer, "hold-refund", 3)
	_, replay, err := RecordTopUpRefund(order.TradeNo, 99, common.RoleRootUser, "refund-partial-0001", "1.00", "partial")
	require.NoError(t, err)
	assert.False(t, replay)
	_, replay, err = RecordTopUpRefund(order.TradeNo, 99, common.RoleRootUser, "refund-partial-0001", "1.00", "partial")
	require.NoError(t, err)
	assert.True(t, replay)
	require.NoError(t, DB.First(record, record.Id).Error)
	assert.Equal(t, 100, record.ReversedQuota)
	assert.Equal(t, 300, record.CommissionQuota)
	require.NoError(t, DB.First(&inviter, inviter.Id).Error)
	assert.Equal(t, 200, inviter.AffFrozenQuota)
	_, _, err = RecordTopUpRefund(order.TradeNo, 99, common.RoleRootUser, "refund-full-000001", "2.00", "remaining")
	require.NoError(t, err)
	require.NoError(t, DB.First(record, record.Id).Error)
	assert.Equal(t, AffiliateCommissionReversed, record.State)
	assert.Equal(t, 300, record.ReversedQuota)
	require.NoError(t, ReleaseAffiliateCommissions(inviter.Id))
	require.NoError(t, DB.First(&inviter, inviter.Id).Error)
	assert.Zero(t, inviter.AffQuota)
	assert.Zero(t, inviter.AffFrozenQuota)
	assert.Zero(t, inviter.AffDebtQuota)
}

func TestAffiliateRefundDebtAndFutureIncome(t *testing.T) {
	inviter, payer := affiliateFixture(t)
	order, record := heldAffiliateOrder(t, payer, "debt-refund", 10)
	withdrawal := AffiliateWithdrawal{UserId: inviter.Id, Amount: 800, Status: AffiliateWithdrawalStatusPaid, AccountType: AffiliateWithdrawalAccountTypeAlipay}
	require.NoError(t, DB.Create(&withdrawal).Error)
	require.NoError(t, DB.Model(&inviter).Update("aff_quota", 200).Error)
	_, _, err := RecordTopUpRefund(order.TradeNo, 99, common.RoleRootUser, "refund-debt-000001", "10.00", "paid withdrawal")
	require.NoError(t, err)
	require.NoError(t, DB.First(&inviter, inviter.Id).Error)
	assert.Zero(t, inviter.AffQuota)
	assert.Equal(t, 800, inviter.AffDebtQuota)
	require.NoError(t, DB.First(&withdrawal, withdrawal.Id).Error)
	assert.Equal(t, AffiliateWithdrawalStatusPaid, withdrawal.Status)
	assert.Equal(t, 800, withdrawal.Amount)
	require.NoError(t, DB.First(record, record.Id).Error)
	assert.Equal(t, 1000, record.ReversedQuota)
	_, _ = heldAffiliateOrder(t, payer, "debt-income-one", 10)
	require.NoError(t, DB.First(&inviter, inviter.Id).Error)
	assert.Equal(t, 300, inviter.AffDebtQuota)
	assert.Zero(t, inviter.AffQuota)
	_, _ = heldAffiliateOrder(t, payer, "debt-income-two", 10)
	require.NoError(t, DB.First(&inviter, inviter.Id).Error)
	assert.Zero(t, inviter.AffDebtQuota)
	assert.Equal(t, 200, inviter.AffQuota)
}

func TestAffiliateRefundCumulativeRoundingAndSnapshot(t *testing.T) {
	inviter, payer := affiliateFixture(t)
	order, record := heldAffiliateOrder(t, payer, "snapshot-refund", 3)
	require.NoError(t, DB.Model(record).Update("commission_quota", 100).Error)
	require.NoError(t, DB.Model(&inviter).Updates(map[string]interface{}{"aff_quota": 100, "aff_history": 100}).Error)
	for i, want := range []int{34, 67, 100} {
		_, _, err := RecordTopUpRefund(order.TradeNo, 99, common.RoleRootUser, fmt.Sprintf("snapshot-refund-%03d", i), "1.00", "partial")
		require.NoError(t, err)
		require.NoError(t, DB.First(record, record.Id).Error)
		assert.Equal(t, want, record.ReversedQuota)
		assert.EqualValues(t, 300, record.OriginalPaidCents)
	}
}

func TestAffiliateReleaseAndRefundConcurrentIdempotency(t *testing.T) {
	inviter, payer := affiliateFixture(t)
	common.AffiliateHoldDays = 7
	order, record := heldAffiliateOrder(t, payer, "concurrent-refund", 10)
	require.NoError(t, DB.Model(record).Update("available_at", common.GetTimestamp()-1).Error)
	var wg sync.WaitGroup
	errors := make(chan error, 20)
	for i := 0; i < 20; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			if i%2 == 0 {
				errors <- ReleaseAffiliateCommissions(inviter.Id)
				return
			}
			_, _, err := RecordTopUpRefund(order.TradeNo, 99, common.RoleRootUser, "concurrent-refund-01", "10.00", "full")
			errors <- err
		}(i)
	}
	wg.Wait()
	close(errors)
	for err := range errors {
		require.NoError(t, err)
	}
	require.NoError(t, DB.First(&inviter, inviter.Id).Error)
	assert.Zero(t, inviter.AffQuota)
	assert.Zero(t, inviter.AffFrozenQuota)
	assert.Zero(t, inviter.AffDebtQuota)
	require.NoError(t, DB.First(record, record.Id).Error)
	assert.Equal(t, 1000, record.ReversedQuota)
	assert.Equal(t, AffiliateCommissionReversed, record.State)
	var count int64
	require.NoError(t, DB.Model(&TopUpRefund{}).Where("trade_no = ?", order.TradeNo).Count(&count).Error)
	assert.EqualValues(t, 1, count)
}

func TestAffiliateLegacyLifecycleMigrationDoesNotCreditAgain(t *testing.T) {
	inviter, payer := affiliateFixture(t)
	common.AffiliateHoldDays = 7
	record := AffiliateCommissionRecord{InviterId: inviter.Id, UserId: payer.Id, TradeNo: "legacy-life", TopUpMoney: 10, CommissionQuota: 1000, CreatedAt: 100}
	require.NoError(t, DB.Create(&record).Error)
	require.NoError(t, DB.Model(&record).Update("state", "").Error)
	require.NoError(t, DB.Model(&inviter).Updates(map[string]interface{}{"aff_quota": 600, "aff_history": 1000}).Error)
	for i := 0; i < 2; i++ {
		require.NoError(t, InitializeAffiliateCommissionLifecycle())
	}
	require.NoError(t, ReleaseAffiliateCommissions(inviter.Id))
	require.NoError(t, DB.First(&record, record.Id).Error)
	assert.Equal(t, AffiliateCommissionAvailable, record.State)
	assert.EqualValues(t, 1000, record.OriginalPaidCents)
	assert.EqualValues(t, 100, record.ReleasedAt)
	require.NoError(t, DB.First(&inviter, inviter.Id).Error)
	assert.Equal(t, 600, inviter.AffQuota)
	assert.Zero(t, inviter.AffFrozenQuota)
}

func TestAffiliateHoldDaysValidation(t *testing.T) {
	for _, value := range []string{"-1", "366", "1.5", "abc", ""} {
		require.Error(t, validateOptionValue("AffiliateHoldDays", value))
	}
	for _, value := range []string{"0", "7", "365"} {
		require.NoError(t, validateOptionValue("AffiliateHoldDays", value))
	}
}

func TestAffiliateLegacySQLiteSchemaUpgrade(t *testing.T) {
	previous := DB
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	DB = db
	t.Cleanup(func() { DB = previous; sqlDB, _ := db.DB(); _ = sqlDB.Close() })
	require.NoError(t, db.Exec(`CREATE TABLE affiliate_commission_records (
		id integer PRIMARY KEY, user_id integer, inviter_id integer, top_up_id integer,
		trade_no varchar(255), top_up_quota integer NOT NULL, top_up_money decimal(18,6) NOT NULL DEFAULT 0,
		commission_quota integer NOT NULL, commission_percentage_snapshot decimal(10,4) NOT NULL, created_at integer)`).Error)
	require.NoError(t, db.Exec(`INSERT INTO affiliate_commission_records VALUES (1,2,1,1,'old-schema',10000,10,1000,10,123)`).Error)
	for i := 0; i < 2; i++ {
		require.NoError(t, ensureAffiliateCommissionRecordTableSQLite())
		require.NoError(t, InitializeAffiliateCommissionLifecycle())
	}
	var row AffiliateCommissionRecord
	require.NoError(t, db.First(&row, 1).Error)
	assert.Equal(t, AffiliateCommissionAvailable, row.State)
	assert.EqualValues(t, 1000, row.OriginalPaidCents)
	assert.EqualValues(t, 123, row.ReleasedAt)
	assert.Zero(t, row.ReversedQuota)
}

func TestAffiliateRefundFailureRollsBackWalletOrderAndJournal(t *testing.T) {
	inviter, payer := affiliateFixture(t)
	common.AffiliateHoldDays = 7
	order, record := heldAffiliateOrder(t, payer, "refund-atomic", 10)
	require.NoError(t, DB.Model(&inviter).Update("aff_frozen_quota", 0).Error)
	_, _, err := RecordTopUpRefund(order.TradeNo, 99, common.RoleRootUser, "refund-atomic-0001", "10.00", "rollback")
	require.Error(t, err)
	require.NoError(t, DB.First(&payer, payer.Id).Error)
	assert.Equal(t, 10000, payer.Quota)
	require.NoError(t, DB.First(&order, order.Id).Error)
	assert.Zero(t, order.RefundedCents)
	require.NoError(t, DB.First(record, record.Id).Error)
	assert.Zero(t, record.ReversedQuota)
	var count int64
	require.NoError(t, DB.Model(&TopUpRefund{}).Where("trade_no = ?", order.TradeNo).Count(&count).Error)
	assert.Zero(t, count)
}

func TestAffiliateDebtBlocksPaymentAndRejectedWithdrawalOffsetsDebt(t *testing.T) {
	inviter, _ := affiliateFixture(t)
	require.NoError(t, DB.Model(&inviter).Update("aff_debt_quota", 800).Error)
	withdrawal := AffiliateWithdrawal{UserId: inviter.Id, Amount: 1000, Status: AffiliateWithdrawalStatusPending, AccountType: AffiliateWithdrawalAccountTypeAlipay}
	require.NoError(t, DB.Create(&withdrawal).Error)
	_, err := ReviewAffiliateWithdrawal(withdrawal.Id, 99, AffiliateWithdrawalStatusPaid, "")
	require.Error(t, err)
	_, err = ReviewAffiliateWithdrawal(withdrawal.Id, 99, AffiliateWithdrawalStatusRejected, "refunded order")
	require.NoError(t, err)
	require.NoError(t, DB.First(&inviter, inviter.Id).Error)
	assert.Zero(t, inviter.AffDebtQuota)
	assert.Equal(t, 200, inviter.AffQuota)
}
