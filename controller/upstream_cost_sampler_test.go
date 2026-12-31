package controller

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strconv"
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

func setupUpstreamCostSamplerDB(t *testing.T) *gorm.DB {
	t.Helper()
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
	require.NoError(t, db.AutoMigrate(
		&model.Channel{}, &model.Log{}, &model.Sub2APIUsageCheckpoint{},
		&model.Sub2APIUsageGroupCheckpoint{}, &model.Sub2APIUsageCostBatch{},
		&model.Sub2APIUsageUnallocatedInterval{}, &model.OpenAIUsageCheckpoint{},
	))
	return db
}

func createSub2APIUsageChannel(t *testing.T, db *gorm.DB, id int, baseURL, key string) model.Channel {
	t.Helper()
	setting := `{"balance_query_method":"sub2api"}`
	channel := model.Channel{
		Id: id, Type: constant.ChannelTypeSub2API, Key: key, BaseURL: &baseURL,
		Setting: &setting, Status: common.ChannelStatusEnabled,
	}
	require.NoError(t, db.Create(&channel).Error)
	return channel
}

func resetUpstreamCostSampleGate(t *testing.T, channel *model.Channel) {
	t.Helper()
	key := "channel:"
	if groupKey := model.Sub2APIUsageGroupKey(channel); groupKey != "" {
		key = "upstream-usage-key:" + groupKey
	} else {
		key += strconv.Itoa(channel.Id)
	}
	upstreamCostSampler.gates.Delete(key)
	t.Cleanup(func() { upstreamCostSampler.gates.Delete(key) })
}

func TestUpstreamCostSampleGateSharesSameKeyAndSeparatesDifferentKeys(t *testing.T) {
	db := setupUpstreamCostSamplerDB(t)
	var polls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		polls.Add(1)
		_, _ = w.Write([]byte(`{"today":{"requests":0,"actual_cost":0}}`))
	}))
	defer server.Close()

	first := createSub2APIUsageChannel(t, db, 71, server.URL, "shared-key")
	second := createSub2APIUsageChannel(t, db, 72, server.URL, "shared-key")
	separate := createSub2APIUsageChannel(t, db, 73, server.URL, "different-key")
	resetUpstreamCostSampleGate(t, &first)
	resetUpstreamCostSampleGate(t, &separate)

	ctx := context.Background()
	now := time.Now()
	_, err := sampleChannelUpstreamCostLocked(ctx, &first, now, true)
	require.NoError(t, err)
	_, err = sampleChannelUpstreamCostLocked(ctx, &second, now, true)
	require.NoError(t, err)
	assert.Equal(t, int32(1), polls.Load(), "channels sharing an upstream key must share one sample gate")

	_, err = sampleChannelUpstreamCostLocked(ctx, &separate, now, true)
	require.NoError(t, err)
	assert.Equal(t, int32(2), polls.Load(), "a different key must not be held by the first key's gate")
}

func TestCostMarginShowsLatestSamplingFailureWithoutPollingOrExposingSecrets(t *testing.T) {
	for _, status := range []int{http.StatusForbidden, http.StatusNotFound, http.StatusTooManyRequests} {
		t.Run(strconv.Itoa(status), func(t *testing.T) {
			db := setupUpstreamCostSamplerDB(t)
			var polls atomic.Int32
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				polls.Add(1)
				w.WriteHeader(status)
				_, _ = w.Write([]byte("private-upstream-message"))
			}))
			defer server.Close()
			channel := createSub2APIUsageChannel(t, db, 41, server.URL, "private-sampling-key")
			createSub2APIUsageChannel(t, db, 42, server.URL, "private-sampling-key")
			resetUpstreamCostSampleGate(t, &channel)
			ctx := context.Background()
			_, err := sampleChannelUpstreamCostLocked(ctx, &channel, time.Now(), true)
			require.Error(t, err)
			rows, err := marginChannelDiagnostics(ctx, time.Now())
			require.NoError(t, err)
			require.Len(t, rows, 2)
			for _, row := range rows {
				assert.Equal(t, "failed", row.Status)
				assert.Equal(t, status, row.HTTPCode)
				assert.Positive(t, row.CheckedAt)
				assert.Greater(t, row.RetryAt, row.CheckedAt)
			}
			encoded, err := common.Marshal(rows)
			require.NoError(t, err)
			assert.NotContains(t, string(encoded), "private-")
			assert.NotContains(t, string(encoded), server.URL)
			assert.NotContains(t, string(encoded), model.Sub2APIUsageGroupKey(&channel))
			assert.Contains(t, string(encoded), `"http_code":`+strconv.Itoa(status))
			assert.Equal(t, int32(1), polls.Load())
		})
	}
}

func TestCostMarginSeparatesActiveCountMismatchFromOldSamples(t *testing.T) {
	db := setupUpstreamCostSamplerDB(t)
	now := time.Date(2026, 12, 27, 12, 0, 0, 0, time.UTC)
	channel := createSub2APIUsageChannel(t, db, 41, "https://example.test", "diagnostic-key")
	resetUpstreamCostSampleGate(t, &channel)
	require.NoError(t, db.Create(&model.Sub2APIUsageCheckpoint{
		ChannelID: 41, Period: "2026-12-27", MismatchCount: 1, MismatchSince: now.Unix() - 3,
	}).Error)
	ctx := context.Background()
	rows, err := marginChannelDiagnostics(ctx, now)
	require.NoError(t, err)
	require.Len(t, rows, 1)
	assert.Equal(t, "mismatch", rows[0].Status)
	assert.False(t, rows[0].Stale)
	rows, err = marginChannelDiagnostics(ctx, now.Add(15*time.Minute))
	require.NoError(t, err)
	require.Len(t, rows, 1)
	assert.True(t, rows[0].Stale)
	rows, err = marginChannelDiagnostics(ctx, now.Add(24*time.Hour))
	require.NoError(t, err)
	require.Len(t, rows, 1)
	assert.Equal(t, "unknown", rows[0].Status)
}

func TestSub2APIUsageSamplerDoesNotMarkIneligibleGroupMemberSeen(t *testing.T) {
	db := setupUpstreamCostSamplerDB(t)
	var polls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		polls.Add(1)
		_, _ = w.Write([]byte(`{"today":{"requests":0,"actual_cost":0}}`))
	}))
	defer server.Close()

	first := createSub2APIUsageChannel(t, db, 71, server.URL, "same-upstream-key")
	createSub2APIUsageChannel(t, db, 72, server.URL, "same-upstream-key")
	require.NoError(t, db.Model(&model.Channel{}).Where("id = ?", first.Id).Update("priority", -1).Error)
	resetUpstreamCostSampleGate(t, &first)

	require.NoError(t, sampleSub2APIActualUsageForChannels(context.Background(), time.Now()))
	assert.Equal(t, int32(1), polls.Load(), "the eligible channel must be sampled even when the first group member is excluded")
}

func TestUpstreamCostSamplerRetriesTransientFailureOnNextPass(t *testing.T) {
	db := setupUpstreamCostSamplerDB(t)
	var polls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		if polls.Add(1) == 1 {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		_, _ = w.Write([]byte(`{"today":{"requests":0,"actual_cost":0}}`))
	}))
	defer server.Close()

	channel := createSub2APIUsageChannel(t, db, 74, server.URL, "retry-key")
	resetUpstreamCostSampleGate(t, &channel)
	ctx := context.Background()

	now := time.Now()
	_, err := sampleChannelUpstreamCostLocked(ctx, &channel, now, true)
	require.Error(t, err)
	gateValue, ok := upstreamCostSampler.gates.Load("upstream-usage-key:" + model.Sub2APIUsageGroupKey(&channel))
	require.True(t, ok)
	gate := gateValue.(*upstreamCostSampleGate)
	assert.GreaterOrEqual(t, gate.nextAllowedAt.Sub(now), 30*time.Second, "HTTP 5xx errors must respect the provider's minimum polling interval")
	_, err = sampleChannelUpstreamCostLocked(ctx, &channel, time.Now(), true)
	require.NoError(t, err)
	assert.Equal(t, int32(1), polls.Load(), "a transient failure must not be retried on every consume log")

	gate.nextAllowedAt = time.Now().Add(-time.Second)
	_, err = sampleChannelUpstreamCostLocked(ctx, &channel, time.Now(), true)
	require.NoError(t, err)
	assert.Equal(t, int32(2), polls.Load(), "transient failures remain retryable after the short cooldown")
}

func TestUpstreamCostSamplerPermanentFailuresUseLongCooldown(t *testing.T) {
	for _, status := range []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound} {
		t.Run(http.StatusText(status), func(t *testing.T) {
			db := setupUpstreamCostSamplerDB(t)
			var polls atomic.Int32
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				polls.Add(1)
				w.WriteHeader(status)
			}))
			defer server.Close()

			channel := createSub2APIUsageChannel(t, db, 77+status, server.URL, "permanent-failure-key")
			resetUpstreamCostSampleGate(t, &channel)
			ctx := context.Background()
			_, err := sampleChannelUpstreamCostLocked(ctx, &channel, time.Now(), true)
			require.Error(t, err)
			_, err = sampleChannelUpstreamCostLocked(ctx, &channel, time.Now(), true)
			require.NoError(t, err)
			assert.Equal(t, int32(1), polls.Load(), "permanent client errors must not be retried for every consume log")

			gateValue, ok := upstreamCostSampler.gates.Load("upstream-usage-key:" + model.Sub2APIUsageGroupKey(&channel))
			require.True(t, ok)
			gate := gateValue.(*upstreamCostSampleGate)
			assert.True(t, time.Until(gate.nextAllowedAt) > 4*time.Minute)
			gate.nextAllowedAt = time.Now().Add(-time.Second)
			_, err = sampleChannelUpstreamCostLocked(ctx, &channel, time.Now(), true)
			require.Error(t, err)
			assert.Equal(t, int32(2), polls.Load(), "the sampler retries after the permanent-failure cooldown")
		})
	}
}

func TestUpstreamCost429RetryDelayUsesExponentialBackoffAndRetryAfter(t *testing.T) {
	tests := []struct {
		consecutive int
		want        time.Duration
	}{
		{consecutive: 1, want: 2 * time.Minute},
		{consecutive: 2, want: 4 * time.Minute},
		{consecutive: 3, want: 8 * time.Minute},
		{consecutive: 4, want: 16 * time.Minute},
		{consecutive: 5, want: 30 * time.Minute},
		{consecutive: 6, want: 30 * time.Minute},
	}
	for _, test := range tests {
		assert.Equal(t, test.want, upstreamCost429RetryDelay(test.consecutive, 0))
	}
	assert.Equal(t, 45*time.Minute, upstreamCost429RetryDelay(1, 45*time.Minute), "longer Retry-After must take precedence")
}

func TestUpstreamCostSampleGateRetryStateTransitions(t *testing.T) {
	now := time.Date(2026, 12, 27, 12, 0, 0, 0, time.UTC)
	gate := &upstreamCostSampleGate{}

	updateUpstreamCostSampleGate(gate, &balanceHTTPError{statusCode: http.StatusTooManyRequests, retryAfter: 10 * time.Minute}, now)
	assert.Equal(t, 1, gate.consecutive429s)
	assert.Equal(t, now.Add(10*time.Minute), gate.nextAllowedAt)

	now = now.Add(time.Minute)
	updateUpstreamCostSampleGate(gate, &balanceHTTPError{statusCode: http.StatusTooManyRequests}, now)
	assert.Equal(t, 2, gate.consecutive429s)
	assert.Equal(t, now.Add(4*time.Minute), gate.nextAllowedAt)

	updateUpstreamCostSampleGate(gate, errors.New("upstream unavailable"), now)
	assert.Zero(t, gate.consecutive429s, "a non-429 failure breaks the consecutive 429 sequence")
	assert.Equal(t, now.Add(upstreamCostSampleTransientRetry), gate.nextAllowedAt, "transient failures use a short retry cooldown")
	updateUpstreamCostSampleGate(gate, &balanceHTTPError{statusCode: http.StatusServiceUnavailable}, now)
	assert.Equal(t, now.Add(upstreamCostSampleTransientRetry), gate.nextAllowedAt, "HTTP 5xx errors use a short retry cooldown")

	updateUpstreamCostSampleGate(gate, &balanceHTTPError{statusCode: http.StatusForbidden}, now)
	assert.Equal(t, now.Add(upstreamCostSamplePermanentFailureRetry), gate.nextAllowedAt, "permanent client errors use a longer cooldown")

	gate.nextAllowedAt = now.Add(upstreamCostSampleMinInterval)
	gate.consecutive429s = 3
	updateUpstreamCostSampleGate(gate, nil, now)
	assert.Zero(t, gate.consecutive429s, "a successful sample resets the 429 sequence")
	assert.Equal(t, now.Add(upstreamCostSampleMinInterval), gate.nextAllowedAt, "successful polling interval remains in place")
}

func TestUpstreamCostSamplerSuccessResets429Backoff(t *testing.T) {
	db := setupUpstreamCostSamplerDB(t)
	var polls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		if polls.Add(1) == 1 {
			w.Header().Set("Retry-After", "600")
			w.WriteHeader(http.StatusTooManyRequests)
			return
		}
		_, _ = w.Write([]byte(`{"today":{"requests":0,"actual_cost":0}}`))
	}))
	defer server.Close()

	channel := createSub2APIUsageChannel(t, db, 75, server.URL, "429-reset-key")
	resetUpstreamCostSampleGate(t, &channel)

	_, err := sampleChannelUpstreamCostLocked(context.Background(), &channel, time.Now(), true)
	var rateLimitErr *balanceHTTPError
	require.Error(t, err)
	require.True(t, errors.As(err, &rateLimitErr))
	groupKey := model.Sub2APIUsageGroupKey(&channel)
	assert.Equal(t, 10*time.Minute, rateLimitErr.retryAfter, "HTTP Retry-After must be parsed into the 429 error")
	gateValue, ok := upstreamCostSampler.gates.Load("upstream-usage-key:" + groupKey)
	require.True(t, ok)
	gate := gateValue.(*upstreamCostSampleGate)
	require.Equal(t, 1, gate.consecutive429s)

	// Advance the gate deterministically so this test need not wait for the
	// production Retry-After interval to elapse.
	gate.nextAllowedAt = time.Time{}
	_, err = sampleChannelUpstreamCostLocked(context.Background(), &channel, time.Now(), true)
	require.NoError(t, err)
	assert.Zero(t, gate.consecutive429s, "a successful usage sample must reset the 429 sequence")
}

func TestOpenAIUsage429DoesNotFallBackToMonthlyUsage(t *testing.T) {
	var monthlyCalls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1/sub2api/usage" {
			w.WriteHeader(http.StatusTooManyRequests)
			return
		}
		if r.URL.Path == "/v1/dashboard/billing/usage" {
			monthlyCalls.Add(1)
			_, _ = w.Write([]byte(`{"total_usage":10}`))
			return
		}
		http.NotFound(w, r)
	}))
	defer server.Close()
	setting := `{"balance_query_method":"openai"}`
	channel := &model.Channel{
		Id: 76, Type: constant.ChannelTypeOpenAI, Key: "openai-fallback-key",
		BaseURL: &server.URL, Setting: &setting, Status: common.ChannelStatusEnabled,
	}

	_, err := sampleOpenAIUsage(context.Background(), channel, time.Now())
	var rateLimitErr *balanceHTTPError
	require.Error(t, err)
	require.True(t, errors.As(err, &rateLimitErr))
	assert.Equal(t, http.StatusTooManyRequests, rateLimitErr.statusCode)
	assert.Zero(t, monthlyCalls.Load(), "429 from daily usage must not trigger monthly usage fallback")
}
