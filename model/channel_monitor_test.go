package model

import (
	"errors"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestChannelMonitorPricingFallsBackToLegacyScalarRatio(t *testing.T) {
	channel := &Channel{OtherInfo: `{"upstream_ratio":0.075}`}

	pricing := getChannelMonitorPricingInfo(channel, "", "")

	assert.Equal(t, "upstream_ratio", pricing.CostMode)
	assert.InDelta(t, 0.075, pricing.ModelRatio, 1e-9)
	assert.InDelta(t, 0.075, pricing.EffectiveCost, 1e-9)
	assert.True(t, pricing.Exists)
}

func TestChannelMonitorPricingFallsBackToScalarRatioWithModelList(t *testing.T) {
	channel := &Channel{
		Models:    "gpt-test,gpt-other",
		OtherInfo: `{"upstream_ratio":0.075}`,
	}

	pricing := getChannelMonitorPricingInfo(channel, "", "")

	assert.Equal(t, "upstream_ratio", pricing.CostMode)
	assert.InDelta(t, 0.075, pricing.ModelRatio, 1e-9)
	assert.InDelta(t, 0.075, pricing.EffectiveCost, 1e-9)
	assert.True(t, pricing.Exists)
}

func TestChannelMonitorPricingUsesLatestObservedUpstreamGroupRatio(t *testing.T) {
	truncateTables(t)
	require.NoError(t, DB.AutoMigrate(&ObservedUpstreamRate{}))
	channel := &Channel{
		Id:        27001,
		Name:      "observed-group-rate",
		Models:    "gpt-test",
		OtherInfo: `{}`,
	}
	require.NoError(t, DB.Create(channel).Error)
	require.NoError(t, DB.Create(&ObservedUpstreamRate{
		ChannelID:   channel.Id,
		SampledAt:   time.Now().Unix(),
		Rate:        0.065,
		GroupName:   "Codex-Pro",
		ChannelName: channel.Name,
	}).Error)

	pricing := getChannelMonitorPricingInfo(channel, "", "")

	assert.Equal(t, "upstream_group", pricing.Source)
	assert.Equal(t, "upstream_ratio", pricing.CostMode)
	assert.Equal(t, "Codex-Pro", pricing.PricingModel)
	assert.InDelta(t, 0.065, pricing.ModelRatio, 1e-9)
	assert.InDelta(t, 0.065, pricing.EffectiveCost, 1e-9)
	assert.True(t, pricing.Exists)
}

func TestChannelMonitorBalance403ThresholdAndRecoveryBackoff(t *testing.T) {
	truncateTables(t)
	originalMemoryCacheEnabled := common.MemoryCacheEnabled
	common.MemoryCacheEnabled = false
	t.Cleanup(func() { common.MemoryCacheEnabled = originalMemoryCacheEnabled })
	originalSetting := *operation_setting.GetChannelMonitorSetting()
	t.Cleanup(func() { operation_setting.UpdateChannelMonitorSetting(originalSetting) })
	setting := operation_setting.DefaultChannelMonitorSetting()
	setting.BalanceInsufficientBlockEnabled = true
	operation_setting.UpdateChannelMonitorSetting(setting)
	priority := int64(37)
	weight := uint(23)
	channel := &Channel{
		Name:     "balance-403-recovery",
		Key:      "balance-403-test-key",
		Status:   common.ChannelStatusEnabled,
		Group:    "default",
		Models:   "test-model",
		Priority: &priority,
		Weight:   &weight,
	}
	require.NoError(t, DB.Create(channel).Error)

	blocked, err := RegisterChannelMonitorBalance403Failure(channel.Id, 3, 60, "HTTP 403 insufficient balance")
	require.NoError(t, err)
	require.False(t, blocked)
	blocked, err = RegisterChannelMonitorBalance403Failure(channel.Id, 3, 60, "HTTP 403 insufficient balance")
	require.NoError(t, err)
	require.False(t, blocked)
	blocked, err = RegisterChannelMonitorBalance403Failure(channel.Id, 3, 60, "HTTP 403 insufficient balance")
	require.NoError(t, err)
	require.True(t, blocked)
	require.NoError(t, DB.Create(&Ability{
		Group: "default", Model: "test-model", ChannelId: channel.Id,
		Enabled: true, Priority: &priority, Weight: 100,
	}).Error)
	require.NoError(t, LOG_DB.Create(&Log{
		CreatedAt: time.Now().Unix(), Type: LogTypeError, ModelName: "test-model",
		ChannelId: channel.Id, Content: "HTTP 403 insufficient balance",
	}).Error)
	ResetChannelDynamicPriorityCache()
	selected, err := GetChannel("default", "test-model", 0, nil)
	require.NoError(t, err)
	assert.Nil(t, selected, "a balance-blocked channel must not be dispatched")

	var stored Channel
	require.NoError(t, DB.First(&stored, channel.Id).Error)
	assert.EqualValues(t, -1, stored.GetPriority())
	assert.Zero(t, stored.GetWeight())
	info, ok := stored.GetMonitorBalance403Info()
	require.True(t, ok)
	assert.EqualValues(t, priority, info.OriginalPriority)
	assert.EqualValues(t, weight, info.OriginalWeight)

	require.NoError(t, RecordChannelMonitorBalance403Probe(channel.Id, errors.New("still unavailable"), 1))
	require.NoError(t, DB.First(&stored, channel.Id).Error)
	info, ok = stored.GetMonitorBalance403Info()
	require.True(t, ok)
	assert.False(t, info.LongInterval)
	assert.InDelta(t, time.Now().Unix()+5, info.NextProbeAt, 1)

	require.NoError(t, RecordChannelMonitorBalance403Probe(channel.Id, errors.New("still unavailable"), 1))
	require.NoError(t, DB.First(&stored, channel.Id).Error)
	info, ok = stored.GetMonitorBalance403Info()
	require.True(t, ok)
	assert.True(t, info.LongInterval)
	assert.InDelta(t, time.Now().Unix()+600, info.NextProbeAt, 1)

	require.NoError(t, RecordChannelMonitorBalance403Probe(channel.Id, nil, 1))
	require.NoError(t, DB.First(&stored, channel.Id).Error)
	assert.EqualValues(t, priority, stored.GetPriority())
	assert.EqualValues(t, weight, stored.GetWeight())
	info, ok = stored.GetMonitorBalance403Info()
	require.True(t, ok)
	assert.False(t, info.Blocked)
	assert.Positive(t, info.RecoveredAt)
	ResetChannelDynamicPriorityCache()
	selected, err = GetChannel("default", "test-model", 0, nil)
	require.NoError(t, err)
	assert.NotNil(t, selected, "a successful balance probe must immediately restore dispatch")
}

func TestLogOnlyBalanceBlockIsRecheckedAfterOneMinute(t *testing.T) {
	truncateTables(t)
	original := *operation_setting.GetChannelMonitorSetting()
	setting := original
	setting.BalanceInsufficientBlockEnabled = true
	operation_setting.UpdateChannelMonitorSetting(setting)
	t.Cleanup(func() { operation_setting.UpdateChannelMonitorSetting(original); ResetChannelDynamicPriorityCache() })
	settings := `{"balance_query_method":"sub2api"}`
	channel := &Channel{Name: "log-only", Key: "test", Status: common.ChannelStatusEnabled, Setting: &settings}
	require.NoError(t, DB.Create(channel).Error)
	at := time.Now().Unix() - 60
	require.NoError(t, LOG_DB.Create(&Log{CreatedAt: at, Type: LogTypeError, ChannelId: channel.Id, Content: "HTTP 403 insufficient balance"}).Error)
	ResetChannelDynamicPriorityCache()
	early, err := GetDueChannelMonitorBalance403Blocks(at + 59)
	require.NoError(t, err)
	require.Empty(t, early)
	due, err := GetDueChannelMonitorBalance403Blocks(at + 60)
	require.NoError(t, err)
	require.Len(t, due, 1)
	require.Equal(t, channel.Id, due[0].Id)
	require.NoError(t, RecordChannelMonitorBalance403Probe(channel.Id, nil, 3, due[0]))
	require.False(t, IsChannelMonitorBalanceBlocked(channel.Id))
}

func TestChannelMonitorRollingWindowSurvivesIdlePeriod(t *testing.T) {
	truncateTables(t)
	channel := &Channel{Id: 9999, Name: "window-test", Key: "test", Status: common.ChannelStatusEnabled, Group: "default", Models: "test-model"}
	require.NoError(t, DB.Create(channel).Error)
	now := time.Now()
	for i, age := range []time.Duration{2 * time.Hour, 10 * time.Hour, 23 * time.Hour, 25 * time.Hour} {
		kind := LogTypeConsume
		if i == 1 {
			kind = LogTypeError
		}
		require.NoError(t, LOG_DB.Create(&Log{CreatedAt: now.Add(-age).Unix(), Type: kind, ChannelId: channel.Id, ModelName: "test-model"}).Error)
	}
	for _, tc := range []struct {
		window        string
		total, failed int
	}{{"1h", 0, 0}, {"6h", 1, 0}, {"12h", 2, 1}, {"24h", 3, 1}} {
		status, err := BuildChannelMonitorStatus(ChannelMonitorQuery{Window: tc.window})
		require.NoError(t, err)
		require.Len(t, status.Channels, 1)
		stats := status.Channels[0]
		assert.Zero(t, stats.RecentTotalCount)
		assert.Equal(t, now.Add(-2*time.Hour).Unix(), stats.LastRequestAt, tc.window)
		assert.EqualValues(t, tc.total, stats.TotalCount, tc.window)
		assert.EqualValues(t, tc.failed, stats.ErrorCount, tc.window)
		assert.EqualValues(t, tc.total, status.Summary.TotalCount, tc.window)
		if tc.total > 0 {
			assert.InDelta(t, 100*float64(tc.total-tc.failed)/float64(tc.total), stats.SuccessRate, 0.001)
		}
	}
}

func TestChannelMonitorShowsLastRequestOutsideWindow(t *testing.T) {
	truncateTables(t)
	channel := &Channel{Name: "idle", Key: "test", Status: common.ChannelStatusEnabled, Group: "default", Models: "test-model"}
	require.NoError(t, DB.Create(channel).Error)
	at := time.Now().Add(-402 * 24 * time.Hour).Unix()
	for _, row := range []Log{
		{ChannelId: channel.Id, Type: LogTypeConsume, CreatedAt: at - 100},
		{ChannelId: channel.Id, Type: LogTypeError, CreatedAt: at},
		{ChannelId: channel.Id, Type: LogTypeManage, CreatedAt: at + 100},
	} {
		require.NoError(t, LOG_DB.Create(&row).Error)
	}
	status, err := BuildChannelMonitorStatus(ChannelMonitorQuery{Window: "24h"})
	require.NoError(t, err)
	require.Len(t, status.Channels, 1)
	assert.Zero(t, status.Channels[0].TotalCount)
	assert.Zero(t, status.Channels[0].LastSeenAt)
	assert.Equal(t, at, status.Channels[0].LastRequestAt)
}

func TestBuildChannelMonitorStatusKeepsWindowAndTrendCountsConsistent(t *testing.T) {
	truncateTables(t)

	priority := int64(100)
	channel := &Channel{
		Id:       9999,
		Name:     "monitor-count-consistency",
		Key:      "test-key",
		Status:   common.ChannelStatusEnabled,
		Group:    "default",
		Models:   "test-model",
		Priority: &priority,
	}
	require.NoError(t, DB.Create(channel).Error)
	require.NoError(t, LOG_DB.Create(&Log{
		CreatedAt: time.Now().Add(-time.Second).Unix(),
		Type:      LogTypeConsume,
		ModelName: "test-model",
		ChannelId: channel.Id,
		UseTime:   2,
	}).Error)

	status, err := BuildChannelMonitorStatus(ChannelMonitorQuery{Window: "1h"})
	require.NoError(t, err)
	require.Len(t, status.Channels, 1)

	stats := status.Channels[0]
	assert.EqualValues(t, 1, stats.TotalCount)
	assert.EqualValues(t, 1, stats.RecentTotalCount)
	trendTotal := int64(0)
	for _, bucket := range stats.Trend {
		trendTotal += bucket.TotalCount
	}
	assert.EqualValues(t, 1, trendTotal)
}

func TestGetChannelUsesUnifiedHealthDispatchWhenMemoryCacheDisabled(t *testing.T) {
	truncateTables(t)
	originalMemoryCacheEnabled := common.MemoryCacheEnabled
	common.MemoryCacheEnabled = false
	t.Cleanup(func() { common.MemoryCacheEnabled = originalMemoryCacheEnabled })

	originalSetting := *operation_setting.GetChannelMonitorSetting()
	originalSetting.MainFlowChannelIds = append([]int(nil), originalSetting.MainFlowChannelIds...)
	originalSetting.SecondaryFlowChannelIds = append([]int(nil), originalSetting.SecondaryFlowChannelIds...)
	t.Cleanup(func() { operation_setting.UpdateChannelMonitorSetting(originalSetting) })

	setting := operation_setting.DefaultChannelMonitorSetting()
	setting.MainFlowEnabled = false
	setting.DynamicPriorityEnabled = true
	operation_setting.UpdateChannelMonitorSetting(setting)

	priority := int64(100)
	healthy := &Channel{Name: "healthy", Key: "healthy-key", Status: common.ChannelStatusEnabled, Group: "default", Models: "dispatch-test", Priority: &priority}
	unhealthy := &Channel{Name: "unhealthy", Key: "unhealthy-key", Status: common.ChannelStatusEnabled, Group: "default", Models: "dispatch-test", Priority: &priority}
	require.NoError(t, DB.Create(healthy).Error)
	require.NoError(t, DB.Create(unhealthy).Error)

	for _, channel := range []*Channel{healthy, unhealthy} {
		require.NoError(t, DB.Create(&Ability{
			Group:     "default",
			Model:     "dispatch-test",
			ChannelId: channel.Id,
			Enabled:   true,
			Priority:  &priority,
			Weight:    100,
		}).Error)
	}
	now := time.Now().Unix()
	for i := 0; i < 100; i++ {
		require.NoError(t, LOG_DB.Create(&Log{CreatedAt: now, Type: LogTypeConsume, ModelName: "dispatch-test", ChannelId: healthy.Id, UseTime: 1}).Error)
		require.NoError(t, LOG_DB.Create(&Log{CreatedAt: now, Type: LogTypeError, ModelName: "dispatch-test", ChannelId: unhealthy.Id, UseTime: 1}).Error)
	}
	ResetChannelDynamicPriorityCache()

	selectedHealthy := 0
	for i := 0; i < 50; i++ {
		selected, err := GetChannel("default", "dispatch-test", 0, nil)
		require.NoError(t, err)
		require.NotNil(t, selected)
		if selected.Id == healthy.Id {
			selectedHealthy++
		}
	}
	assert.Greater(t, selectedHealthy, 40)
}

func TestImmediateAuthFailureRemovesChannelFromNormalDispatch(t *testing.T) {
	truncateTables(t)
	originalMemoryCacheEnabled := common.MemoryCacheEnabled
	common.MemoryCacheEnabled = false
	t.Cleanup(func() { common.MemoryCacheEnabled = originalMemoryCacheEnabled })

	originalSetting := *operation_setting.GetChannelMonitorSetting()
	t.Cleanup(func() { operation_setting.UpdateChannelMonitorSetting(originalSetting) })
	setting := operation_setting.DefaultChannelMonitorSetting()
	setting.MainFlowEnabled = false
	setting.DynamicPriorityEnabled = true
	setting.DynamicPriorityMinSamples = 50
	setting.DynamicPriorityMinErrors = 8
	operation_setting.UpdateChannelMonitorSetting(setting)

	priority := int64(100)
	healthy := &Channel{Name: "healthy-auth-peer", Key: "healthy-key", Status: common.ChannelStatusEnabled, Group: "default", Models: "auth-dispatch-test", Priority: &priority}
	failed := &Channel{Name: "invalid-auth", Key: "failed-key", Status: common.ChannelStatusEnabled, Group: "default", Models: "auth-dispatch-test", Priority: &priority}
	require.NoError(t, DB.Create(healthy).Error)
	require.NoError(t, DB.Create(failed).Error)
	for _, channel := range []*Channel{healthy, failed} {
		require.NoError(t, DB.Create(&Ability{Group: "default", Model: "auth-dispatch-test", ChannelId: channel.Id, Enabled: true, Priority: &priority, Weight: 100}).Error)
	}
	require.NoError(t, LOG_DB.Create(&Log{
		CreatedAt: time.Now().Unix(),
		Type:      LogTypeError,
		ModelName: "auth-dispatch-test",
		ChannelId: failed.Id,
		Content:   "status_code=401, Invalid token",
		Other:     `{"status_code":401}`,
	}).Error)
	ResetChannelDynamicPriorityCache()

	for range 25 {
		selected, err := GetChannel("default", "auth-dispatch-test", 0, nil)
		require.NoError(t, err)
		require.NotNil(t, selected)
		assert.Equal(t, healthy.Id, selected.Id)
	}
	stat, ok := getChannelDynamicPriorityStat(failed.Id)
	require.True(t, ok)
	assert.True(t, stat.ImmediateFailure)
	assert.Zero(t, stat.EffectivePriority)
	assert.EqualValues(t, -1, GetChannelEffectivePriority(failed.Id, priority))
}

func TestGetChannelReturnsNilWhenOnlyCandidateWasAlreadyTried(t *testing.T) {
	truncateTables(t)
	originalMemoryCacheEnabled := common.MemoryCacheEnabled
	common.MemoryCacheEnabled = false
	t.Cleanup(func() { common.MemoryCacheEnabled = originalMemoryCacheEnabled })

	priority := int64(100)
	channel := &Channel{
		Name:     "single-db-candidate",
		Key:      "single-db-key",
		Status:   common.ChannelStatusEnabled,
		Group:    "default",
		Models:   "dispatch-test",
		Priority: &priority,
	}
	require.NoError(t, DB.Create(channel).Error)
	require.NoError(t, DB.Create(&Ability{
		Group:     "default",
		Model:     "dispatch-test",
		ChannelId: channel.Id,
		Enabled:   true,
		Priority:  &priority,
		Weight:    100,
	}).Error)

	selected, err := GetChannel("default", "dispatch-test", 0, nil, map[int]struct{}{channel.Id: {}})
	require.NoError(t, err)
	assert.Nil(t, selected)
}

func TestGetRandomSatisfiedChannelReturnsNilWhenOnlyCachedCandidateWasAlreadyTried(t *testing.T) {
	truncateTables(t)
	originalMemoryCacheEnabled := common.MemoryCacheEnabled
	common.MemoryCacheEnabled = true
	t.Cleanup(func() { common.MemoryCacheEnabled = originalMemoryCacheEnabled })

	priority := int64(100)
	channel := &Channel{
		Name:     "single-cache-candidate",
		Key:      "single-cache-key",
		Status:   common.ChannelStatusEnabled,
		Group:    "default",
		Models:   "dispatch-test",
		Priority: &priority,
	}
	require.NoError(t, DB.Create(channel).Error)
	require.NoError(t, DB.Create(&Ability{
		Group:     "default",
		Model:     "dispatch-test",
		ChannelId: channel.Id,
		Enabled:   true,
		Priority:  &priority,
		Weight:    100,
	}).Error)
	InitChannelCache()

	selected, err := GetRandomSatisfiedChannel("default", "dispatch-test", 0, nil, map[int]struct{}{channel.Id: {}})
	require.NoError(t, err)
	assert.Nil(t, selected)
}

func TestChannelMonitor429TemporaryBlockIsExcludedFromNormalSelection(t *testing.T) {
	truncateTables(t)
	originalMemoryCacheEnabled := common.MemoryCacheEnabled
	common.MemoryCacheEnabled = false
	t.Cleanup(func() { common.MemoryCacheEnabled = originalMemoryCacheEnabled })

	priority := int64(100)
	channel := &Channel{
		Name:     "temporarily-rate-limited",
		Key:      "temporarily-rate-limited-key",
		Status:   common.ChannelStatusEnabled,
		Group:    "default",
		Models:   "dispatch-test",
		Priority: &priority,
	}
	require.NoError(t, DB.Create(channel).Error)
	require.NoError(t, DB.Create(&Ability{
		Group:     "default",
		Model:     "dispatch-test",
		ChannelId: channel.Id,
		Enabled:   true,
		Priority:  &priority,
		Weight:    100,
	}).Error)

	channel.SetMonitorTempBlockInfo(ChannelMonitorTempBlockInfo{
		Blocked:          true,
		OriginalPriority: priority,
		OriginalWeight:   100,
		LastTestStatus:   429,
	})
	require.NoError(t, DB.Model(&Channel{}).Where("id = ?", channel.Id).Updates(map[string]interface{}{
		"other_info": channel.OtherInfo,
	}).Error)

	selected, err := GetChannel("default", "dispatch-test", 0, nil)
	require.NoError(t, err)
	assert.Nil(t, selected)
}

func TestUpdateChannelPriorityFromMonitorSynchronizesDispatchState(t *testing.T) {
	truncateTables(t)

	initialPriority := int64(100)
	channel := &Channel{
		Name:     "monitor-priority-link",
		Key:      "test-key",
		Status:   common.ChannelStatusManuallyDisabled,
		Priority: &initialPriority,
	}
	require.NoError(t, DB.Create(channel).Error)
	require.NoError(t, DB.Create(&Ability{
		Group:     "default",
		Model:     "test-model",
		ChannelId: channel.Id,
		Enabled:   false,
		Priority:  &initialPriority,
	}).Error)

	require.NoError(t, UpdateChannelPriorityFromMonitor(channel.Id, 37))

	var updatedChannel Channel
	require.NoError(t, DB.First(&updatedChannel, channel.Id).Error)
	assert.EqualValues(t, 37, updatedChannel.GetPriority())
	require.NotNil(t, updatedChannel.Weight)
	assert.EqualValues(t, 37, *updatedChannel.Weight)
	assert.Equal(t, common.ChannelStatusEnabled, updatedChannel.Status)

	var updatedAbility Ability
	require.NoError(t, DB.Where("channel_id = ?", channel.Id).First(&updatedAbility).Error)
	require.NotNil(t, updatedAbility.Priority)
	assert.EqualValues(t, 37, *updatedAbility.Priority)
	assert.EqualValues(t, 37, updatedAbility.Weight)
	assert.True(t, updatedAbility.Enabled)

	require.NoError(t, UpdateChannelPriorityFromMonitor(channel.Id, -1))
	require.NoError(t, DB.First(&updatedChannel, channel.Id).Error)
	require.NotNil(t, updatedChannel.Weight)
	assert.EqualValues(t, -1, updatedChannel.GetPriority())
	assert.Zero(t, *updatedChannel.Weight)

	require.NoError(t, DB.Where("channel_id = ?", channel.Id).First(&updatedAbility).Error)
	require.NotNil(t, updatedAbility.Priority)
	assert.EqualValues(t, -1, *updatedAbility.Priority)
	assert.Zero(t, updatedAbility.Weight)
	assert.False(t, updatedAbility.Enabled)
}
