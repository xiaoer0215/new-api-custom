package model

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestSub2APIUsageGroupKeyNormalizesBaseURLAndSeparatesKeys(t *testing.T) {
	baseA := "HTTPS://Example.COM/api/"
	baseB := "https://example.com/api"
	a := Channel{Key: "secret", BaseURL: &baseA}
	b := Channel{Key: "secret", BaseURL: &baseB}
	c := Channel{Key: "other", BaseURL: &baseB}

	assert.Equal(t, Sub2APIUsageGroupKey(&a), Sub2APIUsageGroupKey(&b))
	assert.NotEqual(t, Sub2APIUsageGroupKey(&a), Sub2APIUsageGroupKey(&c))
	assert.NotContains(t, Sub2APIUsageGroupKey(&a), "secret")
}

func TestReconcileSub2APIUsageGroupStoresOneCrossChannelBatch(t *testing.T) {
	db := usageLedgerDB(t)
	ctx := context.Background()
	start := time.Date(2026, 12, 26, 0, 0, 0, 0, time.UTC).Unix()
	groupKey := "shared-key-fingerprint"
	channelIDs := []int{11, 12}
	_, err := ReconcileSub2APIUsageGroup(ctx, 11, channelIDs, groupKey, start+1, "2026-12-26", 0, 0)
	require.NoError(t, err)
	logs := []Log{
		{ChannelId: 11, Type: LogTypeConsume, CreatedAt: start + 2},
		{ChannelId: 12, Type: LogTypeConsume, CreatedAt: start + 3},
	}
	require.NoError(t, db.Create(&logs).Error)
	matched, err := ReconcileSub2APIUsageGroup(ctx, 11, channelIDs, groupKey, start+5, "2026-12-26", 2, 0.3)
	require.NoError(t, err)
	assert.False(t, matched)

	var batches []Sub2APIUsageCostBatch
	require.NoError(t, db.Find(&batches).Error)
	require.Len(t, batches, 1)
	assert.True(t, batches[0].CrossChannel)
	assert.Equal(t, groupKey, batches[0].GroupKey)
	assert.Equal(t, 2, batches[0].Calls)
	assert.InDelta(t, 0.3, batches[0].Cost, 1e-12)

	found, err := FindSub2APIUsageCostBatchesForLogs(ctx, logs)
	require.NoError(t, err)
	require.Len(t, found, 2)
	assert.Equal(t, batches[0].ID, found[logs[0].Id].ID)
	assert.Equal(t, batches[0].ID, found[logs[1].Id].ID)
	for i := range logs {
		cost, _ := ResolveMarginUpstreamCost(&logs[i], nil)
		assert.Nil(t, cost, "shared-key aggregate must not be split onto an individual call")
	}
}

func TestReconcileSub2APIUsageGroupRebasesStableMismatchAndRecoversFutureCalls(t *testing.T) {
	db := usageLedgerDB(t)
	ctx := context.Background()
	start := time.Date(2026, 12, 26, 0, 0, 0, 0, time.UTC).Unix()
	groupKey := "shared-key-fingerprint"
	channelIDs := []int{11, 12}
	_, err := ReconcileSub2APIUsageGroup(ctx, 11, channelIDs, groupKey, start+1, "2026-12-26", 10, 1)
	require.NoError(t, err)
	old := Log{ChannelId: 11, Type: LogTypeConsume, CreatedAt: start + 2}
	require.NoError(t, db.Create(&old).Error)
	matched, err := ReconcileSub2APIUsageGroup(ctx, 11, channelIDs, groupKey, start+10, "2026-12-26", 12, 1.2)
	require.NoError(t, err)
	assert.False(t, matched)
	matched, err = ReconcileSub2APIUsageGroup(ctx, 11, channelIDs, groupKey, start+70, "2026-12-26", 12, 1.2)
	require.NoError(t, err)
	assert.False(t, matched)

	var interval Sub2APIUsageUnallocatedInterval
	require.NoError(t, db.First(&interval).Error)
	assert.Equal(t, "stable_usage_log_mismatch", interval.Reason)
	assert.Equal(t, old.Id, interval.FirstLogID)
	assert.Equal(t, old.Id, interval.LastLogID)
	assert.EqualValues(t, 2, interval.UpstreamRequests)
	assert.Equal(t, 1, interval.LocalLogs)
	assert.InDelta(t, 0.2, interval.Cost, 1e-12)

	future := Log{ChannelId: 12, Type: LogTypeConsume, CreatedAt: start + 71}
	require.NoError(t, db.Create(&future).Error)
	matched, err = ReconcileSub2APIUsageGroup(ctx, 11, channelIDs, groupKey, start+72, "2026-12-26", 13, 1.3)
	require.NoError(t, err)
	assert.True(t, matched)
	require.NoError(t, db.First(&future, future.Id).Error)
	cost, _ := ResolveMarginUpstreamCost(&future, nil)
	require.NotNil(t, cost)
	assert.InDelta(t, 0.1, *cost, 1e-12)
	require.NoError(t, db.First(&old, old.Id).Error)
	cost, _ = ResolveMarginUpstreamCost(&old, nil)
	assert.Nil(t, cost, "pre-rebase calls remain unknown")
}

func TestReconcileSub2APIUsageGroupMigratesLegacyCheckpointsConservatively(t *testing.T) {
	db := usageLedgerDB(t)
	ctx := context.Background()
	start := time.Date(2026, 12, 26, 0, 0, 0, 0, time.UTC).Unix()
	require.NoError(t, db.Create(&Sub2APIUsageCheckpoint{
		ChannelID: 11, Period: "2026-12-26", Requests: 7, ActualCost: 0.7,
	}).Error)
	logs := []Log{
		{ChannelId: 11, Type: LogTypeConsume, CreatedAt: start + 1},
		{ChannelId: 12, Type: LogTypeConsume, CreatedAt: start + 2},
	}
	require.NoError(t, db.Create(&logs).Error)
	groupKey := "new-shared-group"
	matched, err := ReconcileSub2APIUsageGroup(ctx, 11, []int{11, 12}, groupKey, start+10, "2026-12-26", 9, 0.9)
	require.NoError(t, err)
	assert.False(t, matched)
	var checkpoint Sub2APIUsageGroupCheckpoint
	require.NoError(t, db.First(&checkpoint, "group_key = ?", groupKey).Error)
	assert.Equal(t, 9, int(checkpoint.Requests))
	assert.Equal(t, logs[1].Id, checkpoint.LastLogID)
	assert.Equal(t, "legacy_group_migration", checkpoint.RebaseReason)

	var batches []Sub2APIUsageCostBatch
	require.NoError(t, db.Find(&batches).Error)
	assert.Empty(t, batches, "legacy per-channel totals cannot be replayed as group deltas")
	var intervals []Sub2APIUsageUnallocatedInterval
	require.NoError(t, db.Find(&intervals).Error)
	require.Len(t, intervals, 1)
	assert.Equal(t, "legacy_group_migration", intervals[0].Reason)
	assert.False(t, intervals[0].CostKnown, "the old per-channel checkpoint cannot establish a group cost delta")
}
