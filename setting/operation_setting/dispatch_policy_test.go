package operation_setting

import (
	"fmt"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestDispatchTuningValidation(t *testing.T) {
	p := DefaultDispatchPolicy()
	tuning := DispatchGroupTuning{LatencyMultiple: 2.5, MinSuccess: 98, PriceTolerance: 0, Weights: DispatchScoreWeights{Capacity: 80, Cost: 20}}
	p.GroupTuning = map[string]DispatchGroupTuning{"A": tuning}
	require.NoError(t, p.Validate())
	for _, invalid := range []DispatchGroupTuning{
		{LatencyMultiple: .99, Weights: tuning.Weights},
		{LatencyMultiple: 2, MinSuccess: 101, Weights: tuning.Weights},
		{LatencyMultiple: 2, PriceTolerance: -1, Weights: tuning.Weights},
		{LatencyMultiple: 2, Weights: DispatchScoreWeights{Capacity: 99}},
		{LatencyMultiple: 2, Weights: DispatchScoreWeights{Capacity: 101, Cost: -1}},
		{LatencyMultiple: 2, Weights: DispatchScoreWeights{Quality: 101}},
	} {
		p.GroupTuning["A"] = invalid
		assert.Error(t, p.Validate())
	}
}

func TestDispatchPolicyGroupStrategyDefaultsAndValidation(t *testing.T) {
	policy := DefaultDispatchPolicy()
	assert.Equal(t, DispatchGroupStrategyValue, policy.StrategyForGroup("new-group"))

	policy.GroupStrategies["budget"] = DispatchGroupStrategyCost
	assert.Equal(t, DispatchGroupStrategyCost, policy.StrategyForGroup("budget"))
	require.NoError(t, policy.Validate())

	policy.GroupStrategies["budget"] = "cheapest"
	assert.Error(t, policy.Validate())
}

func TestDispatchAutomaticPoolsGroupOnlyMatchingSingleKeys(t *testing.T) {
	base := DispatchUpstreamIdentity{ChannelID: 1, Type: 2, BaseURL: "https://UPSTREAM.example/v1/", Key: "same-key"}
	want := DispatchUpstreamPoolName(base)
	require.NotEmpty(t, want)
	assert.Equal(t, want, DispatchUpstreamPoolName(DispatchUpstreamIdentity{
		ChannelID: 2, Type: base.Type, BaseURL: "https://upstream.example/v1", Key: base.Key,
	}))
	for name, changed := range map[string]DispatchUpstreamIdentity{
		"provider":   {ChannelID: 2, Type: base.Type + 1, BaseURL: base.BaseURL, Key: base.Key},
		"endpoint":   {ChannelID: 2, Type: base.Type, BaseURL: "https://other.example/v1", Key: base.Key},
		"credential": {ChannelID: 2, Type: base.Type, BaseURL: base.BaseURL, Key: "different-key"},
	} {
		t.Run(name, func(t *testing.T) { assert.NotEqual(t, want, DispatchUpstreamPoolName(changed)) })
	}
	assert.Empty(t, DispatchUpstreamPoolName(DispatchUpstreamIdentity{
		ChannelID: 2, Type: base.Type, BaseURL: base.BaseURL, Key: base.Key, MultiKey: true,
	}))
}

func TestReconcileAutomaticDispatchPoolsUsesCurrentMemberCaps(t *testing.T) {
	policy := DefaultDispatchPolicy()
	policy.Channels["1"] = DispatchLimit{Concurrency: 4, RPM: 120, TPM: 900}
	policy.Channels["2"] = DispatchLimit{Concurrency: 10, RPM: 0, TPM: 600}
	identities := []DispatchUpstreamIdentity{
		{ChannelID: 1, Type: 2, BaseURL: "https://upstream.example/v1", Key: "shared"},
		{ChannelID: 2, Type: 2, BaseURL: "https://upstream.example/v1/", Key: "shared"},
	}
	first, changed := ReconcileAutomaticDispatchPools(&policy, identities)
	require.True(t, changed)
	pool := DispatchUpstreamPoolName(identities[0])
	require.True(t, first.AutoPools[pool])
	assert.Equal(t, DispatchLimit{Concurrency: 4, RPM: 120, TPM: 600}, first.Pools[pool])

	first.Channels["1"] = DispatchLimit{Concurrency: 8, RPM: 200, TPM: 1000, Pool: pool, AutoPool: true}
	first.Channels["2"] = DispatchLimit{Concurrency: 10, RPM: 0, TPM: 600, Pool: pool, AutoPool: true}
	first.Channels["3"] = DispatchLimit{Concurrency: 7, RPM: 90, TPM: 500}
	second, changed := ReconcileAutomaticDispatchPools(first, []DispatchUpstreamIdentity{
		identities[0],
		{ChannelID: 3, Type: 2, BaseURL: identities[0].BaseURL, Key: identities[0].Key},
	})
	require.True(t, changed)
	assert.Equal(t, DispatchLimit{Concurrency: 7, RPM: 90, TPM: 500}, second.Pools[pool], "limits follow only the current group members")
	assert.Empty(t, second.Channels["2"].Pool)
	assert.False(t, second.Channels["2"].AutoPool)
}

func TestReconcileAutomaticDispatchPoolsCleansDisabledAndStalePools(t *testing.T) {
	identities := []DispatchUpstreamIdentity{
		{ChannelID: 1, Type: 2, BaseURL: "https://upstream.example", Key: "shared"},
		{ChannelID: 2, Type: 2, BaseURL: "https://upstream.example", Key: "shared"},
	}
	policy := DefaultDispatchPolicy()
	policy.Channels["3"] = DispatchLimit{Pool: "stale-manual", AutoPool: false}
	policy.Pools["stale-manual"] = DispatchLimit{RPM: 10}

	generated, _ := ReconcileAutomaticDispatchPools(&policy, identities)
	pool := DispatchUpstreamPoolName(identities[0])
	require.True(t, generated.AutoPools[pool])

	disabled := *generated
	disabled.AutoPoolEnabled = false
	withoutPools, changed := ReconcileAutomaticDispatchPools(&disabled, identities)
	require.True(t, changed)
	assert.Empty(t, withoutPools.AutoPools)
	assert.NotContains(t, withoutPools.Pools, pool)
	assert.Empty(t, withoutPools.Channels["1"].Pool)
	assert.False(t, withoutPools.Channels["1"].AutoPool)
	assert.Equal(t, DispatchLimit{RPM: 10}, withoutPools.Pools["stale-manual"])
	assert.Equal(t, "stale-manual", withoutPools.Channels["3"].Pool, "manual mappings remain unchanged")

	changedKey := []DispatchUpstreamIdentity{
		identities[0],
		{ChannelID: 2, Type: 2, BaseURL: identities[1].BaseURL, Key: "changed"},
	}
	stale, _ := ReconcileAutomaticDispatchPools(generated, changedKey)
	assert.Empty(t, stale.AutoPools)
	assert.NotContains(t, stale.Pools, pool)
	assert.Empty(t, stale.Channels["1"].Pool)
	assert.Empty(t, stale.Channels["2"].Pool)
}

func TestReconcileAutomaticDispatchPoolsPreservesManualPoolAssignments(t *testing.T) {
	policy := DefaultDispatchPolicy()
	policy.Pools["operator-pool"] = DispatchLimit{Concurrency: 5}
	policy.Channels["1"] = DispatchLimit{Pool: "operator-pool", Concurrency: 7}
	identities := []DispatchUpstreamIdentity{
		{ChannelID: 1, Type: 2, BaseURL: "https://upstream.example", Key: "shared"},
		{ChannelID: 2, Type: 2, BaseURL: "https://upstream.example", Key: "shared"},
	}
	updated, _ := ReconcileAutomaticDispatchPools(&policy, identities)
	assert.Equal(t, "operator-pool", updated.Channels["1"].Pool)
	assert.Equal(t, DispatchLimit{Concurrency: 7, Pool: "operator-pool"}, updated.Channels["1"])
	assert.Empty(t, updated.Channels["2"].Pool)
	assert.Empty(t, updated.AutoPools)
	assert.Equal(t, DispatchLimit{Concurrency: 5}, updated.Pools["operator-pool"])
}

func TestDispatchPolicyAllowsAutomaticPoolCountFromChannelGroups(t *testing.T) {
	policy := DefaultDispatchPolicy()
	for i := 0; i < 5000; i++ {
		name := autoDispatchPoolPrefix + fmt.Sprintf("%08d", i)
		policy.Pools[name] = DispatchLimit{}
		policy.AutoPools[name] = true
	}
	require.NoError(t, policy.Validate())
}
