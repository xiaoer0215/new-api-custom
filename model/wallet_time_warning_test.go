package model

import (
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestWalletTimeWarningAdminOptions(t *testing.T) {
	db := useFrontendOptionMigrationDB(t)
	previousOptions, previousEnabled, previousRedis := common.OptionMap, common.QuotaRemindEnabled, common.RedisEnabled
	t.Cleanup(func() {
		common.OptionMap, common.QuotaRemindEnabled, common.RedisEnabled = previousOptions, previousEnabled, previousRedis
	})
	common.OptionMap = map[string]string{}
	common.QuotaRemindEnabled, common.RedisEnabled = true, false
	for _, key := range []string{"QuotaRemindEnabled", "QuotaTimeWarning30mEnabled", "QuotaTimeWarning10mEnabled"} {
		require.NoError(t, UpdateOption(key, "false"))
		assert.Equal(t, "false", requireOptionValue(t, db, key))
		assert.Equal(t, "false", common.OptionMap[key])
		assert.Error(t, UpdateOption(key, "bad"))
		assert.Equal(t, "false", requireOptionValue(t, db, key))
		assert.Equal(t, "false", common.OptionMap[key])
	}
	assert.False(t, common.QuotaRemindEnabled)
	require.NoError(t, UpdateOption("QuotaRemindEnabled", "true"))
	assert.True(t, common.QuotaRemindEnabled)
	assert.Equal(t, "false", common.OptionMap["QuotaTimeWarning30mEnabled"])
	assert.Equal(t, "false", common.OptionMap["QuotaTimeWarning10mEnabled"])
}

func TestWalletTimeWarningTiers(t *testing.T) {
	for _, storage := range []string{"local", "redis"} {
		t.Run(storage, func(t *testing.T) {
			oldUnit, oldRedis := common.QuotaPerUnit, common.RedisEnabled
			common.QuotaPerUnit, common.RedisEnabled = 100000, false
			t.Cleanup(func() {
				common.QuotaPerUnit, common.RedisEnabled = oldUnit, oldRedis
				walletSpend.Lock()
				delete(walletSpend.users, 9031)
				delete(walletSpend.users, 9032)
				walletSpend.Unlock()
			})
			if storage == "redis" {
				useUserCacheMiniRedis(t)
			}
			start := time.Unix(1800000000, 0)
			spend := func(userID, offset, amount, balance int) WalletTimeWarning {
				t.Helper()
				res, err := RecordWalletSpend(userID, amount, balance, true, true, start.Add(time.Duration(offset)*time.Minute))
				require.NoError(t, err)
				return res
			}
			// A single expensive request must not create a forecast.
			assert.Zero(t, spend(9031, 0, 100000, 10000).Tier)
			assert.Zero(t, spend(9031, 1, 100000, 10000).Tier)
			// 1 USD spent in the last 10m, 3 in the last 30m.
			early := spend(9031, 30, 100000, 250000)
			assert.Equal(t, 30, early.Tier)
			assert.Equal(t, 25, early.Minutes)
			assert.InDelta(t, 6, early.RateUSD, 1e-8)
			assert.Equal(t, 2.5, early.BalanceUSD)
			assert.Zero(t, spend(9031, 30, 1000, 240000).Tier)
			assert.Equal(t, 10, spend(9031, 30, 1000, 90000).Tier)
			assert.Zero(t, spend(9031, 30, 1000, 85000).Tier)
			// A failed 10m delivery may retry without repeating the earlier 30m notice.
			require.NoError(t, ResetWalletTimeWarning(9031, 10))
			assert.Zero(t, spend(9031, 30, 1000, 220000).Tier)
			assert.Equal(t, 10, spend(9031, 30, 1000, 85000).Tier)
			require.NoError(t, ResetWalletTimeWarning(9031, 30))
			assert.Zero(t, spend(9031, 30, 1000, 84000).Tier)
			require.NoError(t, ResetWalletTimeWarning(9031, 0))
			assert.Equal(t, 30, spend(9031, 30, 1000, 220000).Tier)
			// Jump directly to 10m, then avoid a late 30m warning.
			assert.Zero(t, spend(9032, 0, 100000, 300000).Tier)
			assert.Equal(t, 10, spend(9032, 5, 100000, 150000).Tier)
			assert.Zero(t, spend(9032, 17, 100000, 140000).Tier)
			assert.Zero(t, spend(9032, 90, 100000, 25000).Tier)
		})
	}
}

func TestWalletTimeWarningIndependentChoices(t *testing.T) {
	oldUnit, oldRedis := common.QuotaPerUnit, common.RedisEnabled
	common.QuotaPerUnit, common.RedisEnabled = 100000, false
	t.Cleanup(func() {
		common.QuotaPerUnit, common.RedisEnabled = oldUnit, oldRedis
		walletSpend.Lock()
		delete(walletSpend.users, 9033)
		walletSpend.Unlock()
	})
	now := time.Unix(1800000000, 0)
	_, err := RecordWalletSpend(9033, 50000, 500000, false, true, now)
	require.NoError(t, err)
	warning, err := RecordWalletSpend(9033, 50000, 200000, false, true, now.Add(10*time.Minute))
	require.NoError(t, err)
	assert.Zero(t, warning.Tier)
	warning, err = RecordWalletSpend(9033, 1000, 50000, false, true, now.Add(10*time.Minute))
	require.NoError(t, err)
	assert.Equal(t, 10, warning.Tier)
}
