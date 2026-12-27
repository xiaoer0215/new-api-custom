package model

import (
	"context"
	"testing"
	"time"

	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func usageLedgerDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	conn, err := db.DB()
	require.NoError(t, err)
	conn.SetMaxOpenConns(1)
	oldDB, oldLogDB := DB, LOG_DB
	DB, LOG_DB = db, db
	t.Cleanup(func() {
		DB, LOG_DB = oldDB, oldLogDB
		require.NoError(t, conn.Close())
	})
	require.NoError(t, db.AutoMigrate(&Log{}, &Sub2APIUsageCheckpoint{}, &Sub2APIUsageGroupCheckpoint{}, &Sub2APIUsageCostBatch{}, &Sub2APIUsageUnallocatedInterval{}, &OpenAIUsageCheckpoint{}, &OpenAIUsageUnallocatedInterval{}))
	return db
}

func TestReconcileOpenAIUsageDelayedBillDoesNotMoveToNextCall(t *testing.T) {
	db := usageLedgerDB(t)
	ctx := context.Background()
	sample := func(at int64, amount float64) bool {
		t.Helper()
		matched, err := ReconcileOpenAIUsage(ctx, 11, at, "2026-12", amount)
		require.NoError(t, err)
		return matched
	}
	require.False(t, sample(100, 1))
	require.NoError(t, db.Create(&Log{ChannelId: 11, Type: LogTypeConsume, RequestId: "A"}).Error)
	assert.False(t, sample(101, 1))
	require.NoError(t, db.Create(&Log{ChannelId: 11, Type: LogTypeConsume, RequestId: "B"}).Error)
	assert.False(t, sample(102, 1.05))
	assert.False(t, sample(103, 1.07))
	assert.False(t, sample(110, 1.07))
	require.NoError(t, db.Create(&Log{ChannelId: 11, Type: LogTypeConsume, RequestId: "C"}).Error)
	assert.True(t, sample(111, 1.11))
	var calls []Log
	require.NoError(t, db.Order("id asc").Find(&calls).Error)
	require.Len(t, calls, 3)
	for i := range calls[:2] {
		cost, _ := ResolveMarginUpstreamCost(&calls[i], nil)
		assert.Nil(t, cost)
	}
	cost, _ := ResolveMarginUpstreamCost(&calls[2], nil)
	require.NotNil(t, cost)
	assert.InDelta(t, 0.04, *cost, 1e-12)
}

func TestReconcileOpenAIUsageLateLogCannotClaimNewerBill(t *testing.T) {
	db := usageLedgerDB(t)
	ctx := context.Background()
	start := time.Date(2026, 12, 26, 0, 0, 0, 0, time.UTC).Unix()
	sample := func(offset int64, total float64) bool {
		t.Helper()
		matched, err := ReconcileOpenAIUsage(ctx, 11, start+offset, "2026-12", total)
		require.NoError(t, err)
		return matched
	}
	require.False(t, sample(0, 2))
	require.False(t, sample(2, 2.05))
	require.NoError(t, db.Create(&Log{ChannelId: 11, Type: LogTypeConsume, CreatedAt: start + 1}).Error)
	assert.False(t, sample(3, 2.05))
	assert.False(t, sample(5, 2.12))
	var late Log
	require.NoError(t, db.First(&late).Error)
	cost, _ := ResolveMarginUpstreamCost(&late, nil)
	assert.Nil(t, cost, "a new $0.07 bill cannot be charged to the old log")
	require.False(t, sample(11, 2.12))
	require.NoError(t, db.Create(&Log{ChannelId: 11, Type: LogTypeConsume, CreatedAt: start + 12}).Error)
	require.True(t, sample(13, 2.15))
	var last Log
	require.NoError(t, db.Last(&last).Error)
	cost, _ = ResolveMarginUpstreamCost(&last, nil)
	require.NotNil(t, cost)
	assert.InDelta(t, 0.03, *cost, 1e-12)
}

func TestReconcileOpenAIUsageKeepsSinglePendingLog(t *testing.T) {
	db := usageLedgerDB(t)
	ctx := context.Background()
	_, err := ReconcileOpenAIUsage(ctx, 11, 100, "2026-12", 2)
	require.NoError(t, err)
	require.NoError(t, db.Create(&Log{ChannelId: 11, Type: LogTypeConsume}).Error)
	for _, amount := range []float64{2, 1.5, 2} {
		matched, err := ReconcileOpenAIUsage(ctx, 11, 101, "2026-12", amount)
		require.NoError(t, err)
		assert.False(t, matched)
	}
	matched, err := ReconcileOpenAIUsage(ctx, 11, 102, "2026-12", 2.05)
	require.NoError(t, err)
	assert.True(t, matched)
	var call Log
	require.NoError(t, db.First(&call).Error)
	cost, _ := ResolveMarginUpstreamCost(&call, nil)
	require.NotNil(t, cost)
	assert.InDelta(t, 0.05, *cost, 1e-12)
}

func TestReconcileOpenAIUsagePersistsUnallocatedMultiplePendingDeltaIdempotently(t *testing.T) {
	db := usageLedgerDB(t)
	ctx := context.Background()
	start := time.Date(2026, 12, 26, 0, 0, 0, 0, time.UTC).Unix()
	require.False(t, func() bool {
		matched, err := ReconcileOpenAIUsage(ctx, 11, start+10, "2026-12", 2)
		require.NoError(t, err)
		return matched
	}())
	require.NoError(t, db.Create(&[]Log{
		{ChannelId: 11, Type: LogTypeConsume, CreatedAt: start + 11},
		{ChannelId: 11, Type: LogTypeConsume, CreatedAt: start + 12},
	}).Error)
	matched, err := ReconcileOpenAIUsage(ctx, 11, start+20, "2026-12", 2.5)
	require.NoError(t, err)
	assert.False(t, matched)
	var intervals []OpenAIUsageUnallocatedInterval
	require.NoError(t, db.Find(&intervals).Error)
	require.Len(t, intervals, 1)
	assert.Equal(t, "multiple_pending_calls", intervals[0].Reason)
	require.NotNil(t, intervals[0].Amount)
	assert.InDelta(t, 0.5, *intervals[0].Amount, 1e-12)
	assert.Equal(t, 2, intervals[0].Calls)
	matched, err = ReconcileOpenAIUsage(ctx, 11, start+20, "2026-12", 2.5)
	require.NoError(t, err)
	assert.False(t, matched)
	require.NoError(t, db.Find(&intervals).Error)
	assert.Len(t, intervals, 1)
	matched, err = ReconcileOpenAIUsage(ctx, 11, start+21, "2026-12", 2.7)
	require.NoError(t, err)
	assert.False(t, matched)
	require.NoError(t, db.Order("id").Find(&intervals).Error)
	require.Len(t, intervals, 2)
	assert.Equal(t, "ambiguous_billing_window", intervals[1].Reason)
	require.NotNil(t, intervals[1].Amount)
	assert.InDelta(t, 0.2, *intervals[1].Amount, 1e-12)
	var calls []Log
	require.NoError(t, db.Find(&calls).Error)
	for i := range calls {
		cost, _ := ResolveMarginUpstreamCost(&calls[i], nil)
		assert.Nil(t, cost, "an aggregate must not be assigned to a single call")
	}
}

func TestReconcileOpenAIUsageRecordsBaselineHistoryAsUnallocated(t *testing.T) {
	db := usageLedgerDB(t)
	ctx := context.Background()
	start := time.Date(2026, 12, 26, 0, 0, 0, 0, time.UTC).Unix()
	require.NoError(t, db.Create(&Log{ChannelId: 11, Type: LogTypeConsume, CreatedAt: start + 1}).Error)
	matched, err := ReconcileOpenAIUsage(ctx, 11, start+10, "2026-12", 2)
	require.NoError(t, err)
	assert.False(t, matched)
	var intervals []OpenAIUsageUnallocatedInterval
	require.NoError(t, db.Find(&intervals).Error)
	require.Len(t, intervals, 1)
	assert.Equal(t, "baseline_unattributed_history", intervals[0].Reason)
	assert.Equal(t, 1, intervals[0].Calls)
	assert.Nil(t, intervals[0].Amount, "monthly cumulative usage is not a call-level bill")
	matched, err = ReconcileOpenAIUsage(ctx, 11, start+10, "2026-12", 2)
	require.NoError(t, err)
	assert.False(t, matched)
	require.NoError(t, db.Find(&intervals).Error)
	assert.Len(t, intervals, 1)
}

func TestReconcileSub2APIUsageDailySkewRecoversWithoutSkippingLogs(t *testing.T) {
	for _, firstCount := range []int64{1, 3} {
		t.Run(map[int64]string{1: "upstream behind", 3: "logs behind"}[firstCount], func(t *testing.T) {
			db := usageLedgerDB(t)
			ctx := context.Background()
			day := "2026-12-26"
			now := time.Date(2026, 12, 26, 0, 1, 0, 0, time.UTC).Unix()
			sample := func(at, count int64, amount float64) bool {
				t.Helper()
				matched, err := ReconcileSub2APIUsage(ctx, 27, now+at, day, count, amount)
				require.NoError(t, err)
				return matched
			}
			log := func() {
				t.Helper()
				require.NoError(t, db.Create(&Log{ChannelId: 27, Type: LogTypeConsume, CreatedAt: now}).Error)
			}
			log()
			log()
			assert.False(t, sample(1, firstCount, float64(firstCount)/10))
			n := max(int64(2), firstCount)
			if n == 3 {
				log()
			}
			assert.False(t, sample(2, n, 0.3))
			assert.False(t, sample(3, n, 0.3))
			var batches []Sub2APIUsageCostBatch
			require.NoError(t, db.Find(&batches).Error)
			require.Len(t, batches, 1)
			assert.EqualValues(t, n, batches[0].Calls)
			assert.InDelta(t, 0.3, batches[0].Cost, 1e-12)
			log()
			assert.True(t, sample(4, n+1, 0.6))
			var last Log
			require.NoError(t, db.Last(&last).Error)
			cost, _ := ResolveMarginUpstreamCost(&last, nil)
			require.NotNil(t, cost)
			assert.InDelta(t, 0.3, *cost, 1e-12)
		})
	}
}

func TestReconcileSub2APIUsageDoesNotInventZeroFromIncompleteDelta(t *testing.T) {
	db := usageLedgerDB(t)
	ctx := context.Background()
	start := time.Date(2026, 12, 26, 0, 0, 0, 0, time.UTC).Unix()
	_, err := ReconcileSub2APIUsage(ctx, 27, start+100, "2026-12-26", 0, 0)
	require.NoError(t, err)
	require.NoError(t, db.Create(&[]Log{
		{Type: LogTypeConsume, CreatedAt: start + 101, ChannelId: 27, Other: `{"admin_info":{"upstream_cost_usd":0.1}}`},
		{Type: LogTypeConsume, CreatedAt: start + 101, ChannelId: 27},
	}).Error)
	matched, err := ReconcileSub2APIUsage(ctx, 27, start+101, "2026-12-26", 2, 0.1)
	require.NoError(t, err)
	assert.False(t, matched)
	var last Log
	require.NoError(t, db.Last(&last).Error)
	cost, _ := ResolveMarginUpstreamCost(&last, nil)
	require.Nil(t, cost)
	matched, err = ReconcileSub2APIUsage(ctx, 27, start+102, "2026-12-26", 2, 0.12)
	require.NoError(t, err)
	assert.True(t, matched)
	require.NoError(t, db.Last(&last).Error)
	cost, _ = ResolveMarginUpstreamCost(&last, nil)
	require.NotNil(t, cost)
	assert.InDelta(t, 0.02, *cost, 1e-12)
}

func TestReconcileSub2APIUsageFirstBatchBeforeLogs(t *testing.T) {
	db := usageLedgerDB(t)
	ctx := context.Background()
	start := time.Date(2026, 12, 26, 0, 0, 0, 0, time.UTC).Unix()
	day := "2026-12-26"
	_, err := ReconcileSub2APIUsage(ctx, 27, start+3, day, 2, 0.22)
	require.NoError(t, err)
	require.NoError(t, db.Create(&[]Log{
		{ChannelId: 27, Type: LogTypeConsume, CreatedAt: start + 1},
		{ChannelId: 27, Type: LogTypeConsume, CreatedAt: start + 2},
	}).Error)
	_, err = ReconcileSub2APIUsage(ctx, 27, start+4, day, 2, 0.22)
	require.NoError(t, err)
	var batches []Sub2APIUsageCostBatch
	require.NoError(t, db.Find(&batches).Error)
	require.Len(t, batches, 1)
	assert.Equal(t, 2, batches[0].Calls)
	assert.InDelta(t, 0.22, batches[0].Cost, 1e-12)

	require.NoError(t, db.Create(&Log{ChannelId: 27, Type: LogTypeConsume, CreatedAt: start + 5}).Error)
	matched, err := ReconcileSub2APIUsage(ctx, 27, start+6, day, 3, 0.25)
	require.NoError(t, err)
	require.True(t, matched)
	var last Log
	require.NoError(t, db.Last(&last).Error)
	cost, _ := ResolveMarginUpstreamCost(&last, nil)
	require.NotNil(t, cost)
	assert.InDelta(t, 0.03, *cost, 1e-12)
}

func TestReconcileSub2APIUsageDoesNotAssignPreexistingUsageToNewLogs(t *testing.T) {
	db := usageLedgerDB(t)
	ctx := context.Background()
	start := time.Date(2026, 12, 26, 0, 0, 0, 0, time.UTC).Unix()
	day := "2026-12-26"
	_, err := ReconcileSub2APIUsage(ctx, 27, start, day, 2, 0.22)
	require.NoError(t, err)
	require.NoError(t, db.Create(&[]Log{
		{ChannelId: 27, Type: LogTypeConsume, CreatedAt: start + 1},
		{ChannelId: 27, Type: LogTypeConsume, CreatedAt: start + 2},
	}).Error)
	_, err = ReconcileSub2APIUsage(ctx, 27, start+3, day, 2, 0.22)
	require.NoError(t, err)
	var batches []Sub2APIUsageCostBatch
	require.NoError(t, db.Find(&batches).Error)
	assert.Empty(t, batches)
	_, err = ReconcileSub2APIUsage(ctx, 27, start+4, day, 4, 0.25)
	require.NoError(t, err)
	require.NoError(t, db.Find(&batches).Error)
	require.Len(t, batches, 1)
	assert.InDelta(t, 0.03, batches[0].Cost, 1e-12)
}

func TestReconcileSub2APIUsageLateChannelTestBill(t *testing.T) {
	db := usageLedgerDB(t)
	ctx := context.Background()
	start := time.Date(2026, 12, 26, 0, 0, 0, 0, time.UTC).Unix()
	day := "2026-12-26"
	_, err := ReconcileSub2APIUsage(ctx, 27, start, day, 0, 0)
	require.NoError(t, err)
	require.NoError(t, db.Create(&Log{ChannelId: 27, Type: LogTypeConsume, CreatedAt: start + 1, Other: `{"channel_test":true}`}).Error)
	_, err = ReconcileSub2APIUsage(ctx, 27, start+2, day, 1, 0)
	require.NoError(t, err)
	_, err = ReconcileSub2APIUsage(ctx, 27, start+3, day, 1, 0.25)
	require.NoError(t, err)
	require.NoError(t, db.Create(&Log{ChannelId: 27, Type: LogTypeConsume, CreatedAt: start + 4}).Error)
	matched, err := ReconcileSub2APIUsage(ctx, 27, start+5, day, 2, 0.28)
	require.NoError(t, err)
	require.True(t, matched)
	var last Log
	require.NoError(t, db.Last(&last).Error)
	cost, _ := ResolveMarginUpstreamCost(&last, nil)
	require.NotNil(t, cost)
	assert.InDelta(t, 0.03, *cost, 1e-12, "a late test bill must not be added to user cost")
	var intervals []Sub2APIUsageUnallocatedInterval
	require.NoError(t, db.Find(&intervals).Error)
	require.Len(t, intervals, 1)
	assert.Equal(t, "channel_test", intervals[0].Reason)
	assert.True(t, intervals[0].CostKnown)
	assert.InDelta(t, 0.25, intervals[0].Cost, 1e-12)
}

func TestReconcileSub2APIUsageLateLogFromPreviousDay(t *testing.T) {
	db := usageLedgerDB(t)
	ctx := context.Background()
	start := time.Date(2026, 12, 26, 0, 0, 0, 0, time.UTC).Unix()
	day := "2026-12-26"
	_, err := ReconcileSub2APIUsage(ctx, 27, start, day, 0, 0)
	require.NoError(t, err)
	require.NoError(t, db.Create(&Log{ChannelId: 27, Type: LogTypeConsume, CreatedAt: start - 1}).Error)
	matched, err := ReconcileSub2APIUsage(ctx, 27, start+2, day, 1, 0.25)
	require.NoError(t, err)
	assert.False(t, matched, "yesterday's delayed log cannot take today's cost")
	require.NoError(t, db.Create(&Log{ChannelId: 27, Type: LogTypeConsume, CreatedAt: start + 1}).Error)
	matched, err = ReconcileSub2APIUsage(ctx, 27, start+3, day, 1, 0.25)
	require.NoError(t, err)
	assert.True(t, matched, "today's first log must be able to claim its cost")
}
