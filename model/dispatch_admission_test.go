package model

import (
	"fmt"
	"strconv"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestDispatchAdmissionPriorityAndFallback(t *testing.T) {
	for _, cached := range []bool{false, true} {
		t.Run(fmt.Sprintf("cache=%t", cached), func(t *testing.T) {
			truncateTables(t)
			monitor := operation_setting.GetChannelMonitorSetting()
			previous, memory := *monitor, common.MemoryCacheEnabled
			monitor.DynamicPriorityEnabled = false
			monitor.MainFlowEnabled = false
			common.MemoryCacheEnabled = cached
			t.Cleanup(func() { *monitor = previous; common.MemoryCacheEnabled = memory; ResetChannelDynamicPriorityCache() })
			ResetChannelDynamicPriorityCache()
			p := dispatchCapacityFixture(t, operation_setting.DispatchLimit{}, operation_setting.DispatchLimit{})
			p.Groups = []string{"dispatch-scope"}
			ids := []int{}
			for _, priority := range []int64{20, 10, -1} {
				ch := &Channel{Name: fmt.Sprintf("admission-%d", priority), Key: "test", Status: common.ChannelStatusEnabled, Group: p.Groups[0], Models: "dispatch-probe", Priority: &priority}
				require.NoError(t, DB.Create(ch).Error)
				require.NoError(t, ch.AddAbilities(DB))
				p.Channels[strconv.Itoa(ch.Id)] = operation_setting.DispatchLimit{Concurrency: 1}
				ids = append(ids, ch.Id)
			}
			if cached {
				InitChannelCache()
			}
			pick := func(label string, want int) *DispatchRequest {
				req := &DispatchRequest{Policy: p, RequestID: t.Name() + label}
				t.Cleanup(func() { req.EndAdmission("cancel"); req.Release() })
				selected, err := SelectDispatchChannel(p.Groups[0], "dispatch-probe", 0, nil, nil, req)
				require.NoError(t, err)
				if want == 0 {
					require.Nil(t, selected)
					assert.Equal(t, "concurrency", req.BlockedReason)
				} else {
					require.NotNil(t, selected)
					assert.Equal(t, want, selected.Id)
					assert.Equal(t, want, req.AdmittedID)
				}
				return req
			}
			first := pick("first", ids[0])
			second := pick("second", ids[1])
			_, rows := DispatchEvents(second.RequestID)
			require.GreaterOrEqual(t, len(rows), 2)
			assert.Equal(t, "candidate", rows[0].Action)
			assert.Equal(t, ids[1], rows[0].ChannelID)
			assert.Equal(t, "concurrency", rows[1].Reason)
			assert.Equal(t, ids[0], rows[1].ChannelID)
			pick("full", 0)
			first.EndAdmission("cancel")
			first.Release()
			pick("free", ids[0])
			unscoped := &DispatchRequest{Policy: p, Group: "excluded"}
			assert.Empty(t, unscoped.Admit(ids[0], false))
			assert.Zero(t, unscoped.AdmittedID)
		})
	}
}

func TestDispatchPrimaryAndSecondaryShares(t *testing.T) {
	original := *operation_setting.GetChannelMonitorSetting()
	t.Cleanup(func() { operation_setting.UpdateChannelMonitorSetting(original) })
	s := operation_setting.DefaultChannelMonitorSetting()
	s.MainFlowEnabled = true
	s.MainFlowChannelIds = []int{60111}
	s.SecondaryFlowChannelIds = []int{60112}
	s.MainFlowHealthyShare = 75
	operation_setting.UpdateChannelMonitorSetting(s)
	p := operation_setting.DefaultDispatchPolicy()
	p.Enabled = true
	req := &DispatchRequest{Policy: &p}
	options := []MainFlowDispatchCandidate{
		{ChannelId: 60111, ModelName: "dispatch-cold-start", EffectivePriority: 50},
		{ChannelId: 60112, ModelName: "dispatch-cold-start", EffectivePriority: 100},
	}
	for _, tc := range []struct {
		draw float64
		id   int
	}{{0, 60111}, {0.7499, 60111}, {0.75, 60112}, {0.999, 60112}} {
		result, _ := dispatchEligible(options, req, &s, tc.draw)
		require.Len(t, result, 1)
		assert.Equal(t, tc.id, result[0].ChannelId)
	}
}

func TestDispatchSoftOverflowKeepsLastAvailableRoute(t *testing.T) {
	p := dispatchCapacityFixture(t, operation_setting.DispatchLimit{Concurrency: 2}, operation_setting.DispatchLimit{})
	p.OverflowPercent = 50
	active := &DispatchRequest{Policy: p}
	require.Empty(t, active.Admit(1, false))
	defer active.EndAdmission("cancel")
	candidates := []MainFlowDispatchCandidate{{ChannelId: 1, ModelName: "test"}, {ChannelId: 2, ModelName: "test"}}
	req := &DispatchRequest{Policy: p}
	defer req.Release()
	assert.Equal(t, 2, selectDispatchChannel(candidates, req))
	assert.Equal(t, 1, selectDispatchChannel(candidates[:1], req))
}

func TestDispatchTPMReservationBeforeRelay(t *testing.T) {
	p := dispatchCapacityFixture(t, operation_setting.DispatchLimit{TPM: 50}, operation_setting.DispatchLimit{TPM: 40})
	request := &DispatchRequest{Policy: p, ReserveTokens: 20}
	require.Empty(t, request.Admit(1, false))
	require.Equal(t, "pool_tpm", request.Lease.Reestimate(41))
	row := DispatchCapacitySnapshot(p)["1"]
	assert.Equal(t, int64(20), row.TPM)
	assert.Equal(t, int64(20), row.PoolTPM)
	require.Empty(t, request.Lease.Reestimate(40))
	_, why := DispatchAvailability(p, 2, 1)
	assert.Equal(t, "pool_tpm", why)
	request.EndAdmission("cancel")
	row = DispatchCapacitySnapshot(p)["1"]
	assert.Zero(t, row.PoolTPM)
	assert.Zero(t, row.TPM)
	assert.Zero(t, row.RPM)
}

func TestDispatchKeyContinuity(t *testing.T) {
	ch := &Channel{Id: 53, Key: "example-a\nexample-b"}
	ch.ChannelInfo.IsMultiKey = true
	d := &DispatchRequest{Session: t.Name(), AdmittedID: ch.Id}
	scope := d.keyScope()
	t.Cleanup(func() { dispatchKeyBindings.Delete(scope) })
	key, _, e := d.GetSessionEnabledKey(ch, "")
	require.Nil(t, e)
	ch.Key = "example-b\nexample-a"
	again, index, e := d.GetSessionEnabledKey(ch, "")
	require.Nil(t, e)
	assert.Equal(t, key, again)
	alternate, _, e := d.GetSessionEnabledKey(ch, key)
	require.Nil(t, e)
	assert.NotEqual(t, key, alternate)
	d.EndAdmission("success")
	next := &DispatchRequest{Session: t.Name(), AdmittedID: ch.Id}
	confirmed, otherIndex, e := next.GetSessionEnabledKey(ch, "")
	require.Nil(t, e)
	assert.Equal(t, alternate, confirmed)
	require.NotEqual(t, index, otherIndex)
	ch.ChannelInfo.MultiKeyStatusList = map[int]int{otherIndex: common.ChannelStatusManuallyDisabled}
	afterDisable, _, e := next.GetSessionEnabledKey(ch, "")
	require.Nil(t, e)
	assert.Equal(t, key, afterDisable)
}
