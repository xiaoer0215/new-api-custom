package model

import (
	"strconv"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestDeletingAccountReleasesIdentityAndRemainingCredits(t *testing.T) {
	truncateTables(t)
	user := User{Username: "released-owner", Email: "owner@example.test", Password: "secret-password", GitHubId: "github-original", Quota: 120, AffQuota: 30, AuthVersion: 1}
	require.NoError(t, DB.Create(&user).Error)
	require.NoError(t, DB.Create(&Token{UserId: user.Id, Key: "release-token"}).Error)
	require.NoError(t, DB.Create(&UserSubscription{UserId: user.Id, Status: "active", AmountTotal: 100}).Error)
	require.NoError(t, DB.Create(&TopUp{UserId: user.Id, TradeNo: "release-pending", Status: common.TopUpStatusPending}).Error)

	require.NoError(t, user.Delete())
	var deleted User
	require.NoError(t, DB.Unscoped().First(&deleted, user.Id).Error)
	assert.True(t, deleted.DeletedAt.Valid)
	assert.True(t, strings.HasSuffix(deleted.Username, strconv.Itoa(user.Id)+"已释放"))
	assert.Empty(t, deleted.Email)
	assert.Empty(t, deleted.GitHubId)
	assert.Zero(t, deleted.Quota)
	assert.Zero(t, deleted.AffQuota)
	var subscription UserSubscription
	require.NoError(t, DB.Where("user_id = ?", user.Id).First(&subscription).Error)
	assert.Equal(t, "cancelled", subscription.Status)
	assert.Zero(t, subscription.AmountTotal)
	var topUp TopUp
	require.NoError(t, DB.Where("user_id = ?", user.Id).First(&topUp).Error)
	assert.Equal(t, common.TopUpStatusFailed, topUp.Status)
	available, err := CheckUserExistOrDeleted("released-owner", "owner@example.test")
	require.NoError(t, err)
	assert.False(t, available)
}

func TestReleaseLegacyDeletedAccountIsIdempotent(t *testing.T) {
	truncateTables(t)
	user := User{Username: "legacy-owner", Email: "legacy@example.test", Password: "secret-password", Quota: 40, AuthVersion: 1}
	require.NoError(t, DB.Create(&user).Error)
	require.NoError(t, DB.Delete(&user).Error)
	require.NoError(t, ReleaseDeletedUser(user.Id))
	require.NoError(t, ReleaseDeletedUser(user.Id))
	var deleted User
	require.NoError(t, DB.Unscoped().First(&deleted, user.Id).Error)
	assert.Equal(t, "", deleted.Email)
	assert.Zero(t, deleted.Quota)
	assert.True(t, strings.HasSuffix(deleted.Username, strconv.Itoa(user.Id)+"已释放"))
}

func TestReleaseMultipleDeletedAccountsKeepsUniqueAffiliateCodes(t *testing.T) {
	truncateTables(t)
	for _, name := range []string{"first-owner", "second-owner"} {
		user := User{Username: name, Email: name + "@example.test", AffCode: name, Quota: 40, AuthVersion: 1}
		require.NoError(t, DB.Create(&user).Error)
		require.NoError(t, DB.Delete(&user).Error)
		require.NoError(t, ReleaseDeletedUser(user.Id))
		var released User
		require.NoError(t, DB.Unscoped().First(&released, user.Id).Error)
		assert.Equal(t, "released-"+strconv.Itoa(user.Id), released.AffCode)
		assert.Empty(t, released.Email)
		assert.Zero(t, released.Quota)
	}
}
