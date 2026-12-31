package model

import (
	"context"
	"errors"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func openDispatchHistoryTestDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "dispatch-history.db")), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(&DispatchHistoryEvent{}))
	sqlDB, err := db.DB()
	require.NoError(t, err)
	t.Cleanup(func() { assert.NoError(t, sqlDB.Close()) })
	return db
}

func TestDispatchHistoryPersistsAcrossWriterRestart(t *testing.T) {
	db := openDispatchHistoryTestDB(t)
	event := DispatchHistoryEvent{
		At: time.Now().Unix(), RequestID: "request-persisted", NodeName: "node-a", Group: "group-a",
		Model: "model-a", ChannelID: 17, Action: "select", Reason: "weighted_draw",
	}
	writer := newDispatchHistoryWriter(db, 8)
	writer.start()
	require.True(t, writer.enqueue(event))
	writer.close()

	restartedWriter := newDispatchHistoryWriter(db, 8)
	restartedWriter.start()
	restartedWriter.close()
	summaries, events, err := readDispatchHistory(context.Background(), db, event.RequestID, time.Now())
	require.NoError(t, err)
	assert.Empty(t, summaries)
	require.Len(t, events, 1)
	event.ID = events[0].ID
	assert.Equal(t, event, events[0])
}

func TestDispatchHistoryWriterBoundsQueueAndPersistsConcurrentEvents(t *testing.T) {
	db := openDispatchHistoryTestDB(t)
	full := newDispatchHistoryWriter(db, 2)
	for i := 0; i < 3; i++ {
		full.enqueue(DispatchHistoryEvent{Action: "select", Reason: "weighted_draw"})
	}
	assert.Len(t, full.queue, 2)
	assert.Equal(t, uint64(1), full.dropped.Load())

	writer := newDispatchHistoryWriter(db, 256)
	writer.start()
	const count = 100
	var group sync.WaitGroup
	group.Add(count)
	for i := 0; i < count; i++ {
		go func(i int) {
			defer group.Done()
			writer.enqueue(DispatchHistoryEvent{
				At: time.Now().Unix(), RequestID: "request-concurrent", ChannelID: i + 1,
				Action: "select", Reason: "weighted_draw",
			})
		}(i)
	}
	group.Wait()
	writer.close()
	_, events, err := readDispatchHistory(context.Background(), db, "request-concurrent", time.Now())
	require.NoError(t, err)
	assert.Len(t, events, count)
}

func TestDispatchHistoryWriterClosesAdmissionBeforeDraining(t *testing.T) {
	db := openDispatchHistoryTestDB(t)
	writer := newDispatchHistoryWriter(db, 256)
	writer.start()
	const count = 100
	start := make(chan struct{})
	var group sync.WaitGroup
	var accepted atomic.Uint64
	group.Add(count)
	for i := 0; i < count; i++ {
		go func(i int) {
			defer group.Done()
			<-start
			if writer.enqueue(DispatchHistoryEvent{
				At: time.Now().Unix(), RequestID: "request-close", ChannelID: i + 1,
				Action: "select", Reason: "weighted_draw",
			}) {
				accepted.Add(1)
			}
		}(i)
	}
	close(start)
	writer.close()
	group.Wait()
	_, events, err := readDispatchHistory(context.Background(), db, "request-close", time.Now())
	require.NoError(t, err)
	assert.Len(t, events, int(accepted.Load()))
}

func TestDispatchHistoryWriterRetriesTransientBatchFailure(t *testing.T) {
	db := openDispatchHistoryTestDB(t)
	var failOnce atomic.Bool
	failOnce.Store(true)
	callbackName := "dispatch_history_transient_failure_test"
	require.NoError(t, db.Callback().Create().Before("gorm:create").Register(callbackName, func(tx *gorm.DB) {
		if failOnce.CompareAndSwap(true, false) {
			tx.AddError(errors.New("temporary write failure"))
		}
	}))
	t.Cleanup(func() { assert.NoError(t, db.Callback().Create().Remove(callbackName)) })

	writer := newDispatchHistoryWriter(db, 4)
	writer.start()
	require.True(t, writer.enqueue(DispatchHistoryEvent{
		At: time.Now().Unix(), RequestID: "request-retry", ChannelID: 19, Action: "finish", Reason: "success",
	}))
	writer.close()
	_, events, err := readDispatchHistory(context.Background(), db, "request-retry", time.Now())
	require.NoError(t, err)
	assert.Len(t, events, 1)
}

func TestDispatchHistoryRetentionRemovesOnlyExpiredEvents(t *testing.T) {
	db := openDispatchHistoryTestDB(t)
	now := time.Now()
	rows := []DispatchHistoryEvent{
		{At: now.Add(-31 * 24 * time.Hour).Unix(), RequestID: "old", ChannelID: 1, Action: "finish", Reason: "success"},
		{At: now.Add(-29 * 24 * time.Hour).Unix(), RequestID: "recent", ChannelID: 2, Action: "finish", Reason: "success"},
	}
	require.NoError(t, db.Create(&rows).Error)
	require.NoError(t, deleteExpiredDispatchHistory(context.Background(), db, now))
	var persisted []DispatchHistoryEvent
	require.NoError(t, db.Order("id").Find(&persisted).Error)
	require.Len(t, persisted, 1)
	assert.Equal(t, "recent", persisted[0].RequestID)
}

func TestDispatchHistoryPersistsOnlyBoundedHighValueTrace(t *testing.T) {
	got, ok := dispatchHistoryEventFromTrace(DispatchEvent{
		At: 123, RequestID: "request-a", Group: "group-a", Model: "model-a", ChannelID: 7,
		Action: "select", Reason: "unknown-user-reason\n",
	})
	require.True(t, ok)
	assert.Equal(t, "other", got.Reason)
	assert.NotContains(t, got.RequestID, "\n")
	assert.Equal(t, "request-a", got.RequestID)
	assert.Equal(t, 7, got.ChannelID)
	_, ok = dispatchHistoryEventFromTrace(DispatchEvent{Action: "skip", Reason: "unsupported"})
	assert.True(t, ok)
	_, ok = dispatchHistoryEventFromTrace(DispatchEvent{Action: "unknown-action", Reason: "unsupported"})
	assert.False(t, ok)
	long, ok := dispatchHistoryEventFromTrace(DispatchEvent{
		Action: "finish", Reason: "success", Model: strings.Repeat("界", 300),
	})
	require.True(t, ok)
	assert.Len(t, []rune(long.Model), 200)
}

func TestDispatchHistoryGatewayRejectionFiltersAndLegacyRows(t *testing.T) {
	db := openDispatchHistoryTestDB(t)
	now := time.Unix(1780224000, 0).UTC().Truncate(time.Hour)
	rejection := DispatchDetails{HTTPStatus: 503, Stage: "performance"}
	require.NoError(t, db.Create([]DispatchHistoryEvent{
		{At: now.Unix() - 10, Group: "A", RequestID: "pre-admission", Action: "reject", Reason: "system_cpu_overloaded", DispatchDetails: rejection},
		{At: now.Unix() - 3601, Group: "A", RequestID: "post-admission", ChannelID: 5, Action: "reject", Reason: "system_cpu_overloaded", DispatchDetails: rejection},
		{At: now.Unix() - 10, Group: "B", RequestID: "other-group", Action: "reject", Reason: "system_cpu_overloaded", DispatchDetails: rejection},
		{At: now.Unix() - 90000, Group: "A", RequestID: "older", Action: "reject", Reason: "system_cpu_overloaded", DispatchDetails: rejection},
		{At: now.Unix() - 10, Group: "A", ChannelID: 5, Action: "finish", Reason: "failure"},
		{At: now.Unix() - 10, Group: "A", Action: "reject", Reason: "user_rpm"},
		{At: now.Unix() - 10, Group: "A", ChannelID: 5, Action: "reject", Reason: "user_rpm"},
	}).Error)
	filter := DispatchHistoryFilter{Group: "A", Days: 1, RejectionsOnly: true, Reason: "system_cpu_overloaded"}
	result, err := queryDispatchHistory(t.Context(), db, filter, now)
	require.NoError(t, err)
	require.Len(t, result.Rejections, 2)
	assert.Equal(t, uint64(2), result.Rejections[0].Count)
	assert.Equal(t, uint64(1), result.Rejections[1].Count, "legacy trace must not double count")
	require.Len(t, result.Traces, 2)
	assert.Equal(t, "pre-admission", result.Traces[0].RequestID)
	assert.Equal(t, rejection, result.Traces[0].DispatchDetails)
	assert.Equal(t, []DispatchTrendPoint{{At: now.Unix() - 7200, Count: 1}, {At: now.Unix() - 3600, Count: 1}}, result.Trend)
	filter.RequestID = "pre-admission"
	result, err = queryDispatchHistory(t.Context(), db, filter, now)
	require.NoError(t, err)
	require.Len(t, result.Traces, 1)
	assert.Equal(t, 503, result.Traces[0].HTTPStatus)
}

func TestDispatchHistoryIncludesPendingTraceOnce(t *testing.T) {
	db := openDispatchHistoryTestDB(t)
	now := time.Now()
	ms, quota := int64(21), 0
	row := DispatchEvent{At: now.Unix(), RequestID: "before-flush-" + common.GetUUID(), ChannelID: 22, Action: "queue", Reason: "concurrency", DispatchDetails: DispatchDetails{QueueMS: &ms}}
	recordDispatchEvent(row, false)
	saved, ok := dispatchHistoryEventFromTrace(row)
	require.True(t, ok)
	require.NoError(t, db.Create(&saved).Error)
	row.Action, row.Reason, row.DispatchDetails = "settle", "success", DispatchDetails{Quota: &quota}
	recordDispatchEvent(row, false)
	result, err := queryDispatchHistory(t.Context(), db, DispatchHistoryFilter{RequestID: row.RequestID}, now)
	require.NoError(t, err)
	require.Len(t, result.Traces, 2)
	assert.True(t, result.Traces[0].LiveOnly)
	require.NotNil(t, result.Traces[0].Quota)
	assert.Zero(t, *result.Traces[0].Quota)
	assert.False(t, result.Traces[1].LiveOnly)
	require.NotNil(t, result.Traces[1].QueueMS)
	assert.Equal(t, ms, *result.Traces[1].QueueMS)
}

func TestDispatchHistoryReturnsRequestFilteredEventsAndPersistentRejectionCounts(t *testing.T) {
	db := openDispatchHistoryTestDB(t)
	now := time.Now().Unix()
	require.NoError(t, db.Create([]DispatchHistoryEvent{
		{At: now, RequestID: "request-a", ChannelID: 1, Action: "switch", Reason: "retry"},
		{At: now + 1, RequestID: "request-b", ChannelID: 2, Action: "select", Reason: "weighted_draw"},
		{At: now, Action: "reject", Reason: "user_rpm"},
		{At: now + 2, Action: "reject", Reason: "user_rpm"},
	}).Error)
	summaries, events, err := readDispatchHistory(context.Background(), db, "request-a", time.Now())
	require.NoError(t, err)
	require.Len(t, events, 1)
	assert.Equal(t, "request-a", events[0].RequestID)
	require.Len(t, summaries, 1)
	assert.Equal(t, DispatchHistorySummary{Reason: "user_rpm", Count: 2, LastAt: now + 2}, summaries[0])
}
