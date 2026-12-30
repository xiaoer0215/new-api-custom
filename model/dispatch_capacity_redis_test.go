package model

import (
	"context"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/alicebob/miniredis/v2"
	"github.com/go-redis/redis/v8"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func setupDispatchRedisTest(t *testing.T) (*miniredis.Miniredis, *redis.Client) {
	t.Helper()
	server := miniredis.RunT(t)
	oldEnabled, oldClient := common.RedisEnabled, common.RDB
	client := redis.NewClient(&redis.Options{Addr: server.Addr()})
	common.RedisEnabled, common.RDB = true, client
	t.Cleanup(func() {
		_ = client.Close()
		common.RedisEnabled, common.RDB = oldEnabled, oldClient
	})
	return server, client
}

func dispatchRedisTestPolicy() *operation_setting.DispatchPolicy {
	p := operation_setting.DefaultDispatchPolicy()
	p.Enabled = true
	p.CapacityEnabled = true
	p.PoolEnabled = true
	p.RecoveryEnabled = false
	p.QueueEnabled = true
	p.QueueSize = 2
	p.WaitMs = 1000
	p.Channels["1"] = operation_setting.DispatchLimit{Pool: "shared"}
	p.Channels["2"] = operation_setting.DispatchLimit{Pool: "shared"}
	p.Pools["shared"] = operation_setting.DispatchLimit{}
	return &p
}

func TestDispatchRedisSharedPoolAcrossClients(t *testing.T) {
	_, client1 := setupDispatchRedisTest(t)
	client2 := redis.NewClient(&redis.Options{Addr: common.RDB.Options().Addr})
	t.Cleanup(func() { _ = client2.Close() })
	p := dispatchRedisTestPolicy()
	p.Pools["shared"] = operation_setting.DispatchLimit{Concurrency: 1, RPM: 10, TPM: 100}

	first, reason := AcquireDispatchCapacity(t.Context(), p, 1, 20, false)
	require.Empty(t, reason)
	require.NotNil(t, first)

	common.RDB = client2
	second, reason := AcquireDispatchCapacity(t.Context(), p, 2, 10, false)
	assert.Nil(t, second)
	assert.Equal(t, "pool_concurrency", reason)

	first.Finish(12, "success")
	second, reason = AcquireDispatchCapacity(t.Context(), p, 2, 10, false)
	require.Empty(t, reason)
	require.NotNil(t, second)
	second.Finish(8, "success")

	state := DispatchCapacitySnapshot(p)
	assert.True(t, state["1"].StateAvailable)
	assert.Equal(t, 0, state["1"].PoolInFlight)
	assert.Equal(t, 2, state["1"].PoolRPM)
	assert.Equal(t, int64(20), state["1"].PoolTPM)
	common.RDB = client1
}

func TestDispatchRedisPreservesFractionalLoadForRanking(t *testing.T) {
	setupDispatchRedisTest(t)
	p := dispatchRedisTestPolicy()
	p.Channels["1"] = operation_setting.DispatchLimit{Pool: "shared", Concurrency: 2}
	p.Pools["shared"] = operation_setting.DispatchLimit{TPM: 100}
	lease, reason := AcquireDispatchCapacity(t.Context(), p, 1, 30, false)
	require.Empty(t, reason)
	require.NotNil(t, lease)
	defer lease.Finish(30, "success")

	hints := DispatchAvailabilityBatch(p, []int{1, 2}, 1)
	for id, want := range map[int]float64{1: 0.5, 2: 0.3} {
		load, why := DispatchAvailability(p, id, 1)
		require.Empty(t, why)
		assert.InDelta(t, want, load, 1e-9)
		assert.Empty(t, hints[id].reason)
		assert.InDelta(t, want, hints[id].load, 1e-9)
	}
}

func TestDispatchRedisSnapshotExpiresIdleUsageAndKeepsActiveLeases(t *testing.T) {
	server, _ := setupDispatchRedisTest(t)
	now := time.Unix(1800000000, 0)
	server.SetTime(now)
	p := dispatchRedisTestPolicy()
	p.Pools["shared"] = operation_setting.DispatchLimit{Concurrency: 2, RPM: 10, TPM: 100}
	first, reason := AcquireDispatchCapacity(t.Context(), p, 1, 30, false)
	require.Empty(t, reason)
	require.NotNil(t, first)
	defer first.Finish(30, "success")
	server.SetTime(now.Add(45 * time.Second))
	second, reason := AcquireDispatchCapacity(t.Context(), p, 2, 20, false)
	require.Empty(t, reason)
	require.NotNil(t, second)
	second.Finish(15, "success")

	server.SetTime(now.Add(time.Minute))
	status := DispatchCapacitySnapshot(p)["1"]
	require.True(t, status.StateAvailable)
	assert.Equal(t, 1, status.InFlight)
	assert.Zero(t, status.RPM)
	assert.Zero(t, status.TPM)
	assert.Equal(t, 1, status.PoolRPM)
	assert.Equal(t, int64(15), status.PoolTPM)

	server.SetTime(now.Add(2 * time.Minute))
	status = DispatchCapacitySnapshot(p)["2"]
	require.True(t, status.StateAvailable)
	assert.Equal(t, 1, status.PoolInFlight)
	assert.Zero(t, status.PoolRPM)
	assert.Zero(t, status.PoolTPM)

	server.SetTime(now.Add(dispatchRedisLeaseTTL))
	status = DispatchCapacitySnapshot(p)["1"]
	require.True(t, status.StateAvailable)
	assert.Zero(t, status.InFlight)
	assert.Zero(t, status.PoolInFlight)
}

func TestDispatchRedisReestimateIsAtomicAndFinishIsIdempotent(t *testing.T) {
	setupDispatchRedisTest(t)
	p := dispatchRedisTestPolicy()
	p.Channels["1"] = operation_setting.DispatchLimit{Pool: "shared", TPM: 30}
	p.Channels["2"] = operation_setting.DispatchLimit{Pool: "shared", TPM: 100}
	p.Pools["shared"] = operation_setting.DispatchLimit{TPM: 50}
	lease, reason := AcquireDispatchCapacity(t.Context(), p, 1, 20, false)
	require.Empty(t, reason)
	other, reason := AcquireDispatchCapacity(t.Context(), p, 2, 30, false)
	require.Empty(t, reason)
	require.NotNil(t, other)

	assert.Equal(t, "pool_tpm", lease.Reestimate(21))
	assert.Empty(t, lease.Reestimate(20))
	lease.Finish(12, "success")
	lease.Finish(0, "cancel")
	assert.ErrorIs(t, lease.Context().Err(), context.Canceled)
	select {
	case <-lease.redisState.renewDone:
	default:
		t.Fatal("finished lease still has an active renewal worker")
	}
	assert.NoError(t, other.Context().Err())

	state := DispatchCapacitySnapshot(p)
	assert.Equal(t, 1, state["2"].PoolInFlight)
	assert.Equal(t, int64(42), state["2"].PoolTPM)
	assert.Equal(t, 2, state["2"].PoolRPM)
	other.Finish(15, "success")
	state = DispatchCapacitySnapshot(p)
	assert.Equal(t, 0, state["2"].PoolInFlight)
	assert.Equal(t, int64(27), state["2"].PoolTPM)
}

func TestDispatchRedisQueueIsSharedAndFIFO(t *testing.T) {
	setupDispatchRedisTest(t)
	p := dispatchRedisTestPolicy()
	p.Pools["shared"] = operation_setting.DispatchLimit{Concurrency: 1}
	first, reason := AcquireDispatchCapacity(t.Context(), p, 1, 1, false)
	require.Empty(t, reason)
	require.NotNil(t, first)

	ctx, cancel := context.WithTimeout(t.Context(), 2*time.Second)
	defer cancel()
	queuedResult := make(chan *DispatchLease, 1)
	queuedReason := make(chan string, 1)
	go func() {
		lease, result := AcquireDispatchCapacity(ctx, p, 2, 1, true)
		queuedResult <- lease
		queuedReason <- result
	}()
	deadline := time.Now().Add(time.Second)
	for {
		state := DispatchCapacitySnapshot(p)["2"]
		if state.Waiting == 1 {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("request did not join the shared queue")
		}
		time.Sleep(5 * time.Millisecond)
	}

	_, reason = AcquireDispatchCapacity(t.Context(), p, 1, 1, false)
	assert.Equal(t, "pool_concurrency", reason)
	first.Finish(1, "success")

	queued := <-queuedResult
	require.Empty(t, <-queuedReason)
	require.NotNil(t, queued)
	queued.Finish(1, "success")
}

func TestDispatchRedisQueueStopsWaitingWhenCooldownStarts(t *testing.T) {
	_, client := setupDispatchRedisTest(t)
	p := dispatchRedisTestPolicy()
	p.WaitMs = 3000
	p.CooldownSeconds = 10
	p.Pools["shared"] = operation_setting.DispatchLimit{Concurrency: 1}
	first, reason := AcquireDispatchCapacity(t.Context(), p, 1, 1, false)
	require.Empty(t, reason)
	require.NotNil(t, first)
	defer first.Finish(1, "success")

	queuedResult := make(chan string, 1)
	go func() {
		_, queuedReason := AcquireDispatchCapacity(t.Context(), p, 2, 1, true)
		queuedResult <- queuedReason
	}()
	deadline := time.Now().Add(time.Second)
	for DispatchCapacitySnapshot(p)["2"].Waiting == 0 {
		if time.Now().After(deadline) {
			t.Fatal("request did not join the shared queue")
		}
		time.Sleep(5 * time.Millisecond)
	}

	CooldownDispatchCapacity(p, 1, true)
	select {
	case reason = <-queuedResult:
		assert.Equal(t, "pool_cooldown", reason)
	case <-time.After(time.Second):
		t.Fatal("queued request did not return after the pool entered cooldown")
	}

	r, _, _ := dispatchRedisPair(p, 2)
	channelQueued, err := client.ZCard(t.Context(), r.channelQueue).Result()
	require.NoError(t, err)
	poolQueued, err := client.ZCard(t.Context(), r.poolQueue).Result()
	require.NoError(t, err)
	assert.Zero(t, channelQueued)
	assert.Zero(t, poolQueued)
}

func TestDispatchRedisReestimateUnknownResultFailsClosed(t *testing.T) {
	tests := []struct {
		name       string
		value      interface{}
		wantReason string
		wantOK     bool
	}{
		{name: "success", value: int64(0), wantOK: true},
		{name: "known limit", value: int64(2), wantReason: "tpm"},
		{name: "unknown code", value: int64(99), wantReason: "shared_state_unavailable"},
		{name: "invalid response type", value: "0", wantReason: "shared_state_unavailable"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			reason, ok := dispatchRedisReestimateOutcome(test.value)
			assert.Equal(t, test.wantReason, reason)
			assert.Equal(t, test.wantOK, ok)
		})
	}
}

func TestDispatchRedisCooldownIsSharedAndGenerationFenced(t *testing.T) {
	setupDispatchRedisTest(t)
	p := dispatchRedisTestPolicy()
	p.RecoveryEnabled = true
	p.RecoverySuccess = 1
	p.CooldownSeconds = 1
	p.Pools["shared"] = operation_setting.DispatchLimit{Concurrency: 50}
	stale, reason := AcquireDispatchCapacity(t.Context(), p, 2, 1, false)
	require.Empty(t, reason)
	CooldownDispatchCapacity(p, 1, true)
	_, reason = DispatchAvailability(p, 2, 1)
	assert.Equal(t, "pool_cooldown", reason)
	time.Sleep(1100 * time.Millisecond)
	stale.Finish(1, "success")
	state := DispatchCapacitySnapshot(p)["2"]
	assert.Equal(t, 1, state.EffectiveConcurrency)
	probe, reason := AcquireDispatchCapacity(t.Context(), p, 1, 1, false)
	require.Empty(t, reason)
	probe.Finish(1, "success")
	assert.Equal(t, 5, DispatchCapacitySnapshot(p)["2"].EffectiveConcurrency)
}

func TestDispatchRedisFailureClosed(t *testing.T) {
	oldEnabled, oldClient := common.RedisEnabled, common.RDB
	common.RedisEnabled, common.RDB = true, nil
	t.Cleanup(func() { common.RedisEnabled, common.RDB = oldEnabled, oldClient })
	p := dispatchRedisTestPolicy()
	lease, reason := AcquireDispatchCapacity(t.Context(), p, 1, 1, false)
	assert.Nil(t, lease)
	assert.Equal(t, "shared_state_unavailable", reason)
	_, reason = DispatchAvailability(p, 1, 1)
	assert.Equal(t, "shared_state_unavailable", reason)
	assert.False(t, DispatchCapacitySnapshot(p)["1"].StateAvailable)
}

func TestDispatchRedisConnectionFailureClosed(t *testing.T) {
	server, _ := setupDispatchRedisTest(t)
	server.Close()
	p := dispatchRedisTestPolicy()
	lease, reason := AcquireDispatchCapacity(t.Context(), p, 1, 1, false)
	assert.Nil(t, lease)
	assert.Equal(t, "shared_state_unavailable", reason)
	_, reason = DispatchAvailability(p, 1, 1)
	assert.Equal(t, "shared_state_unavailable", reason)
	assert.False(t, DispatchCapacitySnapshot(p)["1"].StateAvailable)
}

func TestDispatchRedisDisabledPreservesLocalSingleInstance(t *testing.T) {
	oldEnabled, oldClient := common.RedisEnabled, common.RDB
	common.RedisEnabled, common.RDB = false, nil
	t.Cleanup(func() { common.RedisEnabled, common.RDB = oldEnabled, oldClient })
	p := dispatchRedisTestPolicy()
	p.Pools["shared"] = operation_setting.DispatchLimit{Concurrency: 1}
	first, reason := AcquireDispatchCapacity(t.Context(), p, 1, 1, false)
	require.Empty(t, reason)
	require.NotNil(t, first)
	second, reason := AcquireDispatchCapacity(t.Context(), p, 2, 1, false)
	assert.Nil(t, second)
	assert.Equal(t, "pool_concurrency", reason)
	first.Finish(1, "success")
}

func TestDispatchRedisLeaseRenewalExtendsAndFailsClosed(t *testing.T) {
	server, client := setupDispatchRedisTest(t)
	oldInterval, oldTTL := dispatchRedisRenewInterval, dispatchRedisLeaseTTL
	dispatchRedisRenewInterval = 10 * time.Millisecond
	dispatchRedisLeaseTTL = 2 * time.Second
	t.Cleanup(func() {
		dispatchRedisRenewInterval, dispatchRedisLeaseTTL = oldInterval, oldTTL
	})
	p := dispatchRedisTestPolicy()
	p.Pools["shared"] = operation_setting.DispatchLimit{Concurrency: 1}
	lease, reason := AcquireDispatchCapacity(t.Context(), p, 1, 1, false)
	require.Empty(t, reason)
	require.NotNil(t, lease)
	defer lease.Finish(1, "success")
	redisLease := lease.redisState
	firstScore, err := client.ZScore(t.Context(), redisLease.channelActive, redisLease.id).Result()
	require.NoError(t, err)
	server.FastForward(time.Second)
	deadline := time.Now().Add(time.Second)
	for {
		currentScore, scoreErr := client.ZScore(t.Context(), redisLease.channelActive, redisLease.id).Result()
		if scoreErr == nil && currentScore > firstScore {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("active lease was not renewed")
		}
		time.Sleep(time.Millisecond)
	}
	server.Close()
	select {
	case <-lease.Context().Done():
	case <-time.After(time.Second):
		t.Fatal("lease context was not canceled after Redis renewal failed")
	}
}
