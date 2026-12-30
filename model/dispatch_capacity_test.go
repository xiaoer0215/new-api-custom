package model

import (
	"context"
	"testing"
	"testing/synctest"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func dispatchCapacityFixture(t *testing.T, channel, pool operation_setting.DispatchLimit) *operation_setting.DispatchPolicy {
	t.Helper()
	oldRedisEnabled := common.RedisEnabled
	common.RedisEnabled = false
	t.Cleanup(func() { common.RedisEnabled = oldRedisEnabled })
	// Scope the ledger (including any queue wakeup channels) to this test's clock.
	dispatchCapacity.Lock()
	previous, next := dispatchCapacity.states, dispatchCapacity.nextSweep
	dispatchCapacity.states = make(map[capacityKey]*capacityState)
	dispatchCapacity.nextSweep = time.Time{}
	dispatchCapacity.Unlock()
	t.Cleanup(func() {
		dispatchCapacity.Lock()
		dispatchCapacity.states, dispatchCapacity.nextSweep = previous, next
		dispatchCapacity.Unlock()
	})
	p := operation_setting.DefaultDispatchPolicy()
	p.Enabled = true
	channel.Pool = "shared"
	p.Channels["1"] = channel
	p.Channels["2"] = channel
	p.Pools["shared"] = pool
	p.QueueSize = 1
	p.RecoverySuccess = 2
	return &p
}

func TestDispatchCapacityWithoutChannelOverrides(t *testing.T) {
	for _, backend := range []string{"local", "redis"} {
		t.Run(backend, func(t *testing.T) {
			p := dispatchCapacityFixture(t, operation_setting.DispatchLimit{}, operation_setting.DispatchLimit{})
			p.Channels = map[string]operation_setting.DispatchLimit{}
			if backend == "redis" {
				setupDispatchRedisTest(t)
			}
			// The dashboard supplies the eligible channel IDs when reading load.
			view := *p
			view.Channels = map[string]operation_setting.DispatchLimit{"7": {}}

			first, reason := AcquireDispatchCapacity(t.Context(), p, 7, 30, false)
			require.Empty(t, reason)
			require.NotNil(t, first)
			defer first.Finish(0, "cancel")
			second, reason := AcquireDispatchCapacity(t.Context(), p, 7, 20, false)
			require.Empty(t, reason)
			require.NotNil(t, second)
			defer second.Finish(0, "cancel")
			row := DispatchCapacitySnapshot(&view)["7"]
			assert.Equal(t, 2, row.InFlight)
			assert.Zero(t, row.EffectiveConcurrency)
			assert.Equal(t, 2, row.RPM)
			assert.Equal(t, int64(50), row.TPM)

			first.Finish(12, "success")
			second.Finish(0, "cancel")
			row = DispatchCapacitySnapshot(&view)["7"]
			assert.Zero(t, row.InFlight)
			assert.Equal(t, 1, row.RPM)
			assert.Equal(t, int64(12), row.TPM)
			assert.Empty(t, p.Channels)

			CooldownDispatchCapacity(p, 7, false)
			blocked, reason := AcquireDispatchCapacity(t.Context(), p, 7, 1, false)
			assert.Nil(t, blocked)
			assert.Equal(t, "cooldown", reason)
		})
	}
}

func TestDispatchCapacityDefaultChannelRetainsRecoveryProbe(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		p := dispatchCapacityFixture(t, operation_setting.DispatchLimit{}, operation_setting.DispatchLimit{})
		CooldownDispatchCapacity(p, 7, false)
		<-time.After(time.Hour)
		probe, reason := AcquireDispatchCapacity(t.Context(), p, 7, 1, false)
		require.Empty(t, reason)
		require.NotNil(t, probe)
		defer probe.Finish(1, "success")
		_, reason = AcquireDispatchCapacity(t.Context(), p, 7, 1, false)
		assert.Equal(t, "concurrency", reason)
	})
}

func TestDispatchCapacityLastSlot(t *testing.T) {
	p := dispatchCapacityFixture(t, operation_setting.DispatchLimit{Concurrency: 2}, operation_setting.DispatchLimit{Concurrency: 1})
	type result struct {
		lease  *DispatchLease
		reason string
	}
	results := make(chan result, 2)
	for _, channel := range []int{1, 2} {
		go func() {
			lease, reason := AcquireDispatchCapacity(t.Context(), p, channel, 10, false)
			results <- result{lease, reason}
		}()
	}
	a, b := <-results, <-results
	if a.lease == nil {
		a, b = b, a
	}
	require.NotNil(t, a.lease)
	require.Empty(t, a.reason)
	require.Nil(t, b.lease)
	require.Equal(t, "pool_concurrency", b.reason)
	state := DispatchCapacitySnapshot(p)
	assert.Equal(t, 1, state["1"].PoolInFlight)
	assert.Equal(t, 1, state["1"].InFlight+state["2"].InFlight)
	assert.Equal(t, 1, state["2"].PoolRPM)
	a.lease.Finish(7, "success")
	a.lease.Finish(0, "cancel")
	b.lease.Finish(0, "cancel")
	state = DispatchCapacitySnapshot(p)
	assert.Zero(t, state["1"].PoolInFlight)
	assert.Equal(t, int64(7), state["1"].PoolTPM)
	assert.Equal(t, 1, state["2"].PoolRPM)
}

func TestDispatchCapacityRollingUsage(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		p := dispatchCapacityFixture(t, operation_setting.DispatchLimit{RPM: 1, TPM: 100}, operation_setting.DispatchLimit{RPM: 2, TPM: 120})
		_, reason := DispatchAvailability(p, 1, 101)
		assert.Equal(t, "tpm", reason)
		unused, reason := AcquireDispatchCapacity(t.Context(), p, 1, 100, false)
		require.Empty(t, reason)
		unused.Finish(-1, "cancel")
		one, reason := AcquireDispatchCapacity(t.Context(), p, 1, 95, false)
		require.Empty(t, reason)
		one.Finish(70, "success")
		_, reason = DispatchAvailability(p, 1, 0)
		assert.Equal(t, "rpm", reason)
		load, reason := DispatchAvailability(p, 2, 50)
		assert.Empty(t, reason)
		assert.InDelta(t, 70.0/120, load, 1e-8)
		_, reason = AcquireDispatchCapacity(t.Context(), p, 2, 51, true)
		assert.Equal(t, "pool_tpm", reason)
		two, reason := AcquireDispatchCapacity(t.Context(), p, 2, 50, false)
		require.Empty(t, reason)
		two.Finish(-1, "neutral")
		state := DispatchCapacitySnapshot(p)
		assert.Equal(t, int64(120), state["1"].PoolTPM)
		assert.Equal(t, 2, state["2"].PoolRPM)
		p.Channels["1"] = operation_setting.DispatchLimit{Pool: "shared"}
		_, reason = DispatchAvailability(p, 1, 1)
		assert.Equal(t, "pool_rpm", reason)
		<-time.After(time.Minute)
		load, reason = DispatchAvailability(p, 1, 1)
		assert.Zero(t, load)
		assert.Empty(t, reason)
		assert.Zero(t, DispatchCapacitySnapshot(p)["2"].PoolTPM)
	})
}

func TestDispatchCapacityLongStreamPoolRemap(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		p := dispatchCapacityFixture(t, operation_setting.DispatchLimit{}, operation_setting.DispatchLimit{TPM: 50})
		stream, reason := AcquireDispatchCapacity(t.Context(), p, 1, 40, false)
		require.Empty(t, reason)
		<-time.After(61 * time.Second)
		p.Channels["1"] = operation_setting.DispatchLimit{}
		next, reason := AcquireDispatchCapacity(t.Context(), p, 2, 20, false)
		require.Empty(t, reason)
		stream.Finish(35, "success")
		state := DispatchCapacitySnapshot(p)
		assert.Equal(t, 1, state["2"].PoolInFlight)
		assert.Equal(t, 1, state["2"].PoolRPM)
		assert.Equal(t, int64(55), state["2"].PoolTPM)
		assert.Zero(t, state["1"].PoolTPM)
		_, reason = DispatchAvailability(p, 2, 0)
		assert.Equal(t, "pool_tpm", reason)
		next.Finish(0, "cancel")
		assert.Equal(t, int64(35), DispatchCapacitySnapshot(p)["2"].PoolTPM)
	})
}

func TestDispatchCapacityQueue(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		p := dispatchCapacityFixture(t, operation_setting.DispatchLimit{}, operation_setting.DispatchLimit{Concurrency: 1})
		first, reason := AcquireDispatchCapacity(t.Context(), p, 1, 1, false)
		require.Empty(t, reason)
		ctx, cancel := context.WithCancel(t.Context())
		defer cancel()
		var queued *DispatchLease
		var rejection string
		go func() { queued, rejection = AcquireDispatchCapacity(ctx, p, 2, 1, true) }()
		synctest.Wait()
		assert.Equal(t, 1, DispatchCapacitySnapshot(p)["2"].Waiting)
		_, reason = AcquireDispatchCapacity(t.Context(), p, 1, 1, true)
		assert.Equal(t, "queue_full", reason)
		_, reason = AcquireDispatchCapacity(t.Context(), p, 2, 1, false)
		assert.Equal(t, "pool_concurrency", reason)
		cancel()
		synctest.Wait()
		require.Nil(t, queued)
		assert.Equal(t, "canceled", rejection)
		assert.Zero(t, DispatchCapacitySnapshot(p)["2"].Waiting)
		_, reason = AcquireDispatchCapacity(t.Context(), p, 2, 1, true)
		assert.Equal(t, "queue_timeout", reason)
		assert.Zero(t, DispatchCapacitySnapshot(p)["2"].Waiting)
		go func() { queued, rejection = AcquireDispatchCapacity(t.Context(), p, 2, 1, true) }()
		synctest.Wait()
		first.Finish(2, "success")
		synctest.Wait()
		require.NotNil(t, queued)
		require.Empty(t, rejection)
		assert.Equal(t, 2, DispatchCapacitySnapshot(p)["1"].PoolRPM)
		queued.Finish(2, "success")
	})
}

func TestDispatchCapacityCooldownAndRamp(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		p := dispatchCapacityFixture(t, operation_setting.DispatchLimit{Concurrency: 50}, operation_setting.DispatchLimit{Concurrency: 50})
		stale, reason := AcquireDispatchCapacity(t.Context(), p, 2, 0, false)
		require.Empty(t, reason)
		CooldownDispatchCapacity(p, 1, true)
		_, reason = DispatchAvailability(p, 2, 1)
		assert.Equal(t, "pool_cooldown", reason)
		assert.Greater(t, DispatchCapacitySnapshot(p)["1"].CooldownUntil, time.Now().Unix())
		<-time.After(time.Minute)
		stale.Finish(0, "success")
		probe, reason := AcquireDispatchCapacity(t.Context(), p, 2, 1, false)
		require.Empty(t, reason)
		_, reason = DispatchAvailability(p, 1, 0)
		assert.Equal(t, "pool_concurrency", reason)
		probe.Finish(0, "failure")
		_, reason = DispatchAvailability(p, 1, 0)
		assert.Equal(t, "pool_cooldown", reason)
		<-time.After(time.Minute)
		for _, limit := range []int{1, 5, 15, 30} {
			assert.Equal(t, limit, DispatchCapacitySnapshot(p)["1"].EffectiveConcurrency)
			probe, reason = AcquireDispatchCapacity(t.Context(), p, 1, 1, false)
			require.Empty(t, reason)
			probe.Finish(1, "success")
			assert.Equal(t, limit, DispatchCapacitySnapshot(p)["2"].EffectiveConcurrency)
			probe, reason = AcquireDispatchCapacity(t.Context(), p, 2, 1, false)
			require.Empty(t, reason)
			probe.Finish(1, "success")
		}
		assert.Equal(t, 50, DispatchCapacitySnapshot(p)["2"].EffectiveConcurrency)
		CooldownDispatchCapacity(p, 1, false)
		_, reason = DispatchAvailability(p, 1, 1)
		assert.Equal(t, "cooldown", reason)
		_, reason = DispatchAvailability(p, 2, 1)
		assert.Empty(t, reason)
		p.RecoveryEnabled = false
		_, reason = DispatchAvailability(p, 1, 1)
		assert.Empty(t, reason)
	})
}

func TestDispatchCapacityFlags(t *testing.T) {
	p := dispatchCapacityFixture(t, operation_setting.DispatchLimit{Concurrency: 1}, operation_setting.DispatchLimit{Concurrency: 2})
	active, reason := AcquireDispatchCapacity(t.Context(), p, 1, 0, false)
	require.Empty(t, reason)
	defer active.Finish(0, "success")
	p.QueueEnabled = false
	_, reason = AcquireDispatchCapacity(t.Context(), p, 1, 0, true)
	assert.Equal(t, "concurrency", reason)
	p.CapacityEnabled = false
	load, reason := DispatchAvailability(p, 1, 0)
	assert.Equal(t, 0.5, load)
	assert.Empty(t, reason)
	p.PoolEnabled = false
	load, reason = DispatchAvailability(p, 1, 0)
	assert.Equal(t, -1.0, load)
	assert.Empty(t, reason)
	p.Enabled = false
	lease, reason := AcquireDispatchCapacity(t.Context(), p, 1, 0, false)
	assert.Nil(t, lease)
	assert.Empty(t, reason)
}

func TestDispatchCapacityIdleChannelStillNeedsProbe(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		p := dispatchCapacityFixture(t, operation_setting.DispatchLimit{Concurrency: 8}, operation_setting.DispatchLimit{})
		p.RecoverySuccess = 1
		CooldownDispatchCapacity(p, 1, false)
		<-time.After(time.Hour)
		assert.Equal(t, 1, DispatchCapacitySnapshot(p)["1"].EffectiveConcurrency)
		probe, reason := AcquireDispatchCapacity(t.Context(), p, 1, 1, false)
		require.Empty(t, reason)
		_, reason = AcquireDispatchCapacity(t.Context(), p, 1, 1, false)
		assert.Equal(t, "concurrency", reason)
		probe.Finish(1, "success")
		assert.Equal(t, 2, DispatchCapacitySnapshot(p)["1"].EffectiveConcurrency)
	})
}
