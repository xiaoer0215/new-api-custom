package model

import (
	"sync"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/config"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestDispatchManualFuseHotReload(t *testing.T) {
	const key = "channel_monitor_setting.manual_fuse_channel_until"
	registered := config.GlobalConfig.Get("channel_monitor_setting").(*operation_setting.ChannelMonitorSetting)
	saved, err := common.Marshal(registered.ManualFuseChannelUntil)
	require.NoError(t, err)
	previous := *operation_setting.GetChannelMonitorSetting()
	t.Cleanup(func() {
		assert.True(t, handleConfigUpdate(key, string(saved)))
		operation_setting.UpdateChannelMonitorSetting(previous)
	})

	until := time.Now().Add(time.Hour).Unix()
	value, err := common.Marshal(map[string]int64{"123": until})
	require.NoError(t, err)
	require.True(t, handleConfigUpdate(key, string(value)))
	blocked := operation_setting.GetChannelMonitorSetting()
	assert.Equal(t, []int{456}, filterChannelMonitorManualFusedIDs([]int{123, 456}))

	require.True(t, handleConfigUpdate(key, "{}"))
	assert.Equal(t, []int{123, 456}, filterChannelMonitorManualFusedIDs([]int{123, 456}))
	assert.Equal(t, until, blocked.ManualFuseChannelUntil["123"], "in-flight requests keep their previous snapshot")
}

func TestDispatchSpeedAndPressure(t *testing.T) {
	now := time.Unix(3000, 0)
	scope := dispatchScope{group: "default", model: "chat"}
	for _, tc := range []struct {
		name   string
		limit  int
		exempt bool
		age    time.Duration
		want   int
	}{
		{"short answer favors first token", 128, false, 0, 1},
		{"long answer favors generation rate", 2048, false, 0, 2},
		{"latency exempt ignores speed", 128, true, 0, 2},
		{"stale speed expires", 128, false, time.Minute, 2},
	} {
		t.Run(tc.name, func(t *testing.T) {
			rt := newDispatchRuntime()
			rt.metrics[channelModelHealthKey{ChannelId: 1, ModelName: scope.model}] = &dispatchMetrics{
				firstByte: dispatchAverage{100, now}, throughput: dispatchAverage{20, now}, updated: now,
			}
			rt.metrics[channelModelHealthKey{ChannelId: 2, ModelName: scope.model}] = &dispatchMetrics{
				firstByte: dispatchAverage{500, now}, throughput: dispatchAverage{100, now}, updated: now,
			}
			candidates := []dispatchCandidate{{id: 1, success: 1, base: 1, penalty: 1}, {id: 2, success: 1, base: 1, penalty: 1}}
			req := &DispatchRequest{UserID: 2, Session: "a", OutputLimit: tc.limit}
			assert.Equal(t, tc.want, rt.choose(req, scope, candidates, now.Add(tc.age), time.Minute, tc.exempt, .501))
			req.releaseLocked(rt)
			assert.Empty(t, rt.active)
		})
	}

	rt := newDispatchRuntime()
	first, second := &DispatchRequest{Session: "shared"}, &DispatchRequest{Session: "shared"}
	first.reserveLocked(rt, 1)
	second.reserveLocked(rt, 1)
	require.Len(t, rt.active[1].sessions, 1)
	require.Equal(t, 2, rt.active[1].inFlight)
	candidates := []dispatchCandidate{{id: 1, success: 1, base: 1, penalty: 1}, {id: 2, success: 1, base: 1, penalty: 1}}
	third := &DispatchRequest{Session: "other"}
	assert.Equal(t, 2, rt.choose(third, scope, candidates, now, time.Minute, false, .4))
	first.reserveLocked(rt, 2)
	assert.Equal(t, 1, rt.active[1].inFlight)
	assert.Len(t, rt.active[2].sessions, 2)
	for _, req := range []*DispatchRequest{first, second, third} {
		req.releaseLocked(rt)
	}
	assert.Empty(t, rt.active)
}

func TestDispatchCandidateUsesValidQualityScore(t *testing.T) {
	for _, tc := range []struct {
		name    string
		score   float64
		known   bool
		want    float64
		wantSet bool
	}{
		{name: "valid assessment", score: .75, known: true, want: .75, wantSet: true},
		{name: "out of range assessment", score: 1.1, known: true},
		{name: "missing assessment", score: .75},
	} {
		t.Run(tc.name, func(t *testing.T) {
			candidate := dispatchHealth(MainFlowDispatchCandidate{ChannelId: 3, QualityScore: tc.score, QualityKnown: tc.known}, channelModelHealthStat{})
			assert.Equal(t, tc.wantSet, candidate.qualityKnown)
			if tc.wantSet {
				assert.Equal(t, tc.want, candidate.qualityScore)
			}
		})
	}
}

func TestDispatchTunedGroupFiltersAndFallback(t *testing.T) {
	rows := []dispatchCandidate{
		{id: 1, upstreamRatio: .1, hasUpstreamRatio: true, latencyMs: 1000, penalty: 1, successKnown: true, success: .98},
		{id: 2, upstreamRatio: .095, hasUpstreamRatio: true, latencyMs: 1500, penalty: 1, successKnown: true, success: .94},
		{id: 3, upstreamRatio: .04, hasUpstreamRatio: true, latencyMs: 2250, penalty: 1, successKnown: true, success: .97},
	}
	tuning := operation_setting.DispatchGroupTuning{MinSuccess: 95, LatencyMultiple: 2, PriceTolerance: 6}
	got := filterDispatchGroup(rows, operation_setting.DispatchGroupStrategyValue, tuning)
	require.Len(t, got, 1)
	assert.Equal(t, 1, got[0].id)
	tuning.MinSuccess = 90
	assert.Equal(t, rows[:2], filterDispatchGroup(rows, operation_setting.DispatchGroupStrategyValue, tuning))
	tuning.PriceTolerance = 0
	assert.Equal(t, rows[1:2], filterDispatchGroup(rows, operation_setting.DispatchGroupStrategyValue, tuning))
	tuning.MinSuccess = 100
	assert.Equal(t, rows, filterDispatchGroup(rows, operation_setting.DispatchGroupStrategyCost, tuning))
	rows[1].successKnown = false
	assert.Equal(t, rows[1:2], filterDispatchGroup(rows, operation_setting.DispatchGroupStrategyStability, tuning))
}

func TestDispatchWeightedSignalsAndStaleSamples(t *testing.T) {
	now := time.Now()
	scope := dispatchScope{group: "A", model: "same-model"}
	rt := newDispatchRuntime()
	p := operation_setting.DefaultDispatchPolicy()
	p.Enabled = true
	p.GroupTuning = map[string]operation_setting.DispatchGroupTuning{"A": {LatencyMultiple: 3, Weights: operation_setting.DispatchScoreWeights{Cost: 60, Queue: 20, Balance: 20}}}
	req := &DispatchRequest{Group: "A", Policy: &p}
	options := make([]dispatchCandidate, 0, 3)
	for id, price := range []float64{.004, .002, 0} {
		at := now
		if id == 2 {
			at = now.Add(-48 * time.Hour)
		}
		rt.metrics[channelModelHealthKey{ChannelId: id + 1, ModelName: scope.model}] = &dispatchMetrics{cost: dispatchAverage{price, at}, updated: at}
		options = append(options, dispatchHealth(MainFlowDispatchCandidate{ChannelId: id + 1, Waiting: 1, BalanceUpdatedTime: at.Unix(), Balance: 10}, channelModelHealthStat{}))
	}
	assert.Equal(t, 2, rt.choose(req, scope, options, now, time.Minute, false, .35))
	assert.InDelta(t, .3, options[0].score, .0001)
	assert.InDelta(t, .9, options[1].score, .0001)
	assert.InDelta(t, .5, options[2].score, .0001)
	req.releaseLocked(rt)
}

func TestDispatchGroupStrategyUsesPriceAndLatency(t *testing.T) {
	candidates := []dispatchCandidate{
		{id: 1, upstreamRatio: .1, hasUpstreamRatio: true, latencyMs: 1000, penalty: 1},
		{id: 2, upstreamRatio: .2, hasUpstreamRatio: true, latencyMs: 2000, penalty: 1},
		{id: 3, upstreamRatio: .08, hasUpstreamRatio: true, latencyMs: 3000, penalty: 1},
		{id: 4, upstreamRatio: .01, hasUpstreamRatio: true, latencyMs: 6000, penalty: 1},
	}

	value := dispatchStrategyOptions(candidates, operation_setting.DispatchGroupStrategyValue)
	require.Len(t, value, 1)
	assert.Equal(t, 3, value[0].id, "value strategy skips the very slow candidate, then prefers the lowest known cost")

	cost := dispatchStrategyOptions(candidates, operation_setting.DispatchGroupStrategyCost)
	require.Len(t, cost, 1)
	assert.Equal(t, 4, cost[0].id, "cost strategy picks the cheapest healthy candidate regardless of latency")

	stability := dispatchStrategyOptions(candidates, operation_setting.DispatchGroupStrategyStability)
	assert.Equal(t, candidates, stability, "stability strategy leaves selection to health and speed scoring")
}

func TestDispatchGroupStrategyDoesNotTreatUnknownAsFree(t *testing.T) {
	candidates := []dispatchCandidate{
		{id: 1, upstreamRatio: .2, hasUpstreamRatio: true, latencyMs: 1000, penalty: 1},
		{id: 2, hasUpstreamRatio: false, latencyMs: 1000, penalty: 1},
	}

	selected := dispatchStrategyOptions(candidates, operation_setting.DispatchGroupStrategyCost)
	require.Len(t, selected, 1)
	assert.Equal(t, 1, selected[0].id)

	unknownOnly := []dispatchCandidate{{id: 3, hasUpstreamRatio: false, penalty: 1}, {id: 4, hasUpstreamRatio: false, penalty: 1}}
	assert.Equal(t, unknownOnly, dispatchStrategyOptions(unknownOnly, operation_setting.DispatchGroupStrategyValue))
}

func TestValueStrategyIncludesKnownQualityInEffectiveCost(t *testing.T) {
	candidates := []dispatchCandidate{
		{id: 1, upstreamRatio: .02, hasUpstreamRatio: true, qualityKnown: true, qualityScore: .25, latencyMs: 1000, penalty: 1},
		{id: 2, upstreamRatio: .03, hasUpstreamRatio: true, qualityKnown: true, qualityScore: 1, latencyMs: 1000, penalty: 1},
	}

	value := dispatchStrategyOptions(candidates, operation_setting.DispatchGroupStrategyValue)
	require.Len(t, value, 1)
	assert.Equal(t, 2, value[0].id)

	cost := dispatchStrategyOptions(candidates, operation_setting.DispatchGroupStrategyCost)
	require.Len(t, cost, 1)
	assert.Equal(t, 1, cost[0].id)
}

func TestQualityDispatchScoreAdjustsWeightedScoringOnlyWhenKnown(t *testing.T) {
	base := dispatchBaseline{
		minInFlight: 0,
		minSessions: 0,
		weights: &operation_setting.DispatchScoreWeights{
			Success: 100,
			Quality: 100,
		},
	}
	known := dispatchCandidate{success: 1, qualityKnown: true, qualityScore: .25}
	unknown := dispatchCandidate{success: 1}

	assert.InDelta(t, 1, base.score(known), .0001)
	assert.InDelta(t, 1, base.score(unknown), .0001)
	base.qualityKnownCount = 1
	assert.InDelta(t, .25, base.score(known), .0001)
	assert.InDelta(t, .5, base.score(unknown), .0001)
}

func TestDispatchGroupStrategyLeavesAllDegradedCandidatesToHealthScoring(t *testing.T) {
	candidates := []dispatchCandidate{
		{id: 1, upstreamRatio: .01, hasUpstreamRatio: true, penalty: .09},
		{id: 2, upstreamRatio: .1, hasUpstreamRatio: true, penalty: .04},
	}
	assert.Equal(t, candidates, dispatchStrategyOptions(candidates, operation_setting.DispatchGroupStrategyCost))
}

func TestDispatchNewSessionDistribution(t *testing.T) {
	now := time.Unix(3000, 0)
	scope := dispatchScope{group: "group", model: "model"}
	for _, tc := range []struct {
		name  string
		peers int
		want  []int
	}{
		{"three healthy peers", 3, []int{1, 2, 1, 2, 3}},
		{"two healthy peers", 2, []int{1, 1, 2, 1, 2}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			rt := newDispatchRuntime()
			candidates := []dispatchCandidate{{id: 1, base: 10, penalty: 1}, {id: 2, base: 10, penalty: 1}, {id: 3, base: 10, penalty: 1}}
			req := &DispatchRequest{UserID: 23}
			for _, want := range tc.want {
				got := rt.choose(req, scope, candidates[:tc.peers], now, time.Minute, false, 0)
				require.Equal(t, want, got)
				req.releaseLocked(rt)
			}
			assert.Equal(t, 1, rt.choose(req, scope, candidates[:tc.peers], now.Add(time.Minute), time.Minute, false, 0))
		})
	}

	t.Run("per-customer distribution within a balanced pool", func(t *testing.T) {
		rt := newDispatchRuntime()
		candidates := []dispatchCandidate{{id: 1, base: 10, penalty: 1}, {id: 2, base: 10, penalty: 1}, {id: 3, base: 10, penalty: 1}}
		for _, assignment := range []struct {
			user int
			draw float64
			want int
		}{{1, 0, 1}, {2, .99, 3}, {1, 0, 2}} {
			req := &DispatchRequest{UserID: assignment.user}
			require.Equal(t, assignment.want, rt.choose(req, scope, candidates, now, time.Minute, false, assignment.draw))
			req.releaseLocked(rt)
		}
	})
	t.Run("recovering peer is not forced to take traffic", func(t *testing.T) {
		rt := newDispatchRuntime()
		candidates := []dispatchCandidate{{id: 1, base: 10, penalty: 1}, {id: 2, base: 10, penalty: .04}}
		for range 3 {
			req := &DispatchRequest{UserID: 1}
			assert.Equal(t, 1, rt.choose(req, scope, candidates, now, time.Minute, false, .5))
			req.releaseLocked(rt)
		}
	})
}

func TestDispatchConcurrentPlacements(t *testing.T) {
	rt := newDispatchRuntime()
	scope := dispatchScope{group: "group", model: "model"}
	now := time.Unix(3000, 0)
	var pending sync.WaitGroup
	var requests [5]DispatchRequest
	for i := range requests {
		pending.Add(1)
		go func() {
			defer pending.Done()
			peers := []dispatchCandidate{{id: 1, base: 10, penalty: 1}, {id: 2, base: 10, penalty: 1}, {id: 3, base: 10, penalty: 1}}
			rt.choose(&requests[i], scope, peers, now, time.Minute, false, 0)
		}()
	}
	pending.Wait()
	require.Len(t, rt.active, 3)
	for _, load := range rt.active {
		assert.LessOrEqual(t, load.inFlight, 2)
	}
	for i := range requests {
		requests[i].releaseLocked(rt)
	}
	assert.Empty(t, rt.active)
}
