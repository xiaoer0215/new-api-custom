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
	assert.False(t, ok)
	long, ok := dispatchHistoryEventFromTrace(DispatchEvent{
		Action: "finish", Reason: "success", Model: strings.Repeat("界", 300),
	})
	require.True(t, ok)
	assert.Len(t, []rune(long.Model), 200)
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
