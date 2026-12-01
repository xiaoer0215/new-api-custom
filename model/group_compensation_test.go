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

func setupCompensationDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "compensation.db")+"?_pragma=busy_timeout(30000)&_txlock=immediate"), &gorm.Config{})
	require.NoError(t, err)
	conn, err := db.DB()
	require.NoError(t, err)
	oldDB, oldRedis := DB, common.RedisEnabled
	DB, common.RedisEnabled = db, false
	t.Cleanup(func() { DB, common.RedisEnabled = oldDB, oldRedis; _ = conn.Close() })
	require.NoError(t, db.AutoMigrate(&User{}, &Token{}, &GroupCompensation{}, &GroupCompensationLease{}, &CompensationReceipt{}))
	require.NoError(t, db.Create(&User{Id: 1, Username: "beneficiary", AffCode: "beneficiary", Role: common.RoleCommonUser, Status: common.UserStatusEnabled, Quota: 100}).Error)
	return db
}

func TestGroupCompensationLimitsExpiryAndRenewal(t *testing.T) {
	db := setupCompensationDB(t)
	now := common.GetTimestamp()
	g := GroupCompensation{UserID: 1, TargetGroup: "bundle", Ratio: 0.01, ExpiresAt: now + 3600, RPM: 2, Concurrency: 1, BatchID: "first"}
	require.NoError(t, GrantGroupCompensation(&g, common.RoleAdminUser))
	grants, err := ActiveGroupCompensations(1)
	require.NoError(t, err)
	require.Len(t, grants, 1)
	id := grants[0].ID
	got, lease, err := acquireGroupCompensation(id, now)
	require.NoError(t, err)
	require.NotNil(t, got)
	assert.Equal(t, 0.01, got.Ratio)
	_, _, err = acquireGroupCompensation(id, now)
	assert.ErrorIs(t, err, ErrCompensationLimit)
	require.NoError(t, db.Where("id = ?", lease).Delete(&GroupCompensationLease{}).Error)
	_, lease, err = acquireGroupCompensation(id, now)
	require.NoError(t, err)
	require.NoError(t, db.Where("id = ?", lease).Delete(&GroupCompensationLease{}).Error)
	_, _, err = acquireGroupCompensation(id, now)
	assert.ErrorIs(t, err, ErrCompensationLimit)
	_, _, err = acquireGroupCompensation(id, now+60)
	require.NoError(t, err)
	got, lease, err = acquireGroupCompensation(id, g.ExpiresAt)
	require.NoError(t, err)
	assert.Nil(t, got)
	assert.Empty(t, lease)
	renewed := GroupCompensation{UserID: 1, TargetGroup: "bundle", Ratio: 0.02, ExpiresAt: now + 7200, RPM: 3, Concurrency: 2, BatchID: "second"}
	require.NoError(t, GrantGroupCompensation(&renewed, common.RoleAdminUser))
	grants, err = ActiveGroupCompensations(1)
	require.NoError(t, err)
	require.Len(t, grants, 1)
	assert.Equal(t, id, grants[0].ID)
	assert.Equal(t, 0.02, grants[0].Ratio)
}

func TestGroupCompensationRequestReusesAdmissionAndReleasesSlots(t *testing.T) {
	db := setupCompensationDB(t)
	g := GroupCompensation{UserID: 1, TargetGroup: "bundle", Ratio: 0.01, ExpiresAt: common.GetTimestamp() + 3600, RPM: 1, Concurrency: 1}
	require.NoError(t, GrantGroupCompensation(&g, common.RoleAdminUser))
	grants, err := ActiveGroupCompensations(1)
	require.NoError(t, err)
	state := NewGroupCompensationRequest(grants)
	require.NoError(t, state.Admit("bundle"))
	require.NoError(t, state.Admit("bundle"))
	require.NoError(t, state.Admit("other"))
	assert.Nil(t, state.ForGroup("other"))
	require.NoError(t, db.Model(&GroupCompensation{}).Where("id = ?", grants[0].ID).Update("expires_at", common.GetTimestamp()-1).Error)
	assert.Equal(t, 0.01, state.ForGroup("bundle").Ratio)
	state.Close()
	var count int64
	require.NoError(t, db.Model(&GroupCompensationLease{}).Count(&count).Error)
	assert.Zero(t, count)
	active, err := ActiveGroupCompensations(1)
	require.NoError(t, err)
	assert.Empty(t, active)
}

func TestCompensationCreditsAreAtomicAndNeverDoubleGranted(t *testing.T) {
	db := setupCompensationDB(t)
	require.NoError(t, GrantCompensationCredits(1, common.RoleAdminUser, 50, "incident-1"))
	assert.Error(t, GrantCompensationCredits(1, common.RoleAdminUser, 50, "incident-1"))
	assert.Error(t, GrantCompensationCredits(1, common.RoleAdminUser, common.MaxWalletQuota, "too-large"))
	var user User
	require.NoError(t, db.First(&user, 1).Error)
	assert.Equal(t, 150, user.Quota)
	receipts, err := RecentCompensationReceipts(1)
	require.NoError(t, err)
	require.Len(t, receipts, 1)
	assert.Equal(t, 50, receipts[0].Quota)
}

func TestClaimedCompensationTokenUsesRouteUntilCompensationEnds(t *testing.T) {
	db := setupCompensationDB(t)
	grant := GroupCompensation{UserID: 1, TargetGroup: "service-recovery", SystemGroup: "bundle", Reason: "regional outage", Ratio: 0.01, ExpiresAt: common.GetTimestamp() + 3600}
	require.NoError(t, GrantGroupCompensation(&grant, common.RoleRootUser))
	token := &Token{Name: "recovery-credit", Key: "compensation-key", Status: common.TokenStatusEnabled}
	require.NoError(t, ClaimGroupCompensationToken(1, grant.ID, token))
	assert.Equal(t, "service-recovery", token.Group)
	assert.True(t, token.UnlimitedQuota)
	active, err := ActiveGroupCompensationByRoute(1, token.Group)
	require.NoError(t, err)
	assert.Equal(t, "bundle", active.SystemGroup)
	require.NoError(t, EndGroupCompensation(grant.ID, common.GetTimestamp()))
	_, err = ActiveGroupCompensationByRoute(1, token.Group)
	assert.ErrorIs(t, err, gorm.ErrRecordNotFound)
	stored, err := GetTokenById(token.Id)
	require.NoError(t, err)
	assert.Equal(t, common.TokenStatusDisabled, stored.Status)
	activeGrants := []GroupCompensation{}
	require.NoError(t, db.Where("user_id = ? AND expires_at > ?", 1, common.GetTimestamp()).Find(&activeGrants).Error)
	assert.Empty(t, activeGrants)
}

func TestAdminCanClaimGrantedCompensationToken(t *testing.T) {
	db := setupCompensationDB(t)
	require.NoError(t, db.Model(&User{}).Where("id = ?", 1).Update("role", common.RoleAdminUser).Error)
	grant := GroupCompensation{UserID: 1, TargetGroup: "admin-recovery", SystemGroup: "bundle", Ratio: 0.01, ExpiresAt: common.GetTimestamp() + 3600}
	require.NoError(t, GrantGroupCompensation(&grant, common.RoleRootUser))
	token := &Token{Name: "admin-recovery", Key: "admin-recovery-key", Status: common.TokenStatusEnabled}
	require.NoError(t, ClaimGroupCompensationToken(1, grant.ID, token))
	assert.Equal(t, "admin-recovery", token.Group)
	assert.Equal(t, common.TokenStatusEnabled, token.Status)
}
