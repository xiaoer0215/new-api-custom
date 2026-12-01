package model

import (
	"fmt"
	"path/filepath"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestReserveRedemptionCampaignBlocksMatchingIdentityUntilExpiry(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "redemption-restriction.db")), &gorm.Config{})
	require.NoError(t, err)
	connection, err := db.DB()
	require.NoError(t, err)
	t.Cleanup(func() { _ = connection.Close() })
	require.NoError(t, db.AutoMigrate(&RedemptionRestriction{}, &RedemptionWhitelist{}))

	code := &Redemption{RestrictionType: 1, Campaign: "New User", LimitDays: 7}
	identity := RedemptionIdentity{BrowserID: "browser-a", IP: "ip-a", DeviceFingerprint: "device-a"}
	secret := "test-signing-secret"
	now := int64(2_000_000_000)
	require.NoError(t, db.Transaction(func(tx *gorm.DB) error {
		return reserveRedemptionCampaign(tx, code, 10, identity, secret, now)
	}))

	t.Run("same device is blocked across accounts and IPs", func(t *testing.T) {
		err := db.Transaction(func(tx *gorm.DB) error {
			return reserveRedemptionCampaign(tx, &Redemption{RestrictionType: 1, Campaign: "new user", LimitDays: 3}, 11,
				RedemptionIdentity{BrowserID: "browser-b", IP: "ip-b", DeviceFingerprint: "device-a"}, secret, now+60)
		})
		assert.ErrorIs(t, err, ErrRedemptionCampaignLimit)
		var limit *RedemptionCampaignLimitError
		require.ErrorAs(t, err, &limit)
		assert.False(t, limit.Account)
		assert.Equal(t, "new user", limit.Campaign)
	})

	t.Run("account message takes precedence when all signals match", func(t *testing.T) {
		err := db.Transaction(func(tx *gorm.DB) error {
			return reserveRedemptionCampaign(tx, code, 10, identity, secret, now+60)
		})
		var limit *RedemptionCampaignLimitError
		require.ErrorAs(t, err, &limit)
		assert.True(t, limit.Account)
		assert.Equal(t, code.Campaign, limit.Campaign)
	})

	for _, testCase := range []struct {
		name     string
		firstID  int
		first    RedemptionIdentity
		secondID int
		second   RedemptionIdentity
	}{
		{
			name:     "same account across IPs",
			firstID:  20,
			first:    RedemptionIdentity{BrowserID: "browser-1", IP: "ip-1", DeviceFingerprint: "device-1"},
			secondID: 20,
			second:   RedemptionIdentity{BrowserID: "browser-2", IP: "ip-2", DeviceFingerprint: "device-2"},
		},
		{
			name:     "same IP across accounts",
			firstID:  21,
			first:    RedemptionIdentity{BrowserID: "browser-3", IP: "ip-shared", DeviceFingerprint: "device-3"},
			secondID: 22,
			second:   RedemptionIdentity{BrowserID: "browser-4", IP: "ip-shared", DeviceFingerprint: "device-4"},
		},
		{
			name:     "same signed browser across IPs",
			firstID:  23,
			first:    RedemptionIdentity{BrowserID: "browser-shared", IP: "ip-5", DeviceFingerprint: "device-5"},
			secondID: 24,
			second:   RedemptionIdentity{BrowserID: "browser-shared", IP: "ip-6", DeviceFingerprint: "device-6"},
		},
	} {
		t.Run(testCase.name, func(t *testing.T) {
			code := &Redemption{RestrictionType: 1, Campaign: testCase.name, LimitDays: 7}
			require.NoError(t, db.Transaction(func(tx *gorm.DB) error {
				return reserveRedemptionCampaign(tx, code, testCase.firstID, testCase.first, secret, now)
			}))
			err := db.Transaction(func(tx *gorm.DB) error {
				return reserveRedemptionCampaign(tx, code, testCase.secondID, testCase.second, secret, now+60)
			})
			assert.ErrorIs(t, err, ErrRedemptionCampaignLimit)
			var limit *RedemptionCampaignLimitError
			require.ErrorAs(t, err, &limit)
			assert.Equal(t, testCase.firstID == testCase.secondID, limit.Account)
		})
	}

	t.Run("different campaign category is independent", func(t *testing.T) {
		err := db.Transaction(func(tx *gorm.DB) error {
			return reserveRedemptionCampaign(tx, &Redemption{RestrictionType: 1, Campaign: "monthly", LimitDays: 7}, 11,
				identity, secret, now+60)
		})
		require.NoError(t, err)
	})

	t.Run("expired restriction can be used again", func(t *testing.T) {
		require.NoError(t, db.Model(&RedemptionRestriction{}).Where("expires_at > ?", now).Update("expires_at", now-1).Error)
		err := db.Transaction(func(tx *gorm.DB) error {
			return reserveRedemptionCampaign(tx, code, 10, identity, secret, now+7*24*60*60)
		})
		require.NoError(t, err)
	})
}

func TestValidateRedemptionRestrictionRequiresDeviceSignals(t *testing.T) {
	code := &Redemption{RestrictionType: 1, Campaign: "welcome", LimitDays: 7}
	assert.ErrorIs(t, validateRedemptionRestriction(code, RedemptionIdentity{BrowserID: "b", IP: "i"}), ErrRedemptionIdentityRequired)
	assert.NoError(t, validateRedemptionRestriction(code, RedemptionIdentity{BrowserID: "b", IP: "i", DeviceFingerprint: "d"}))
	assert.Error(t, validateRedemptionRestriction(&Redemption{RestrictionType: 2}, RedemptionIdentity{}))
}

func TestReserveRedemptionCampaignHonorsConfiguredAccountLimit(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "redemption-limit.db")), &gorm.Config{})
	require.NoError(t, err)
	connection, err := db.DB()
	require.NoError(t, err)
	t.Cleanup(func() { _ = connection.Close() })
	require.NoError(t, db.AutoMigrate(&RedemptionRestriction{}, &RedemptionWhitelist{}))
	code := &Redemption{RestrictionType: 1, Campaign: "limited", LimitDays: 7, AccountLimit: 2, IPLimit: 3, DeviceLimit: 3}
	secret := "limit-test-secret"
	for i := 0; i < 2; i++ {
		identity := RedemptionIdentity{BrowserID: fmt.Sprintf("b-%d", i), IP: fmt.Sprintf("ip-%d", i), DeviceFingerprint: fmt.Sprintf("d-%d", i)}
		require.NoError(t, db.Transaction(func(tx *gorm.DB) error {
			return reserveRedemptionCampaign(tx, code, 50, identity, secret, 2_000_000_000+int64(i))
		}))
	}
	err = db.Transaction(func(tx *gorm.DB) error {
		return reserveRedemptionCampaign(tx, code, 50, RedemptionIdentity{BrowserID: "b-3", IP: "ip-3", DeviceFingerprint: "d-3"}, secret, 2_000_000_010)
	})
	var limit *RedemptionCampaignLimitError
	require.ErrorAs(t, err, &limit)
	assert.True(t, limit.Account)
}

func TestCampaignRedemptionRejectsDuplicateDeviceWithoutConsumingCodeOrQuota(t *testing.T) {
	userID, key := setupRedeemFixture(t, 500)
	require.NoError(t, DB.AutoMigrate(&RedemptionRestriction{}, &RedemptionWhitelist{}, &BotProtectionState{}))
	require.NoError(t, DB.Model(&Redemption{}).Where("name = ?", "redeem-test").Updates(map[string]any{
		"restriction_type": 1, "campaign": "device-rollback-test", "limit_days": 7,
	}).Error)
	secondUser := User{Username: "redeem-second", AffCode: "redeem-second", Status: common.UserStatusEnabled}
	require.NoError(t, DB.Create(&secondUser).Error)
	secondCode := Redemption{Name: "redeem-second", Key: "10000000000000000000000000000002", Status: common.RedemptionCodeStatusEnabled, Quota: 500, RestrictionType: 1, Campaign: "device-rollback-test", LimitDays: 7}
	require.NoError(t, DB.Create(&secondCode).Error)
	t.Cleanup(func() {
		require.NoError(t, DB.Session(&gorm.Session{AllowGlobalUpdate: true}).Delete(&RedemptionRestriction{}).Error)
	})

	quota, err := RedeemWithIdentity(key, userID, RedemptionIdentity{BrowserID: "browser-a", IP: "ip-a", DeviceFingerprint: "same-device"})
	require.NoError(t, err)
	assert.Equal(t, 500, quota)
	_, err = DeleteInvalidRedemptions()
	require.NoError(t, err)
	_, err = RedeemWithIdentity(secondCode.Key, secondUser.Id, RedemptionIdentity{BrowserID: "browser-b", IP: "ip-b", DeviceFingerprint: "same-device"})
	assert.ErrorIs(t, err, ErrRedemptionCampaignLimit)
	require.NoError(t, DB.First(&secondUser, secondUser.Id).Error)
	assert.Zero(t, secondUser.Quota)
	require.NoError(t, DB.First(&secondCode, secondCode.Id).Error)
	assert.Equal(t, common.RedemptionCodeStatusEnabled, secondCode.Status)
	assert.Zero(t, secondCode.UsedUserId)
}

func TestReserveRedemptionCampaignResetsCountAfterExpiry(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "cycle.db")), &gorm.Config{})
	require.NoError(t, err)
	connection, err := db.DB()
	require.NoError(t, err)
	t.Cleanup(func() { _ = connection.Close() })
	require.NoError(t, db.AutoMigrate(&RedemptionRestriction{}, &RedemptionWhitelist{}))
	code := &Redemption{RestrictionType: 1, Campaign: "cycle", LimitDays: 1, AccountLimit: 2, IPLimit: 2, DeviceLimit: 2}
	identity := RedemptionIdentity{BrowserID: "b", IP: "i", DeviceFingerprint: "d"}
	for _, now := range []int64{1000, 1001, 90000, 90001} {
		require.NoError(t, db.Transaction(func(tx *gorm.DB) error {
			return reserveRedemptionCampaign(tx, code, 1, identity, "secret", now)
		}))
	}
	err = db.Transaction(func(tx *gorm.DB) error { return reserveRedemptionCampaign(tx, code, 1, identity, "secret", 90002) })
	assert.ErrorIs(t, err, ErrRedemptionCampaignLimit)
}
