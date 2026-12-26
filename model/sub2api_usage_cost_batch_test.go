package model

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestReconcileSub2APIUsagePersistsAggregateBatchWithoutSplitting(t *testing.T) {
	db := usageLedgerDB(t)
	ctx := context.Background()
	period := "2026-12-25"
	start := time.Date(2026, 12, 25, 0, 0, 0, 0, time.UTC).Unix()
	_, err := ReconcileSub2APIUsage(ctx, 11, start+100, period, 20, 1.25)
	require.NoError(t, err)
	logs := []Log{
		{ChannelId: 11, Type: LogTypeConsume, CreatedAt: start + 101, RequestId: "one"},
		{ChannelId: 11, Type: LogTypeConsume, CreatedAt: start + 101, RequestId: "two"},
		{ChannelId: 11, Type: LogTypeConsume, CreatedAt: start + 101, RequestId: "three"},
	}
	require.NoError(t, db.Create(&logs).Error)

	matched, err := ReconcileSub2APIUsage(ctx, 11, start+160, period, 23, 1.2503)
	require.NoError(t, err)
	assert.False(t, matched)
	var batches []Sub2APIUsageCostBatch
	require.NoError(t, db.Find(&batches).Error)
	require.Len(t, batches, 1)
	assert.Equal(t, 3, batches[0].Calls)
	assert.Equal(t, logs[0].Id, batches[0].FirstLogID)
	assert.Equal(t, logs[2].Id, batches[0].LastLogID)
	assert.InDelta(t, 0.0003, batches[0].Cost, 1e-12)
	for _, log := range logs {
		cost, source := ResolveMarginUpstreamCost(&log, nil)
		assert.Nil(t, cost, "aggregate batch must not be split onto an individual call")
		assert.Equal(t, "unknown", source)
	}

	found, err := FindSub2APIUsageCostBatchesForLogs(ctx, logs)
	require.NoError(t, err)
	require.Len(t, found, 3)
	assert.Equal(t, batches[0].ID, found[logs[1].Id].ID)
	assert.InDelta(t, 0.0003, found[logs[1].Id].Cost, 1e-12)
}

func TestSub2APIUsageCostBatchDoesNotIncludeUnlistedLogsInIDGap(t *testing.T) {
	db := usageLedgerDB(t)
	batch := Sub2APIUsageCostBatch{ChannelID: 11, Period: "2026-12-25", FirstLogID: 10, LastLogID: 12, Calls: 2, Cost: 0.5, LogIDs: "10,12"}
	require.NoError(t, db.Create(&batch).Error)
	found, err := FindSub2APIUsageCostBatchesForLogs(context.Background(), []Log{
		{Id: 10, ChannelId: 11, Type: LogTypeConsume},
		{Id: 11, ChannelId: 11, Type: LogTypeConsume},
		{Id: 12, ChannelId: 11, Type: LogTypeConsume},
	})
	require.NoError(t, err)
	assert.Contains(t, found, 10)
	assert.NotContains(t, found, 11)
	assert.Contains(t, found, 12)
}

func TestSaveSub2APIUsageCostBatchRejectsMismatchedCallCount(t *testing.T) {
	logs := []Log{{Id: 10, ChannelId: 11, Type: LogTypeConsume}, {Id: 11, ChannelId: 11, Type: LogTypeConsume}}
	err := saveSub2APIUsageCostBatch(context.Background(), 11, "2026-12-25", logs, 3, 0.5, 100)
	assert.Error(t, err)
}
