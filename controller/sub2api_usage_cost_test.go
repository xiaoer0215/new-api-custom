package controller

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestActiveUsageRetriesFailedFirstSampleAndStopsAfterMatching(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	conn, err := db.DB()
	require.NoError(t, err)
	conn.SetMaxOpenConns(1)
	oldDB, oldLogDB := model.DB, model.LOG_DB
	model.DB, model.LOG_DB = db, db
	t.Cleanup(func() {
		model.DB, model.LOG_DB = oldDB, oldLogDB
		require.NoError(t, conn.Close())
	})
	require.NoError(t, db.AutoMigrate(&model.Channel{}, &model.Log{}, &model.Sub2APIUsageCheckpoint{}, &model.Sub2APIUsageGroupCheckpoint{}, &model.Sub2APIUsageCostBatch{}, &model.Sub2APIUsageUnallocatedInterval{}, &model.OpenAIUsageCheckpoint{}))
	var ready atomic.Bool
	var polls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		polls.Add(1)
		if !ready.Load() || r.URL.Path != "/v1/sub2api/usage" {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		_, _ = w.Write([]byte(`{"today":{"requests":1,"actual_cost":0.00627662}}`))
	}))
	defer server.Close()
	now := time.Date(2026, 12, 26, 12, 0, 0, 0, time.UTC)
	channel := model.Channel{Id: 27, Type: constant.ChannelTypeOpenAI, Key: "test", BaseURL: &server.URL, Status: common.ChannelStatusEnabled}
	require.NoError(t, db.Create(&channel).Error)
	call := model.Log{ChannelId: channel.Id, Type: model.LogTypeConsume, CreatedAt: now.Unix(), Other: "{}"}
	require.NoError(t, db.Create(&call).Error)
	ctx := context.Background()
	_, err = sampleChannelUpstreamCost(ctx, channel.Id, now)
	require.Error(t, err)
	require.Positive(t, polls.Load())
	ready.Store(true)
	require.NoError(t, sampleActiveUpstreamUsageForChannels(ctx, now.Add(5*time.Second)))
	require.NoError(t, db.First(&call, call.Id).Error)
	cost, source := model.ResolveMarginUpstreamCost(&call, nil)
	require.NotNil(t, cost)
	assert.InDelta(t, 0.00627662, *cost, 1e-12)
	assert.Equal(t, "delta", source)
	completed := polls.Load()
	require.NoError(t, sampleActiveUpstreamUsageForChannels(ctx, now.Add(10*time.Second)))
	assert.Equal(t, completed, polls.Load())
}

func TestReadSub2APIActualUsage(t *testing.T) {
	now := time.Date(2026, 12, 25, 12, 30, 0, 0, time.FixedZone("local", 8*60*60))
	requests, cost, period, err := readSub2APIActualUsage(func(path string, authenticated bool) ([]byte, error) {
		require.Equal(t, "/v1/sub2api/usage?timezone=UTC", path)
		assert.True(t, authenticated)
		return []byte(`{"today":{"requests":17,"actual_cost":0.000102}}`), nil
	}, now)
	require.NoError(t, err)
	assert.Equal(t, int64(17), requests)
	assert.InDelta(t, 0.000102, cost, 1e-12)
	assert.Equal(t, "2026-12-25", period)
}

func TestReadSub2APIActualUsageRejectsPartialOrMissingTotals(t *testing.T) {
	for _, body := range []string{
		`{"partial":["today"],"today":{"requests":1,"actual_cost":0.1}}`,
		`{"today":{"requests":1}}`,
	} {
		_, _, _, err := readSub2APIActualUsage(func(string, bool) ([]byte, error) {
			return []byte(body), nil
		}, time.Now())
		assert.Error(t, err)
	}
	_, _, _, err := readSub2APIActualUsage(func(string, bool) ([]byte, error) {
		return nil, errors.New("offline")
	}, time.Now())
	assert.Error(t, err)
}
