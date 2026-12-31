package model

import (
	"context"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func setupAdminBatch(t *testing.T) int {
	t.Helper()
	setupUserUpdateTestState(t)
	require.NoError(t, DB.AutoMigrate(&AdminBatchReceipt{}))
	t.Cleanup(func() { require.NoError(t, DB.Exec("DELETE FROM admin_batch_receipts").Error) })
	user := User{Username: "batch-user", Role: common.RoleCommonUser, ConcurrencyLimit: 5, RateLimitRPM: 6, BlockTopup: true}
	require.NoError(t, DB.Create(&user).Error)
	return user.Id
}

func TestAdminBatchUserLimits(t *testing.T) {
	id := setupAdminBatch(t)
	zero, unblock := 0, false
	change := AdminBatchChange{Action: "limits", Limits: &BatchUserLimits{Concurrency: &zero, BlockTopup: &unblock}}
	assert.False(t, change.Valid(true))
	assert.False(t, (AdminBatchChange{Action: "limits", Limits: &BatchUserLimits{}}).Valid(false))
	batch := common.GetUUID()
	apply := func(revision string) AdminBatchItem {
		return change.Apply(context.Background(), 999, common.RoleAdminUser, id, batch, revision, revision == "")
	}
	p := apply("")
	require.Empty(t, p.Error)
	require.NotNil(t, p.Before)
	assert.Equal(t, 5, *p.Before.Concurrency)
	assert.True(t, *p.Before.BlockTopup)
	assert.Nil(t, p.Before.RPM)
	var user User
	require.NoError(t, DB.First(&user, id).Error)
	assert.True(t, user.BlockTopup)
	require.NoError(t, DB.Model(&user).Update("rate_limit_rpm", 9).Error)
	require.Empty(t, apply(p.Revision).Error)
	require.NoError(t, DB.First(&user, id).Error)
	assert.False(t, user.BlockTopup)
	assert.Zero(t, user.ConcurrencyLimit)
	assert.Equal(t, 9, user.RateLimitRPM)
	assert.True(t, apply(p.Revision).Replay)
	batch = common.GetUUID()
	p = apply("")
	require.NoError(t, DB.Model(&user).Update("concurrency_limit", 8).Error)
	assert.Equal(t, "changed", apply(p.Revision).Error)
	require.NoError(t, DB.First(&user, id).Error)
	assert.Equal(t, 8, user.ConcurrencyLimit)
	require.NoError(t, DB.Model(&user).Update("role", common.RoleAdminUser).Error)
	assert.Equal(t, "forbidden", apply("").Error)
}

func TestAdminBatchSubscriptions(t *testing.T) {
	userID := setupAdminBatch(t)
	plan := SubscriptionPlan{Title: "Standard", Enabled: true, DurationUnit: "day", DurationValue: 3}
	require.NoError(t, DB.Create(&plan).Error)
	defer InvalidateSubscriptionPlanCache(plan.Id)
	run := func(change AdminBatchChange, id int) AdminBatchItem {
		t.Helper()
		batch := common.GetUUID()
		apply := func(rev string) AdminBatchItem {
			return change.Apply(context.Background(), 999, common.RoleRootUser, id, batch, rev, rev == "")
		}
		p := apply("")
		require.Empty(t, p.Error)
		result := apply(p.Revision)
		require.Empty(t, result.Error)
		retry := apply(p.Revision)
		require.Empty(t, retry.Error)
		assert.True(t, retry.Replay)
		assert.Equal(t, result.NewEnd, retry.NewEnd)
		return result
	}
	grant := AdminBatchChange{Action: "grant", PlanID: plan.Id}
	assert.False(t, grant.Valid(false))
	created := run(grant, userID)
	var records []UserSubscription
	require.NoError(t, DB.Where("user_id = ?", userID).Find(&records).Error)
	require.Len(t, records, 1)
	id := records[0].Id
	assert.Equal(t, "duplicate", grant.Apply(context.Background(), 999, common.RoleRootUser, userID, common.GetUUID(), "", true).Error)
	extended := run(AdminBatchChange{Action: "extend", Days: 3}, id)
	assert.Equal(t, created.NewEnd+3*86400, extended.NewEnd)
	require.NoError(t, DB.Model(&records[0]).Update("amount_used", 500).Error)
	reset := run(AdminBatchChange{Action: "reset"}, id)
	assert.Equal(t, extended.NewEnd, reset.NewEnd)
	var record UserSubscription
	require.NoError(t, DB.First(&record, id).Error)
	assert.Zero(t, record.AmountUsed)
	assert.Equal(t, extended.NewEnd, record.EndTime)
	run(AdminBatchChange{Action: "revoke"}, id)
	require.NoError(t, DB.First(&record, id).Error)
	assert.Equal(t, "cancelled", record.Status)
	assert.LessOrEqual(t, record.EndTime, GetDBTimestamp())
}
