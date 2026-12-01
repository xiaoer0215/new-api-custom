package model

import (
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	operation_setting "github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestChannelMonitorSmoothedSuccessRate(t *testing.T) {
	tests := []struct {
		name     string
		success  int64
		errors   int64
		expected float64
	}{
		{name: "cold start", expected: 90},
		{name: "one success", success: 1, expected: 19.0 / 21.0 * 100},
		{name: "one error", errors: 1, expected: 18.0 / 21.0 * 100},
		{name: "mature healthy", success: 100, expected: 118.0 / 120.0 * 100},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			assert.InDelta(t, tt.expected, channelMonitorSmoothedSuccessRate(tt.success, tt.errors), 0.0001)
		})
	}
}

func TestChannelMonitorUnifiedDispatchWeightFavorsHealthyChannel(t *testing.T) {
	candidate := MainFlowDispatchCandidate{ChannelId: 1, ModelName: "test-model", Weight: 100, EffectivePriority: 100}
	healthy := channelModelHealthStat{SuccessCount: 100, TotalCount: 100, SuccessRate: channelMonitorSmoothedSuccessRate(100, 0), AvgUseTimeMs: 1000}
	unhealthy := channelModelHealthStat{ErrorCount: 100, TotalCount: 100, SuccessRate: channelMonitorSmoothedSuccessRate(0, 100), AvgUseTimeMs: 1000}
	assert.Greater(t, channelMonitorUnifiedDispatchWeight(candidate, healthy), channelMonitorUnifiedDispatchWeight(candidate, unhealthy))
}

func TestChannelMonitorUnifiedDispatchScoreUsesLatencyAsSecondarySignal(t *testing.T) {
	stat := channelModelHealthStat{SuccessCount: 100, TotalCount: 100, SuccessRate: channelMonitorSmoothedSuccessRate(100, 0)}
	fast := stat
	fast.AvgUseTimeMs = 1000
	slow := stat
	slow.AvgUseTimeMs = 60000
	assert.Greater(t, channelMonitorUnifiedDispatchScore(fast, 0, "test-model"), channelMonitorUnifiedDispatchScore(slow, 0, "test-model"))
}

func TestChannelMonitorUnifiedDispatchScoreIgnoresLatencyForExemptModel(t *testing.T) {
	original := *operation_setting.GetChannelMonitorSetting()
	original.LatencyExemptModels = append([]string(nil), original.LatencyExemptModels...)
	t.Cleanup(func() { operation_setting.UpdateChannelMonitorSetting(original) })
	setting := operation_setting.DefaultChannelMonitorSetting()
	setting.LatencyExemptModels = []string{"reasoning-*"}
	operation_setting.UpdateChannelMonitorSetting(setting)

	stat := channelModelHealthStat{SuccessCount: 100, TotalCount: 100, SuccessRate: channelMonitorSmoothedSuccessRate(100, 0)}
	fast := stat
	fast.AvgUseTimeMs = 1000
	slow := stat
	slow.AvgUseTimeMs = 60000
	assert.Equal(t, channelMonitorUnifiedDispatchScore(fast, 0, "reasoning-test"), channelMonitorUnifiedDispatchScore(slow, 0, "reasoning-test"))
}

func TestGetChannelModelHealthStatKeepsModelsIsolated(t *testing.T) {
	channelModelHealthMu.Lock()
	channelModelHealthCache = map[channelModelHealthKey]channelModelHealthStat{
		{ChannelId: 1, ModelName: "model-a"}: {SuccessCount: 10, TotalCount: 10, SuccessRate: 98},
		{ChannelId: 1, ModelName: "model-b"}: {ErrorCount: 10, TotalCount: 10, SuccessRate: 60},
	}
	channelModelHealthUpdatedAt = 1 << 62
	channelModelHealthMu.Unlock()
	t.Cleanup(func() {
		channelModelHealthMu.Lock()
		channelModelHealthCache = map[channelModelHealthKey]channelModelHealthStat{}
		channelModelHealthUpdatedAt = 0
		channelModelHealthMu.Unlock()
	})

	assert.Equal(t, 98.0, getChannelModelHealthStat(1, "model-a").SuccessRate)
	assert.Equal(t, 60.0, getChannelModelHealthStat(1, "model-b").SuccessRate)
}

func TestChannelMonitorFailureWeightClassifiesHealthImpact(t *testing.T) {
	tests := []struct {
		name      string
		other     map[string]any
		content   string
		want      float64
		wantEmpty bool
	}{
		{name: "empty response", other: map[string]any{"error_code": "empty_response", "status_code": 200}, want: 2, wantEmpty: true},
		{name: "unauthorized", other: map[string]any{"status_code": 401}, want: 5},
		{name: "forbidden", other: map[string]any{"status_code": 403}, want: 5},
		{name: "bad gateway", other: map[string]any{"status_code": 502}, want: 1.5},
		{name: "user parameter", other: map[string]any{"error_code": "invalid_request"}, want: 0},
		{name: "user quota", other: map[string]any{"error_code": "insufficient_user_quota"}, want: 0},
		{name: "client cancellation", content: "context canceled", want: 0},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			encoded, err := common.Marshal(test.other)
			require.NoError(t, err)
			weight, empty := channelMonitorFailureWeight(&Log{Other: string(encoded), Content: test.content})
			assert.Equal(t, test.want, weight)
			assert.Equal(t, test.wantEmpty, empty)
		})
	}
}

func TestChannelMonitorEmptyResponseCircuitAndRecovery(t *testing.T) {
	acc := &channelModelHealthAccumulator{}
	now := time.Now().Unix()
	empty := &Log{CreatedAt: now}

	channelMonitorApplyHealthFailure(acc, empty, 2, true)
	assert.Equal(t, "empty_penalty", channelMonitorFinalizeHealthAccumulator(acc).HealthState)
	channelMonitorApplyHealthFailure(acc, empty, 2, true)
	assert.Equal(t, "empty_degraded", channelMonitorFinalizeHealthAccumulator(acc).HealthState)
	channelMonitorApplyHealthFailure(acc, empty, 2, true)
	assert.Equal(t, "empty_circuit", channelMonitorFinalizeHealthAccumulator(acc).HealthState)

	probeOther, err := common.Marshal(map[string]any{"channel_test": true})
	require.NoError(t, err)
	channelMonitorApplyHealthSuccess(acc, &Log{CreatedAt: now + 1, Other: string(probeOther)}, 1)
	assert.Equal(t, "half_open", channelMonitorFinalizeHealthAccumulator(acc).HealthState)
	channelMonitorApplyHealthSuccess(acc, &Log{CreatedAt: now + 2}, 1)
	assert.Equal(t, "recovering", channelMonitorFinalizeHealthAccumulator(acc).HealthState)
	channelMonitorApplyHealthSuccess(acc, &Log{CreatedAt: now + 3}, 1)
	assert.Equal(t, "normal", channelMonitorFinalizeHealthAccumulator(acc).HealthState)
}

func TestChannelMonitorDisabledLabelUsesStructuredReason(t *testing.T) {
	manual := &Channel{Status: common.ChannelStatusManuallyDisabled}
	mode, label, _ := channelMonitorDisabledLabel(manual)
	assert.Equal(t, "manual_block", mode)
	assert.Equal(t, "人工禁流", label)

	for _, test := range []struct {
		name  string
		info  ChannelAutoDisableInfo
		label string
	}{
		{name: "401", info: ChannelAutoDisableInfo{Source: "http_status", StatusCode: 401}, label: "401禁流"},
		{name: "403", info: ChannelAutoDisableInfo{Source: "http_status", StatusCode: 403}, label: "403禁流"},
		{name: "keyword", info: ChannelAutoDisableInfo{Source: "keyword"}, label: "关键词禁流"},
	} {
		t.Run(test.name, func(t *testing.T) {
			channel := &Channel{Status: common.ChannelStatusAutoDisabled}
			channel.SetOtherInfo(map[string]any{channelAutoDisableInfoKey: test.info})
			mode, label, _ := channelMonitorDisabledLabel(channel)
			assert.Equal(t, "automatic_block", mode)
			assert.Equal(t, test.label, label)
		})
	}
}
