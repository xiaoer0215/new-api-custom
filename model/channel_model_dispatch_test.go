package model

import (
	"testing"
	"testing/synctest"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestChannelModelDispatchBlockLifecycle(t *testing.T) {
	truncateTables(t)
	original := *operation_setting.GetChannelMonitorSetting()
	operation_setting.UpdateChannelMonitorSetting(operation_setting.DefaultChannelMonitorSetting())
	t.Cleanup(func() {
		ResolveChannelMonitorModelDispatchBlock(901, "gpt-test", time.Now(), "/v1/responses")
		operation_setting.UpdateChannelMonitorSetting(original)
		ResetChannelDynamicPriorityCache()
	})

	ResolveChannelMonitorModelDispatchBlock(901, "gpt-test", time.Now(), "/v1/responses")
	assert.False(t, IsChannelMonitorModelCircuitOpen(901, "gpt-test"))
	oldProbe := time.Now().Add(-time.Second)
	BlockChannelMonitorModelDispatch(901, "gpt-test", "/v1/responses")
	assert.True(t, IsChannelMonitorModelCircuitOpen(901, "gpt-test"))
	assert.True(t, IsChannelMonitorModelCircuitOpen(901, "gpt-test@temperature:1"))
	assert.False(t, IsChannelMonitorModelCircuitOpen(901, "other-model"))
	assert.False(t, IsChannelMonitorModelCircuitOpen(902, "gpt-test"))
	name, endpoint := GetChannelMonitorProbe(901)
	assert.Equal(t, "gpt-test", name)
	assert.Equal(t, "/v1/responses", endpoint)
	ResetChannelDynamicPriorityCache()
	assert.True(t, IsChannelMonitorModelCircuitOpen(901, "gpt-test"), "statistics refresh cannot clear an active block")
	ResolveChannelMonitorModelDispatchBlock(901, "gpt-test", oldProbe, "/v1/responses")
	assert.True(t, IsChannelMonitorModelCircuitOpen(901, "gpt-test"), "an older probe cannot clear a later failure")
	ResolveChannelMonitorModelDispatchBlock(901, "gpt-test", time.Now(), "/v1/responses")
	assert.False(t, IsChannelMonitorModelCircuitOpen(901, "gpt-test"))

	synctest.Test(t, func(t *testing.T) {
		BlockChannelMonitorModelDispatch(901, "gpt-test", "/v1/responses")
		time.Sleep(5*time.Minute - time.Second)
		assert.Equal(t, "/v1/responses", ChannelMonitorModelDispatchEndpoint(901, "gpt-test"))
		time.Sleep(time.Second)
		assert.Empty(t, ChannelMonitorModelDispatchEndpoint(901, "gpt-test"))
	})
	assert.False(t, IsChannelMonitorModelCircuitOpen(901, "gpt-test"), "cooldown expiry restores eligibility without a probe")
	name, _ = GetChannelMonitorProbe(901)
	assert.Empty(t, name)
}

func TestChannelModelDispatchBlockFiltersCacheAndDatabaseSelection(t *testing.T) {
	truncateTables(t)
	originalMemory := common.MemoryCacheEnabled
	originalSetting := *operation_setting.GetChannelMonitorSetting()
	operation_setting.UpdateChannelMonitorSetting(operation_setting.DefaultChannelMonitorSetting())
	t.Cleanup(func() {
		common.MemoryCacheEnabled = originalMemory
		ResolveChannelMonitorModelDispatchBlock(901, "model-a", time.Now(), "/v1/responses")
		operation_setting.UpdateChannelMonitorSetting(originalSetting)
		ResetChannelDynamicPriorityCache()
	})
	for _, id := range []int{901, 902} {
		ch := Channel{Id: id, Name: "dispatch", Key: "test", Status: common.ChannelStatusEnabled, Group: "default", Models: "model-a,model-b", Weight: common.GetPointer(uint(100))}
		require.NoError(t, DB.Create(&ch).Error)
		for _, name := range []string{"model-a", "model-b"} {
			require.NoError(t, DB.Create(&Ability{ChannelId: id, Group: "default", Model: name, Enabled: true, Weight: 100}).Error)
		}
	}
	BlockChannelMonitorModelDispatch(901, "model-a", "/v1/responses")
	for _, memory := range []bool{false, true} {
		common.MemoryCacheEnabled = memory
		InitChannelCache()
		selected, err := GetRandomSatisfiedChannel("default", "model-a", 0, nil)
		require.NoError(t, err)
		require.NotNil(t, selected)
		assert.Equal(t, 902, selected.Id)
		selected, err = GetRandomSatisfiedChannel("default", "model-a@temperature:1", 0, nil)
		require.NoError(t, err)
		require.NotNil(t, selected)
		assert.Equal(t, 902, selected.Id, "request modifiers do not bypass a paused model")
		selected, err = GetRandomSatisfiedChannel("default", "model-b", 0, nil, map[int]struct{}{902: {}})
		require.NoError(t, err)
		require.NotNil(t, selected)
		assert.Equal(t, 901, selected.Id, "another model on the blocked channel remains eligible")
	}
	candidates := []MainFlowDispatchCandidate{
		{ChannelId: 901, ModelName: "model-a", Weight: 100, EffectivePriority: 0},
		{ChannelId: 902, ModelName: "model-a", Weight: 100, EffectivePriority: 0},
	}
	selected := SelectMainFlowDispatchChannelIDs(candidates, 0)
	assert.Equal(t, map[int]struct{}{902: {}}, selected, "main-flow selection returns the only healthy candidate")
}

func TestChannelModelDispatchBlockMonitorScope(t *testing.T) {
	truncateTables(t)
	original := *operation_setting.GetChannelMonitorSetting()
	setting := operation_setting.DefaultChannelMonitorSetting()
	setting.MainFlowEnabled = false
	operation_setting.UpdateChannelMonitorSetting(setting)
	t.Cleanup(func() {
		ResolveChannelMonitorModelDispatchBlock(901, "model-a", time.Now(), "/v1/responses")
		ResolveChannelMonitorModelDispatchBlock(901, "model-b", time.Now(), "/v1/responses")
		operation_setting.UpdateChannelMonitorSetting(original)
		ResetChannelDynamicPriorityCache()
	})
	channel := Channel{Id: 901, Name: "dispatch", Key: "test", Status: common.ChannelStatusEnabled, Group: "default", Models: "model-a,model-b"}
	require.NoError(t, DB.Create(&channel).Error)
	BlockChannelMonitorModelDispatch(901, "model-a", "/v1/responses")
	status, err := BuildChannelMonitorStatus(ChannelMonitorQuery{Window: "24h", OnlyAbnormal: true})
	require.NoError(t, err)
	require.Len(t, status.Channels, 1)
	assert.Equal(t, []string{"model-a"}, status.Channels[0].PausedModels)
	assert.NotEqual(t, "request_error_circuit", status.Channels[0].DispatchMode, "unrelated model still serves traffic")
	require.Len(t, status.DynamicPriority, 1)
	assert.Equal(t, []string{"model-a"}, status.DynamicPriority[0].PausedModels)
	status, err = BuildChannelMonitorStatus(ChannelMonitorQuery{Window: "24h", Model: "model-a"})
	require.NoError(t, err)
	require.Len(t, status.Channels, 1)
	assert.Equal(t, "request_error_circuit", status.Channels[0].DispatchMode)
	assert.Equal(t, "red", status.Channels[0].Status)
	assert.Zero(t, status.Channels[0].DispatchScore)
	require.Len(t, status.DynamicPriority, 1)
	assert.Equal(t, "request_error_circuit", status.DynamicPriority[0].DispatchMode)
	assert.Zero(t, status.DynamicPriority[0].TrafficShare)
	assert.Equal(t, "request_error_circuit", GetChannelMainFlowScheduleInfoForModel(901, 100, "model-a").DispatchMode)
	mainFlowSetting := *operation_setting.GetChannelMonitorSetting()
	mainFlowSetting.MainFlowEnabled = true
	mainFlowSetting.MainFlowChannelIds = []int{901, 902}
	operation_setting.UpdateChannelMonitorSetting(mainFlowSetting)
	shareStats := map[int]*ChannelMonitorChannelStats{
		901: {ChannelId: 901, Group: "default", ChannelStatus: common.ChannelStatusEnabled, ConfigPriority: 0, EffectivePriority: 0,
			FlowRole: operation_setting.ChannelMonitorFlowRolePrimary, DispatchMode: "request_error_circuit", Status: "red"},
		902: {ChannelId: 902, Group: "default", ChannelStatus: common.ChannelStatusEnabled, ConfigPriority: 0, EffectivePriority: 0,
			FlowRole: operation_setting.ChannelMonitorFlowRolePrimary, DispatchMode: "normal", Status: "green", DispatchScore: 90},
	}
	applyChannelMonitorMainFlowStandbyShares(shareStats, "default")
	assert.Equal(t, "request_error_circuit", shareStats[901].DispatchMode, "standby allocation must preserve a fully paused channel")

	BlockChannelMonitorModelDispatch(901, "model-b", "/v1/responses")
	status, err = BuildChannelMonitorStatus(ChannelMonitorQuery{Window: "24h"})
	require.NoError(t, err)
	require.Len(t, status.Channels, 1)
	assert.Equal(t, "request_error_circuit", status.Channels[0].DispatchMode)
	assert.Equal(t, []string{"model-a", "model-b"}, status.Channels[0].PausedModels)
}
