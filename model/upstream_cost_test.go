package model

import (
	"context"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestResolveMarginUpstreamCostReadsAdminUSDField(t *testing.T) {
	log := &Log{Other: `{"admin_info":{"upstream_cost_usd":0.000102}}`}

	cost, source := ResolveMarginUpstreamCost(log, nil)
	require.NotNil(t, cost)
	assert.InDelta(t, 0.000102, *cost, 1e-12)
	assert.Equal(t, "bill", source)
}

func TestReconcileSub2APIUsageOnlyAttachesUnambiguousSingleRequestDelta(t *testing.T) {
	db := usageLedgerDB(t)
	ctx := context.Background()
	period := time.Date(2026, 12, 25, 0, 0, 0, 0, time.UTC).Format("2006-01-02")

	start := time.Date(2026, 12, 25, 0, 0, 0, 0, time.UTC).Unix()
	_, err := ReconcileSub2APIUsage(ctx, 11, start+100, period, 20, 1.25)
	require.NoError(t, err)
	log := Log{ChannelId: 11, Type: LogTypeConsume, CreatedAt: start + 101, RequestId: "single"}
	require.NoError(t, db.Create(&log).Error)

	matched, err := ReconcileSub2APIUsage(ctx, 11, start+160, period, 21, 1.250102)
	require.NoError(t, err)
	require.True(t, matched)
	require.NoError(t, db.First(&log, log.Id).Error)
	var other map[string]any
	require.NoError(t, common.UnmarshalJsonStr(log.Other, &other))
	admin, ok := other["admin_info"].(map[string]any)
	require.True(t, ok)
	assert.InDelta(t, 0.000102, admin["upstream_cost_usd"], 1e-12)
	assert.Equal(t, "delta", admin["upstream_cost_source"])
	cost, source := ResolveMarginUpstreamCost(&log, nil)
	require.NotNil(t, cost)
	assert.InDelta(t, 0.000102, *cost, 1e-12)
	assert.Equal(t, "delta", source)
}

func TestReconcileSub2APIUsageLeavesAmbiguousCallsUnknown(t *testing.T) {
	db := usageLedgerDB(t)
	ctx := context.Background()
	period := "2026-12-25"
	start := time.Date(2026, 12, 25, 0, 0, 0, 0, time.UTC).Unix()
	_, err := ReconcileSub2APIUsage(ctx, 11, start+100, period, 20, 1.25)
	require.NoError(t, err)
	require.NoError(t, db.Create(&[]Log{
		{ChannelId: 11, Type: LogTypeConsume, CreatedAt: start + 101, RequestId: "one"},
		{ChannelId: 11, Type: LogTypeConsume, CreatedAt: start + 101, RequestId: "two"},
	}).Error)

	matched, err := ReconcileSub2APIUsage(ctx, 11, start+160, period, 22, 1.2503)
	require.NoError(t, err)
	assert.False(t, matched)
	var logs []Log
	require.NoError(t, db.Where("channel_id = ?", 11).Order("id asc").Find(&logs).Error)
	require.Len(t, logs, 2)
	for _, log := range logs {
		cost, source := ResolveMarginUpstreamCost(&log, nil)
		assert.Nil(t, cost)
		assert.Equal(t, "unknown", source)
	}
}

func TestReconcileSub2APIUsageAttributesSingleRequestOnFirstDailySample(t *testing.T) {
	db := usageLedgerDB(t)
	ctx := context.Background()
	period := "2026-12-25"
	createdAt := time.Date(2026, 12, 25, 8, 30, 0, 0, time.UTC).Unix()
	log := Log{ChannelId: 11, Type: LogTypeConsume, RequestId: "first-daily-call", CreatedAt: createdAt}
	require.NoError(t, db.Create(&log).Error)

	matched, err := ReconcileSub2APIUsage(ctx, 11, createdAt+60, period, 1, 0.00078592)
	require.NoError(t, err)
	require.True(t, matched)
	require.NoError(t, db.First(&log, log.Id).Error)
	cost, source := ResolveMarginUpstreamCost(&log, nil)
	require.NotNil(t, cost)
	assert.InDelta(t, 0.00078592, *cost, 1e-12)
	assert.Equal(t, "delta", source)
}

func TestReconcileSub2APIUsageWaitsForLogBeforeCreatingFirstDailyBaseline(t *testing.T) {
	db := usageLedgerDB(t)
	ctx := context.Background()
	period := "2026-12-25"
	createdAt := time.Date(2026, 12, 25, 8, 30, 0, 0, time.UTC).Unix()

	matched, err := ReconcileSub2APIUsage(ctx, 11, createdAt, period, 1, 0.000102)
	require.NoError(t, err)
	assert.False(t, matched)
	var checkpoint Sub2APIUsageCheckpoint
	assert.ErrorIs(t, db.First(&checkpoint, "channel_id = ?", 11).Error, gorm.ErrRecordNotFound)

	log := Log{ChannelId: 11, Type: LogTypeConsume, RequestId: "first-daily-call", CreatedAt: createdAt}
	require.NoError(t, db.Create(&log).Error)
	matched, err = ReconcileSub2APIUsage(ctx, 11, createdAt+60, period, 1, 0.000102)
	require.NoError(t, err)
	require.True(t, matched)
	require.NoError(t, db.First(&log, log.Id).Error)
	cost, source := ResolveMarginUpstreamCost(&log, nil)
	require.NotNil(t, cost)
	assert.InDelta(t, 0.000102, *cost, 1e-12)
	assert.Equal(t, "delta", source)
}

func TestReconcileSub2APIUsageKeepsEarlyLogForFirstDailyUsageSample(t *testing.T) {
	db := usageLedgerDB(t)
	ctx := context.Background()
	period := "2026-12-25"
	createdAt := time.Date(2026, 12, 25, 8, 30, 0, 0, time.UTC).Unix()
	log := Log{ChannelId: 11, Type: LogTypeConsume, RequestId: "first-daily-call", CreatedAt: createdAt}
	require.NoError(t, db.Create(&log).Error)

	matched, err := ReconcileSub2APIUsage(ctx, 11, createdAt+30, period, 0, 0)
	require.NoError(t, err)
	assert.False(t, matched)
	var checkpoint Sub2APIUsageCheckpoint
	require.NoError(t, db.First(&checkpoint, "channel_id = ?", 11).Error)
	assert.Zero(t, checkpoint.LastLogID)

	matched, err = ReconcileSub2APIUsage(ctx, 11, createdAt+60, period, 1, 0.000102)
	require.NoError(t, err)
	require.True(t, matched)
	require.NoError(t, db.First(&log, log.Id).Error)
	cost, _ := ResolveMarginUpstreamCost(&log, nil)
	require.NotNil(t, cost)
	assert.InDelta(t, 0.000102, *cost, 1e-12)
}

func TestReconcileSub2APIUsageRetriesWhenUpstreamAdvancesBeforeLocalLog(t *testing.T) {
	db := usageLedgerDB(t)
	ctx := context.Background()
	period := "2026-12-25"

	start := time.Date(2026, 12, 25, 0, 0, 0, 0, time.UTC).Unix()
	_, err := ReconcileSub2APIUsage(ctx, 11, start+100, period, 20, 1.25)
	require.NoError(t, err)

	// The upstream aggregate advances before the local consume log commits.
	matched, err := ReconcileSub2APIUsage(ctx, 11, start+160, period, 21, 1.250102)
	require.NoError(t, err)
	assert.False(t, matched)
	var checkpoint Sub2APIUsageCheckpoint
	require.NoError(t, db.First(&checkpoint, "channel_id = ?", 11).Error)
	assert.Equal(t, int64(20), checkpoint.Requests)
	assert.InDelta(t, 1.25, checkpoint.ActualCost, 1e-12)

	require.NoError(t, db.Create(&Log{ChannelId: 11, Type: LogTypeConsume, CreatedAt: start + 101, RequestId: "delayed"}).Error)
	matched, err = ReconcileSub2APIUsage(ctx, 11, start+220, period, 21, 1.250102)
	require.NoError(t, err)
	assert.True(t, matched)
	var log Log
	require.NoError(t, db.Where("request_id = ?", "delayed").First(&log).Error)
	var other map[string]any
	require.NoError(t, common.UnmarshalJsonStr(log.Other, &other))
	admin, ok := other["admin_info"].(map[string]any)
	require.True(t, ok)
	assert.InDelta(t, 0.000102, admin["upstream_cost_usd"], 1e-12)
}

func TestReconcileSub2APIUsageWaitsForCostWhenLogAndRequestArriveFirst(t *testing.T) {
	db := usageLedgerDB(t)
	ctx := context.Background()
	period := "2026-12-25"

	start := time.Date(2026, 12, 25, 0, 0, 0, 0, time.UTC).Unix()
	_, err := ReconcileSub2APIUsage(ctx, 11, start+100, period, 20, 1.25)
	require.NoError(t, err)
	log := Log{ChannelId: 11, Type: LogTypeConsume, CreatedAt: start + 101, RequestId: "delayed-cost"}
	require.NoError(t, db.Create(&log).Error)

	matched, err := ReconcileSub2APIUsage(ctx, 11, start+160, period, 21, 1.25)
	require.NoError(t, err)
	assert.False(t, matched)
	var checkpoint Sub2APIUsageCheckpoint
	require.NoError(t, db.First(&checkpoint, "channel_id = ?", 11).Error)
	assert.Equal(t, int64(20), checkpoint.Requests)

	matched, err = ReconcileSub2APIUsage(ctx, 11, start+220, period, 21, 1.250102)
	require.NoError(t, err)
	assert.True(t, matched)
	require.NoError(t, db.First(&log, log.Id).Error)
	cost, source := ResolveMarginUpstreamCost(&log, nil)
	require.NotNil(t, cost)
	assert.InDelta(t, 0.000102, *cost, 1e-12)
	assert.Equal(t, "delta", source)
}

func TestReconcileOpenAIUsageOnlyAttachesUnambiguousDelta(t *testing.T) {
	db := usageLedgerDB(t)
	ctx := context.Background()
	require.NoError(t, db.Create(&Log{ChannelId: 11, Type: LogTypeConsume, RequestId: "single"}).Error)
	matched, err := ReconcileOpenAIUsage(ctx, 11, 100, "2026-12", 0.100102)
	// First sample establishes a baseline and must not attach to an existing log.
	require.NoError(t, err)
	assert.False(t, matched)
	matched, err = ReconcileOpenAIUsage(ctx, 11, 160, "2026-12", 0.100204)
	require.NoError(t, err)
	assert.False(t, matched, "a log created before the first sample must not be retroactively attributed")

	require.NoError(t, db.Create(&Log{ChannelId: 11, Type: LogTypeConsume, RequestId: "after"}).Error)
	matched, err = ReconcileOpenAIUsage(ctx, 11, 220, "2026-12", 0.100306)
	require.NoError(t, err)
	assert.True(t, matched)
	var logs []Log
	require.NoError(t, db.Where("channel_id = ?", 11).Order("id asc").Find(&logs).Error)
	cost, source := ResolveMarginUpstreamCost(&logs[1], nil)
	require.NotNil(t, cost)
	assert.InDelta(t, 0.000102, *cost, 1e-12)
	assert.Equal(t, "delta", source)
}
