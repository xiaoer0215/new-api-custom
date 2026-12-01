package model

import (
	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"sync"
	"testing"
)

func TestPaymentWhitelistManualRoleChecksAndAuditIdempotency(t *testing.T) {
	user := paymentWhitelistFixture(t)
	_, err := ManualPaymentWhitelist(user.Id, "alipay", "manual eligibility", 1, common.RoleCommonUser)
	require.Error(t, err)
	entry, err := ManualPaymentWhitelist(user.Id, "alipay", "manual eligibility", 1, common.RoleRootUser)
	require.NoError(t, err)
	again, err := ManualPaymentWhitelist(user.Id, "alipay", "manual eligibility", 1, common.RoleRootUser)
	require.NoError(t, err)
	assert.Equal(t, entry.Id, again.Id)
	var count int64
	require.NoError(t, DB.Model(&PaymentWhitelistEvent{}).Where("entry_id = ?", entry.Id).Count(&count).Error)
	assert.EqualValues(t, 1, count)
	_, err = ReviewPaymentWhitelistEntry(entry.Id, "revoke", "removed", 1, common.RoleRootUser)
	require.NoError(t, err)
	_, err = ReviewPaymentWhitelistEntry(entry.Id, "approve", "cannot restore reviewed candidate", 1, common.RoleRootUser)
	require.Error(t, err)
	entry, err = ManualPaymentWhitelist(user.Id, "alipay", "explicit regrant", 1, common.RoleRootUser)
	require.NoError(t, err)
	assert.Equal(t, "approved", entry.Status)
}

func TestPaymentWhitelistConcurrentScanAndDisabledRule(t *testing.T) {
	user := paymentWhitelistFixture(t)
	rule, err := SavePaymentWhitelistRule(PaymentWhitelistRule{PaymentMethod: "alipay", Mode: "single", Currency: "USD", ThresholdCents: 1000, Enabled: true}, 1)
	require.NoError(t, err)
	require.NoError(t, DB.Create(&TopUp{UserId: user.Id, TradeNo: "wl-concurrent", PaymentProvider: PaymentProviderStripe, PaymentMethod: PaymentMethodStripe, Status: common.TopUpStatusSuccess}).Error)
	require.NoError(t, RecordTopUpPaidReceipt("wl-concurrent", PaymentProviderStripe, "USD", "10.00"))
	var wg sync.WaitGroup
	errors := make(chan error, 4)
	for i := 0; i < 4; i++ {
		wg.Add(1)
		go func() { defer wg.Done(); _, err := ScanPaymentWhitelistCandidates(user.Id); errors <- err }()
	}
	wg.Wait()
	close(errors)
	for err := range errors {
		require.NoError(t, err)
	}
	var count int64
	require.NoError(t, DB.Model(&PaymentWhitelistEntry{}).Count(&count).Error)
	assert.EqualValues(t, 1, count)
	var entry PaymentWhitelistEntry
	require.NoError(t, DB.Where("user_id = ?", user.Id).First(&entry).Error)
	rule.Enabled = false
	_, err = SavePaymentWhitelistRule(*rule, 1)
	require.NoError(t, err)
	_, err = ReviewPaymentWhitelistEntry(entry.Id, "approve", "disabled", 1, common.RoleRootUser)
	require.Error(t, err)
	_, err = ReviewPaymentWhitelistEntry(entry.Id, "reject", "disabled", 1, common.RoleRootUser)
	require.NoError(t, err)
	rule.Enabled = true
	_, err = SavePaymentWhitelistRule(*rule, 1)
	require.NoError(t, err)
	created, err := ScanPaymentWhitelistCandidates(user.Id)
	require.NoError(t, err)
	assert.Zero(t, created)
}

func TestPaymentWhitelistReceiptIsProviderBoundAndImmutable(t *testing.T) {
	user := paymentWhitelistFixture(t)
	require.NoError(t, DB.Create(&TopUp{UserId: user.Id, TradeNo: "wl-receipt", PaymentProvider: PaymentProviderStripe, Status: common.TopUpStatusSuccess}).Error)
	require.Error(t, RecordTopUpPaidReceipt("wl-receipt", PaymentProviderEpay, "USD", "30"))
	require.NoError(t, RecordTopUpPaidReceipt("wl-receipt", PaymentProviderStripe, "USD", "30"))
	require.NoError(t, RecordTopUpPaidReceipt("wl-receipt", PaymentProviderStripe, "USD", "30.00"))
	require.Error(t, RecordTopUpPaidReceipt("wl-receipt", PaymentProviderStripe, "USD", "300"))
	require.Error(t, RecordTopUpPaidReceipt("wl-receipt", PaymentProviderStripe, "CNY", "30"))
	var order TopUp
	require.NoError(t, DB.Where("trade_no = ?", "wl-receipt").First(&order).Error)
	assert.EqualValues(t, 3000, order.PaidAmountCents)
	assert.Equal(t, "USD", order.PaidCurrency)
}

func TestPaymentWhitelistRefundUsesReceiptCurrencyProportion(t *testing.T) {
	user := paymentWhitelistFixture(t)
	order := TopUp{UserId: user.Id, TradeNo: "wl-currency-refund", PaymentProvider: PaymentProviderStripe, Status: common.TopUpStatusSuccess, Money: 100, PaidCurrency: "USD", PaidAmountCents: 3001, RefundedCents: 5000}
	require.NoError(t, DB.Create(&order).Error)
	qualified, err := paymentWhitelistQualifiedCents(DB, user.Id, PaymentWhitelistRule{Mode: "cumulative", Currency: "USD"})
	require.NoError(t, err)
	assert.EqualValues(t, 1500, qualified, "half of legacy Money refunded must deduct half the receipt, rounded against eligibility")
	require.NoError(t, DB.Model(&TopUp{}).Where("id = ?", order.Id).Update("refunded_cents", 10000).Error)
	qualified, err = paymentWhitelistQualifiedCents(DB, user.Id, PaymentWhitelistRule{Mode: "cumulative", Currency: "USD"})
	require.NoError(t, err)
	assert.Zero(t, qualified)
}

func TestPaymentWhitelistReceiptCommitsWithSettlementAndScanRepairsCandidates(t *testing.T) {
	user := paymentWhitelistFixture(t)
	oldAffiliate := common.AffiliateEnabled
	common.AffiliateEnabled = false
	t.Cleanup(func() { common.AffiliateEnabled = oldAffiliate })
	_, err := SavePaymentWhitelistRule(PaymentWhitelistRule{PaymentMethod: "alipay", Mode: "single", Currency: "CNY", ThresholdCents: 1000, Enabled: true}, 1)
	require.NoError(t, err)
	require.NoError(t, DB.Model(&User{}).Where("id = ?", user.Id).Update("quota", common.MaxWalletQuota).Error)
	order := TopUp{UserId: user.Id, TradeNo: "wl-atomic", PaymentProvider: PaymentProviderEpay, PaymentMethod: "alipay", Status: common.TopUpStatusPending, Money: 10, Amount: 1, CreditAmount: 1, GroupSnapshot: "default"}
	require.NoError(t, DB.Create(&order).Error)
	_, err = RechargeEpay(order.TradeNo, "alipay", "", TopUpPaidReceipt{Currency: "CNY", Amount: "10.00"})
	require.Error(t, err)
	require.NoError(t, DB.First(&order, order.Id).Error)
	assert.Empty(t, order.PaidCurrency, "failed settlement must roll back receipt")
	assert.Equal(t, common.TopUpStatusPending, order.Status)
	require.NoError(t, DB.Model(&User{}).Where("id = ?", user.Id).Update("quota", 0).Error)
	_, err = RechargeEpay(order.TradeNo, "alipay", "", TopUpPaidReceipt{Currency: "CNY", Amount: "10.00"})
	require.NoError(t, err)
	require.NoError(t, DB.First(&order, order.Id).Error)
	assert.EqualValues(t, 1000, order.PaidAmountCents)
	assert.Equal(t, "CNY", order.PaidCurrency)
	created, err := ScanPaymentWhitelistCandidates(user.Id)
	require.NoError(t, err)
	assert.EqualValues(t, 1, created, "admin scan must recover settlement completed before callback scan")
}

func paymentWhitelistFixture(t *testing.T) User {
	t.Helper()
	truncateTables(t)
	require.NoError(t, DB.AutoMigrate(&PaymentWhitelistRule{}, &PaymentWhitelistEntry{}, &PaymentWhitelistEvent{}))
	for _, table := range []string{"payment_whitelist_rules", "payment_whitelist_entries", "payment_whitelist_events"} {
		require.NoError(t, DB.Exec("DELETE FROM "+table).Error)
	}
	user := User{Username: "whitelist-user", Role: common.RoleCommonUser, Status: common.UserStatusEnabled, Group: "default"}
	require.NoError(t, DB.Create(&user).Error)
	return user
}

func TestPaymentWhitelistRefundReviewAndRevocation(t *testing.T) {
	user := paymentWhitelistFixture(t)
	rule, err := SavePaymentWhitelistRule(PaymentWhitelistRule{PaymentMethod: "alipay", Mode: "cumulative", Currency: "USD", ThresholdCents: 10000, Enabled: true}, 1)
	require.NoError(t, err)
	for i, cents := range []int64{6000, 5000} {
		require.NoError(t, DB.Create(&TopUp{UserId: user.Id, TradeNo: []string{"wl-a", "wl-b"}[i], Money: float64(cents) / 100, PaidCurrency: "USD", PaidAmountCents: cents, PaymentProvider: PaymentProviderStripe, PaymentMethod: PaymentMethodStripe, Status: common.TopUpStatusSuccess}).Error)
	}
	created, err := ScanPaymentWhitelistCandidates(user.Id)
	require.NoError(t, err)
	assert.EqualValues(t, 1, created)
	created, err = ScanPaymentWhitelistCandidates(user.Id)
	require.NoError(t, err)
	assert.Zero(t, created)
	var entry PaymentWhitelistEntry
	require.NoError(t, DB.Where("user_id = ?", user.Id).First(&entry).Error)
	assert.Equal(t, rule.Id, entry.RuleId)
	assert.False(t, IsPaymentMethodWhitelisted(user.Id, "alipay"))
	require.NoError(t, DB.Model(&TopUp{}).Where("trade_no = ?", "wl-a").Update("refunded_cents", 2000).Error)
	_, err = ReviewPaymentWhitelistEntry(entry.Id, "approve", "checked", 1, common.RoleRootUser)
	require.Error(t, err, "approval must recheck refunds")
	require.NoError(t, DB.Model(&TopUp{}).Where("trade_no = ?", "wl-a").Update("refunded_cents", 1000).Error)
	_, err = ReviewPaymentWhitelistEntry(entry.Id, "approve", "checked", 1, common.RoleRootUser)
	require.NoError(t, err)
	assert.True(t, IsPaymentMethodWhitelisted(user.Id, "alipay"))
	assert.False(t, IsPaymentMethodWhitelisted(user.Id, "stripe"))
	_, err = ReviewPaymentWhitelistEntry(entry.Id, "revoke", "removed", 1, common.RoleRootUser)
	require.NoError(t, err)
	created, err = ScanPaymentWhitelistCandidates(user.Id)
	require.NoError(t, err)
	assert.Zero(t, created)
	assert.False(t, IsPaymentMethodWhitelisted(user.Id, "alipay"))
}

func TestPaymentWhitelistIgnoresUnpaidBalanceUnknownCurrencyAndGift(t *testing.T) {
	user := paymentWhitelistFixture(t)
	_, err := SavePaymentWhitelistRule(PaymentWhitelistRule{PaymentMethod: "stripe", Mode: "single", Currency: "USD", ThresholdCents: 10000, Enabled: true}, 1)
	require.NoError(t, err)
	orders := []TopUp{
		{TradeNo: "wl-pending", Status: common.TopUpStatusPending, PaymentProvider: PaymentProviderStripe, PaidCurrency: "USD", PaidAmountCents: 20000},
		{TradeNo: "wl-balance", Status: common.TopUpStatusSuccess, PaymentProvider: PaymentProviderBalance, PaidCurrency: "USD", PaidAmountCents: 20000},
		{TradeNo: "wl-cny", Status: common.TopUpStatusSuccess, PaymentProvider: PaymentProviderEpay, PaidCurrency: "CNY", PaidAmountCents: 20000},
		{TradeNo: "wl-legacy", Status: common.TopUpStatusSuccess, PaymentProvider: PaymentProviderStripe, Money: 20000},
		{TradeNo: "wl-gift", Status: common.TopUpStatusSuccess, PaymentProvider: PaymentProviderStripe, PaidCurrency: "USD", PaidAmountCents: 8000, GiftAmount: 1000000},
		{TradeNo: "wl-small", Status: common.TopUpStatusSuccess, PaymentProvider: PaymentProviderStripe, PaidCurrency: "USD", PaidAmountCents: 3000},
	}
	for i := range orders {
		orders[i].UserId = user.Id
		require.NoError(t, DB.Create(&orders[i]).Error)
	}
	created, err := ScanPaymentWhitelistCandidates(user.Id)
	require.NoError(t, err)
	assert.Zero(t, created, "two small orders must not satisfy a single-payment rule")
}
