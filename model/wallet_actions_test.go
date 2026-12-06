package model

import (
	"path/filepath"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestWalletRefundAndRestrictionContracts(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "wallet.db")), &gorm.Config{})
	require.NoError(t, err)
	conn, err := db.DB()
	require.NoError(t, err)
	oldDB, oldRedis := DB, common.RedisEnabled
	DB, common.RedisEnabled = db, false
	t.Cleanup(func() { DB, common.RedisEnabled = oldDB, oldRedis; _ = conn.Close() })
	require.NoError(t, db.AutoMigrate(&User{}, &TopUp{}, &TopUpRefund{}, &AffiliateCommissionRecord{}, &Redemption{}, &RedPacket{}, &RedPacketClaim{}))
	user := User{Id: 1, Username: "refund-user", AffCode: "refund-user", Quota: 100_000_000, Role: common.RoleCommonUser}
	require.NoError(t, db.Create(&user).Error)
	order := TopUp{UserId: 1, TradeNo: "paid-300", Money: 300, CreditedQuota: 150_000_000, Status: common.TopUpStatusSuccess}
	require.NoError(t, db.Create(&order).Error)
	quote, err := QuoteTopUpRefund(&order, user.Quota)
	require.NoError(t, err)
	assert.Equal(t, int64(20000), quote.MaxRefundCents)
	_, _, err = RecordTopUpRefund(order.TradeNo, 100, common.RoleRootUser, "over-limit-request", "200.01", "Requested refund")
	assert.ErrorIs(t, err, ErrRefundLimit)
	for _, amount := range []string{"-1", "NaN", "1e-999999999", "0", "1.001"} {
		_, _, err := RecordTopUpRefund(order.TradeNo, 100, common.RoleRootUser, "invalid-input-request", amount, "Requested refund")
		assert.Error(t, err, amount)
	}
	refund, replay, err := RecordTopUpRefund(order.TradeNo, 100, common.RoleRootUser, "first-refund-request", "150", "Customer request")
	require.NoError(t, err)
	assert.False(t, replay)
	assert.Equal(t, 75_000_000, refund.Quota)
	assert.Equal(t, 25_000_000, refund.BalanceAfter)
	again, replay, err := RecordTopUpRefund(order.TradeNo, 100, common.RoleRootUser, "first-refund-request", "150", "Customer request")
	require.NoError(t, err)
	assert.True(t, replay)
	assert.Equal(t, refund.Id, again.Id)
	require.NoError(t, db.First(&order, order.Id).Error)
	quote, err = QuoteTopUpRefund(&order, refund.BalanceAfter)
	require.NoError(t, err)
	assert.Equal(t, int64(5000), quote.MaxRefundCents)
	_, _, err = RecordTopUpRefund(order.TradeNo, 100, common.RoleRootUser, "second-refund-request", "50.01", "Customer request")
	assert.ErrorIs(t, err, ErrRefundLimit)
	another := TopUp{UserId: 1, TradeNo: "another-order", Money: 10, CreditedQuota: 5_000_000, Status: common.TopUpStatusSuccess}
	require.NoError(t, db.Create(&another).Error)
	_, _, err = RecordTopUpRefund(another.TradeNo, 100, common.RoleRootUser, "first-refund-request", "150", "Customer request")
	assert.Error(t, err)
	require.NoError(t, db.Model(&User{}).Where("id = ?", 1).Update("role", common.RoleAdminUser).Error)
	_, _, err = RecordTopUpRefund(order.TradeNo, 2, common.RoleAdminUser, "peer-refund-request", "1", "Customer request")
	assert.Error(t, err)
	// A failed journal write must roll back both the order and wallet changes.
	require.NoError(t, db.Exec("CREATE TRIGGER reject_refund BEFORE INSERT ON top_up_refunds BEGIN SELECT RAISE(ABORT, 'journal unavailable'); END").Error)
	_, _, err = RecordTopUpRefund(order.TradeNo, 100, common.RoleRootUser, "journal-failure-request", "1", "Customer request")
	assert.Error(t, err)
	require.NoError(t, db.First(&user, 1).Error)
	assert.Equal(t, 25_000_000, user.Quota)
	require.NoError(t, db.First(&order, order.Id).Error)
	assert.Equal(t, int64(15000), order.RefundedCents)
	require.NoError(t, db.Exec("DROP TRIGGER reject_refund").Error)
	large := TopUp{UserId: user.Id, TradeNo: "large-wallet-order", Money: 10000, CreditedQuota: 5000000000, Status: common.TopUpStatusSuccess}
	require.NoError(t, db.Create(&large).Error)
	require.NoError(t, db.Model(&User{}).Where("id = ?", user.Id).Update("quota", 5000000000).Error)
	largeRefund, _, err := RecordTopUpRefund(large.TradeNo, 100, common.RoleRootUser, "large-refund-request", "10000", "Customer request")
	require.NoError(t, err)
	assert.Equal(t, 5000000000, largeRefund.Quota)
	assert.Zero(t, largeRefund.BalanceAfter)
	require.NoError(t, db.Model(&User{}).Where("id = ?", user.Id).Update("quota", 25000000).Error)
	t.Run("pending usage and failed journal writes preserve cached funds", func(t *testing.T) {
		server := useUserCacheMiniRedis(t)
		var current User
		require.NoError(t, db.First(&current, user.Id).Error)
		require.NoError(t, populateUserCache(current))
		result, err := cacheApplyUserQuotaDelta(current.Id, -15000000)
		require.NoError(t, err)
		require.Equal(t, cacheQuotaOK, result)
		_, _, err = RecordTopUpRefund(order.TradeNo, 100, common.RoleRootUser, "cached-limit-request", "30", "Customer request")
		assert.ErrorIs(t, err, ErrRefundLimit)
		_, _, err = RecordTopUpRefund(order.TradeNo, 100, common.RoleRootUser, "cached-success-request", "10", "Customer request")
		require.NoError(t, err)
		// Force the signed profile to refresh while its reserved wallet balance is still cached.
		server.HSet(getUserCacheKey(current.Id), "CacheExpiresAt", "1")
		cached, err := getUserQuotaCache(current.Id)
		require.NoError(t, err)
		assert.Equal(t, 5000000, cached)
		require.NoError(t, db.Exec("CREATE TRIGGER reject_refund BEFORE INSERT ON top_up_refunds BEGIN SELECT RAISE(ABORT, 'journal unavailable'); END").Error)
		_, _, err = RecordTopUpRefund(order.TradeNo, 100, common.RoleRootUser, "cached-rollback-request", "1", "Customer request")
		assert.Error(t, err)
		cached, err = getUserQuotaCache(current.Id)
		require.NoError(t, err)
		assert.Equal(t, 5000000, cached)
		require.NoError(t, db.Exec("DROP TRIGGER reject_refund").Error)
	})

	for _, row := range []struct {
		status int
		reason string
	}{
		{common.RedemptionCodeStatusUsed, "This code has already been used."},
		{common.RedemptionCodeStatusDisabled, "This code has been deactivated."},
	} {
		code := Redemption{Key: common.GetUUID(), Status: row.status, Quota: 1000}
		require.NoError(t, db.Create(&code).Error)
		preview, err := PreviewRedemption(code.Key, 1)
		require.NoError(t, err)
		assert.False(t, preview.Eligible)
		assert.Equal(t, row.reason, preview.Reason)
	}
	require.NoError(t, db.Model(&User{}).Where("id = ?", 1).Update("block_red_packets", true).Error)
	packet := RedPacket{CreatedBy: 1, Title: "A gift", TotalQuota: 500000, PacketCount: 1, StartAt: common.GetTimestamp(), ExpireAt: common.GetTimestamp() + 3600}
	assert.EqualError(t, CreateRedPacket(&packet), "Red packets are turned off for your account. Contact support if you need help.")
	user.BlockRedPackets = true
	assert.Equal(t, []string{"Red packets are turned off for your account. Contact support if you need help."}, packet.eligibilityReasons(&user, common.GetTimestamp(), "", "", nil))
}

func TestRefundQuoteCapsByOrderAndRoundsDownToPaidCents(t *testing.T) {
	for _, test := range []struct {
		name                             string
		paid                             float64
		credited, balance, refundedQuota int
		refundedCents, want              int64
	}{
		{"order cap with a larger wallet", 10, 5000000, 100000000, 0, 0, 1000},
		{"partially refunded order", 300, 150000000, 25000000, 75000000, 15000, 5000},
		{"floor fractional cent", 0.03, 10, 6, 0, 0, 1},
		{"empty wallet", 300, 150000000, 0, 0, 0, 0},
		{"fully refunded order", 300, 150000000, 100000000, 150000000, 30000, 0},
	} {
		t.Run(test.name, func(t *testing.T) {
			quote, err := QuoteTopUpRefund(&TopUp{Money: test.paid, CreditedQuota: test.credited, RefundedQuota: test.refundedQuota, RefundedCents: test.refundedCents, Status: common.TopUpStatusSuccess}, test.balance)
			require.NoError(t, err)
			assert.Equal(t, test.want, quote.MaxRefundCents)
		})
	}
}
