package model

import (
	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/require"
	"testing"
)

func TestMonitorPermanentBlockSurvivesRecovery(t *testing.T) {
	truncateTables(t)
	channel := &Channel{Name: "permanent-block", Key: "test", Status: common.ChannelStatusEnabled, Group: "default", Models: "test-model", Priority: common.GetPointer(int64(-1)), Weight: common.GetPointer(uint(0))}
	channel.SetMonitorBalance403Info(ChannelMonitorBalance403Info{Blocked: true, OriginalPriority: 100, OriginalWeight: 100})
	channel.SetMonitorTempBlockInfo(ChannelMonitorTempBlockInfo{Blocked: true, OriginalPriority: 100, OriginalWeight: 100})
	require.NoError(t, DB.Create(channel).Error)
	require.NoError(t, UpdateChannelPriorityFromMonitor(channel.Id, -1))
	require.NoError(t, RecordChannelMonitorBalance403Probe(channel.Id, nil, 1))
	require.NoError(t, restoreChannelMonitor429TemporaryBlock(channel.Id, 200, "ok"))
	require.NoError(t, RestoreChannelPriorityAutomatically(channel.Id))
	var stored Channel
	require.NoError(t, DB.First(&stored, channel.Id).Error)
	require.True(t, stored.IsMonitorManuallyBlocked())
	require.EqualValues(t, -1, stored.GetPriority())
	require.Zero(t, stored.GetWeight())
	_, blocked := stored.GetMonitorTempBlockInfo()
	require.False(t, blocked)
	require.NoError(t, UpdateChannelPriorityFromMonitor(channel.Id, 100))
	require.NoError(t, DB.First(&stored, channel.Id).Error)
	require.False(t, stored.IsMonitorManuallyBlocked())
	require.EqualValues(t, 100, stored.GetPriority())
}

func TestMonitorAbnormalExcludesManualControl(t *testing.T) {
	for _, mode := range []string{"excluded", "manual_block", "manual_fuse", "balance_insufficient", "rate_limit_429", "automatic_block"} {
		t.Run(mode, func(t *testing.T) {
			item := &ChannelMonitorChannelStats{Status: "red", DispatchMode: mode}
			require.Equal(t, mode == "balance_insufficient" || mode == "rate_limit_429" || mode == "automatic_block", matchesChannelMonitorFilter(item, ChannelMonitorQuery{OnlyAbnormal: true}))
			require.True(t, matchesChannelMonitorFilter(item, ChannelMonitorQuery{}))
		})
	}
}
