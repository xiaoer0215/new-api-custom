package model

import (
	"context"
	"math"
	"strconv"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"
)

// Channel and pool are reserved under one lock. No monitor, DB, network call
// or blocking wait is allowed while holding it. This ledger is process-local.
type capacityLedger struct {
	sync.Mutex
	states    map[capacityKey]*capacityState
	nextSweep time.Time
}

var dispatchCapacity = capacityLedger{states: make(map[capacityKey]*capacityState)}

// Bound how long implicit channels can retain recovery state after deletion.
// Unlike explicit limits, their existence cannot be inferred from the policy.
const dispatchCapacityStateTTL = 48 * time.Hour

type capacityKey struct {
	channel int
	pool    string
}

type capacityState struct {
	inFlight, waiting int
	changed           chan struct{}
	window            capacityWindow
	until             time.Time
	step, successes   int
	generation        uint64
	last              time.Time
}

// The boundary bucket stays charged until its last request expires. This
// bounds memory regardless of RPM and never admits an extra burst on rollover.
type capacityBucket struct {
	last     time.Time
	requests int
	tokens   int64
}

type capacityWindow struct {
	buckets  [61]capacityBucket
	requests int
	tokens   int64
	expireAt time.Time
}

func (w *capacityWindow) expire(now time.Time) {
	if w.expireAt.IsZero() || now.Before(w.expireAt) {
		return
	}
	w.expireAt = time.Time{}
	for i := range w.buckets {
		b := &w.buckets[i]
		if b.last.IsZero() {
			continue
		}
		expiry := b.last.Add(time.Minute)
		if !now.Before(expiry) {
			w.requests -= b.requests
			w.tokens -= b.tokens
			*b = capacityBucket{}
		} else if w.expireAt.IsZero() || expiry.Before(w.expireAt) {
			w.expireAt = expiry
		}
	}
}

func (w *capacityWindow) charge(now time.Time, requests int, tokens int64) {
	index := uint64(now.Unix()) % uint64(len(w.buckets))
	b := &w.buckets[index]
	b.last = now
	b.requests += requests
	b.tokens += tokens
	w.requests += requests
	w.tokens += tokens
	if w.expireAt.IsZero() {
		w.expireAt = now.Add(time.Minute)
	}
}

func (rt *capacityLedger) sweep(p *operation_setting.DispatchPolicy, now time.Time) {
	if now.Before(rt.nextSweep) {
		return
	}
	rt.nextSweep = now.Add(time.Minute)
	for key, s := range rt.states {
		if s.inFlight != 0 || s.waiting != 0 || now.Sub(s.last) < 5*time.Minute || now.Sub(s.until) < 5*time.Minute {
			continue
		}
		// A low-volume channel may see no other traffic during a long
		// outage. Time alone is not evidence of a successful probe.
		if s.step > 0 && p.RecoveryEnabled {
			_, configured := p.Channels[strconv.Itoa(key.channel)]
			if key.pool != "" {
				_, configured = p.Pools[key.pool]
			}
			if configured || (key.channel > 0 && now.Sub(s.last) < dispatchCapacityStateTTL) {
				continue
			}
		}
		delete(rt.states, key)
	}
}

type capacityResource struct {
	state *capacityState
	limit operation_setting.DispatchLimit
}

type capacityPair struct {
	channel, pool capacityResource
}

func (rt *capacityLedger) resource(key capacityKey, limit operation_setting.DispatchLimit, now time.Time, create bool) capacityResource {
	s := rt.states[key]
	if s == nil && create {
		s = &capacityState{}
		rt.states[key] = s
	}
	if s != nil {
		s.window.expire(now)
	}
	return capacityResource{s, limit}
}

// Only administrators can define the pool membership. Pool names are in a
// separate namespace from channel IDs, including all-numeric pool names.
func (rt *capacityLedger) pair(p *operation_setting.DispatchPolicy, id int, now time.Time, create bool) capacityPair {
	limit := p.Channels[strconv.Itoa(id)]
	pool := limit.Pool
	if !p.CapacityEnabled {
		limit = operation_setting.DispatchLimit{}
	}
	pair := capacityPair{channel: rt.resource(capacityKey{channel: id}, limit, now, create)}
	if p.PoolEnabled && pool != "" {
		if l, ok := p.Pools[pool]; ok {
			pair.pool = rt.resource(capacityKey{pool: pool}, l, now, create)
		}
	}
	return pair
}

func (r capacityResource) concurrency(recovery bool) int {
	n := r.limit.Concurrency
	if !recovery || r.state == nil || r.state.step == 0 {
		return n
	}
	if n == 0 {
		return 1 << (r.state.step - 1)
	}
	// Single probe, then 10%, 30%, 60%, followed by normal capacity.
	return max(1, n*[5]int{0, 0, 10, 30, 60}[r.state.step]/100)
}

func (r capacityResource) pressure(p *operation_setting.DispatchPolicy, now time.Time, tokens int64, shared bool) (float64, string) {
	concurrency := r.concurrency(p.RecoveryEnabled)
	var active, requests int
	var used int64
	if s := r.state; s != nil {
		if (p.RecoveryEnabled || shared) && now.Before(s.until) {
			return 1, "cooldown"
		}
		active, requests, used = s.inFlight, s.window.requests, s.window.tokens
	}
	load := -1.0
	if r.limit.RPM > 0 {
		if requests >= r.limit.RPM {
			return 1, "rpm"
		}
		load = float64(requests) / float64(r.limit.RPM)
	}
	if r.limit.TPM > 0 {
		if used >= int64(r.limit.TPM) || tokens > int64(r.limit.TPM)-used {
			return 1, "tpm"
		}
		load = max(load, float64(used)/float64(r.limit.TPM))
	}
	if concurrency > 0 {
		if active >= concurrency {
			return 1, "concurrency"
		}
		load = max(load, float64(active)/float64(concurrency))
	}
	return load, ""
}

func (pair capacityPair) pressure(p *operation_setting.DispatchPolicy, now time.Time, tokens int64) (float64, string) {
	load, reason := pair.channel.pressure(p, now, tokens, false)
	if reason != "" && reason != "concurrency" {
		return load, reason
	}
	poolLoad, poolReason := pair.pool.pressure(p, now, tokens, true)
	if poolReason != "" {
		return poolLoad, "pool_" + poolReason
	}
	return max(load, poolLoad), reason
}

// DispatchAvailability is a hint used during ranking. Only AcquireDispatchCapacity
// commits capacity. The caller chooses whether a busy channel should take new
// sessions, as existing bindings may use the headroom up to the hard limit.
func DispatchAvailability(p *operation_setting.DispatchPolicy, channelID, reserveTokens int) (float64, string) {
	if p == nil || !p.Enabled || channelID <= 0 {
		return -1, ""
	}
	if common.RedisEnabled {
		return dispatchRedisHint(p, channelID, reserveTokens)
	}
	dispatchCapacity.Lock()
	defer dispatchCapacity.Unlock()
	now := time.Now()
	pair := dispatchCapacity.pair(p, channelID, now, false)
	return pair.pressure(p, now, int64(max(0, reserveTokens)))
}

type dispatchAvailability struct {
	load    float64
	reason  string
	waiting int
}

// DispatchAvailabilityBatch limits Redis network round trips when a model has
// many candidate channels. Redis still evaluates each candidate atomically,
// while the whole hint set is sent in one pipeline before the final acquire.
func DispatchAvailabilityBatch(p *operation_setting.DispatchPolicy, channelIDs []int, reserveTokens int) map[int]dispatchAvailability {
	result := make(map[int]dispatchAvailability, len(channelIDs))
	if p == nil || !p.Enabled {
		for _, id := range channelIDs {
			result[id] = dispatchAvailability{load: -1}
		}
		return result
	}
	if common.RedisEnabled {
		return dispatchRedisHintsBatch(p, channelIDs, reserveTokens)
	}
	dispatchCapacity.Lock()
	defer dispatchCapacity.Unlock()
	now := time.Now()
	for _, id := range channelIDs {
		if id <= 0 {
			result[id] = dispatchAvailability{load: -1}
			continue
		}
		pair := dispatchCapacity.pair(p, id, now, false)
		load, reason := pair.pressure(p, now, int64(max(0, reserveTokens)))
		waiting := 0
		if pair.channel.state != nil {
			waiting = pair.channel.state.waiting
		}
		if pair.pool.state != nil {
			waiting = max(waiting, pair.pool.state.waiting)
		}
		result[id] = dispatchAvailability{load: load, reason: reason, waiting: waiting}
	}
	return result
}

// DispatchLease records the exact resources reserved, even when an administrator
// changes the pool mapping during a stream. Finish may safely be deferred.
type DispatchLease struct {
	once                              sync.Once
	redisMu                           sync.Mutex
	finished                          bool
	pair                              capacityPair
	redisState                        *dispatchRedisLease
	start                             time.Time
	tokens                            int64
	channelGeneration, poolGeneration uint64
	cooldown                          time.Duration
	recoverySuccess                   int
}

// Context is canceled if an active shared Redis lease can no longer be renewed.
// Local single-instance leases do not replace the request context.
func (l *DispatchLease) Context() context.Context {
	if l == nil || l.redisState == nil {
		return nil
	}
	return l.redisState.context
}

func (s *capacityState) subscribe() <-chan struct{} {
	if s == nil {
		return nil
	}
	if s.changed == nil {
		s.changed = make(chan struct{})
	}
	return s.changed
}

func (s *capacityState) notify() {
	if s.changed != nil {
		close(s.changed)
		s.changed = nil
	}
}

func (pair capacityPair) waiting(delta int) {
	pair.channel.state.waiting += delta
	if pair.pool.state != nil {
		pair.pool.state.waiting += delta
	}
}

func (s *capacityState) reserve(now time.Time, tokens int64) uint64 {
	if s == nil {
		return 0
	}
	s.last = now
	s.inFlight++
	s.window.charge(now, 1, tokens)
	return s.generation
}

// Only sticky requests may wait, and only for concurrency. Hard quota and
// cooldown failures go straight back to the caller for a safe alternate route.
func AcquireDispatchCapacity(ctx context.Context, p *operation_setting.DispatchPolicy, channelID, reserveTokens int, wait bool) (*DispatchLease, string) {
	if p == nil || !p.Enabled || channelID <= 0 || (!p.CapacityEnabled && !p.PoolEnabled && !p.RecoveryEnabled) {
		return nil, ""
	}
	if ctx == nil {
		ctx = context.Background()
	}
	tokens := int64(min(math.MaxInt32, max(0, reserveTokens)))
	if common.RedisEnabled {
		return acquireDispatchCapacityRedis(ctx, p, channelID, int(tokens), wait)
	}
	dispatchCapacity.Lock()
	defer dispatchCapacity.Unlock()
	now := time.Now()
	dispatchCapacity.sweep(p, now)
	// An absent override is an unlimited channel, still tracked for live
	// usage and subject to cooldown and recovery like an explicit zero limit.
	pair := dispatchCapacity.pair(p, channelID, now, true)
	var timer *time.Timer
	var deadline time.Time
	for {
		if ctx.Err() != nil {
			return nil, "canceled"
		}
		if timer != nil && !now.Before(deadline) {
			return nil, "queue_timeout"
		}
		_, reason := pair.pressure(p, now, tokens)
		if reason == "" {
			l := &DispatchLease{
				pair: pair, start: now, tokens: tokens,
				channelGeneration: pair.channel.state.reserve(now, tokens),
				poolGeneration:    pair.pool.state.reserve(now, tokens)}
			if p.RecoveryEnabled {
				l.cooldown = time.Duration(p.CooldownSeconds) * time.Second
				l.recoverySuccess = max(1, p.RecoverySuccess)
			}
			return l, ""
		}
		if !wait || !p.QueueEnabled || p.WaitMs <= 0 || p.QueueSize <= 0 || (reason != "concurrency" && reason != "pool_concurrency") {
			return nil, reason
		}
		if timer == nil {
			if pair.channel.state.waiting >= p.QueueSize || pair.pool.state != nil && pair.pool.state.waiting >= p.QueueSize {
				return nil, "queue_full"
			}
			pair.waiting(1)
			defer pair.waiting(-1)
			deadline = now.Add(time.Duration(p.WaitMs) * time.Millisecond)
			timer = time.NewTimer(time.Until(deadline))
			defer timer.Stop()
		}
		channelChanged, poolChanged := pair.channel.state.subscribe(), pair.pool.state.subscribe()
		dispatchCapacity.Unlock()
		select {
		case <-ctx.Done():
		case <-timer.C:
		case <-channelChanged:
		case <-poolChanged:
		}
		dispatchCapacity.Lock()
		now = time.Now()
		pair.channel.state.window.expire(now)
		if pair.pool.state != nil {
			pair.pool.state.window.expire(now)
		}
	}
}

func (s *capacityState) cooldown(now time.Time, duration time.Duration, recovery bool) {
	s.until = now.Add(duration)
	s.last = now
	s.successes = 0
	s.step = 0
	if recovery {
		s.step = 1
	}
	s.generation++
	s.notify()
}

// CooldownDispatchCapacity is invoked on an actual trip, before finishing
// the failed attempt. Only a shared upstream rejection should cool the pool.
func CooldownDispatchCapacity(p *operation_setting.DispatchPolicy, channelID int, shared bool) {
	if p == nil || !p.Enabled || channelID <= 0 || (!p.RecoveryEnabled && !(shared && p.PoolEnabled)) {
		return
	}
	if common.RedisEnabled {
		cooldownDispatchCapacityRedis(p, channelID, shared)
		return
	}
	dispatchCapacity.Lock()
	defer dispatchCapacity.Unlock()
	now := time.Now()
	dispatchCapacity.sweep(p, now)
	pair := dispatchCapacity.pair(p, channelID, now, true)
	d := time.Duration(p.CooldownSeconds) * time.Second
	if shared && pair.pool.state != nil {
		pair.pool.state.cooldown(now, d, p.RecoveryEnabled)
	} else if p.RecoveryEnabled {
		pair.channel.state.cooldown(now, d, true)
	}
}

func (r capacityResource) finish(l *DispatchLease, generation uint64, now time.Time, actualTokens int, outcome string) {
	s := r.state
	if s == nil {
		return
	}
	s.inFlight--
	s.last = now
	s.notify()
	w := &s.window
	w.expire(now)
	b := &w.buckets[uint64(l.start.Unix())%uint64(len(w.buckets))]
	// A very long stream may outlive and wrap its reservation bucket.
	if b.last.Unix() == l.start.Unix() && !b.last.IsZero() {
		if outcome == "cancel" {
			b.requests--
			w.requests--
			actualTokens = 0
		}
		if actualTokens >= 0 {
			delta := min(int64(actualTokens), math.MaxInt32) - l.tokens
			b.tokens += delta
			w.tokens += delta
		}
	} else if actualTokens > 0 && outcome != "cancel" {
		w.charge(now, 0, min(int64(actualTokens), math.MaxInt32))
	}
	// A successful in-flight request started before a trip must never
	// advance the recovery stage. Neither may older failures restart it.
	if l.recoverySuccess == 0 || generation != s.generation || s.step == 0 || now.Before(s.until) {
		return
	}
	switch outcome {
	case "failure":
		s.cooldown(now, l.cooldown, true)
	case "success":
		s.successes++
		if s.successes >= l.recoverySuccess {
			s.successes = 0
			s.generation++
			previous := r.concurrency(true)
			for {
				s.step++
				if s.step > 4 {
					s.step = 0
					break
				}
				if r.concurrency(true) > previous {
					break
				}
			}
		}
	}
}

// Reestimate adjusts both reservations before an upstream attempt starts.
func (l *DispatchLease) Reestimate(tokens int) string {
	if l == nil {
		return ""
	}
	if l.redisState != nil {
		l.redisMu.Lock()
		defer l.redisMu.Unlock()
		if l.finished {
			return "canceled"
		}
		next := int64(min(math.MaxInt32, max(0, tokens)))
		return reestimateDispatchCapacityRedis(l.redisState, next)
	}
	dispatchCapacity.Lock()
	defer dispatchCapacity.Unlock()
	if l.finished {
		return "canceled"
	}
	now := time.Now()
	next := int64(min(math.MaxInt32, max(0, tokens)))
	delta := next - l.tokens
	resources := [...]capacityResource{l.pair.channel, l.pair.pool}
	// Check both resources before changing either. An expired preflight
	// reservation cannot safely be debited against another request's bucket.
	for i, resource := range resources {
		if resource.state == nil {
			continue
		}
		w := &resource.state.window
		w.expire(now)
		b := &w.buckets[uint64(l.start.Unix())%uint64(len(w.buckets))]
		if b.last.IsZero() || b.last.Unix() != l.start.Unix() {
			return "queue_timeout"
		}
		if delta > 0 && resource.limit.TPM > 0 && w.tokens+delta > int64(resource.limit.TPM) {
			if i == 1 {
				return "pool_tpm"
			}
			return "tpm"
		}
	}
	for _, resource := range resources {
		if resource.state == nil {
			continue
		}
		w := &resource.state.window
		w.buckets[uint64(l.start.Unix())%uint64(len(w.buckets))].tokens += delta
		w.tokens += delta
	}
	l.tokens = next
	return ""
}

// Finish releases both resources once. A canceled pre-send reservation is
// refunded in full. Unknown usage (-1) retains the estimate until expiration.
func (l *DispatchLease) Finish(actualTokens int, outcome string) {
	if l == nil {
		return
	}
	l.once.Do(func() {
		if l.redisState != nil {
			l.redisMu.Lock()
			l.finished = true
			finishDispatchCapacityRedis(l.redisState, actualTokens, outcome)
			l.redisMu.Unlock()
			return
		}
		dispatchCapacity.Lock()
		defer dispatchCapacity.Unlock()
		l.finished = true
		now := time.Now()
		l.pair.channel.finish(l, l.channelGeneration, now, actualTokens, outcome)
		l.pair.pool.finish(l, l.poolGeneration, now, actualTokens, outcome)
	})
}

type DispatchCapacityStatus struct {
	StateAvailable       bool  `json:"state_available"`
	InFlight             int   `json:"in_flight"`
	Waiting              int   `json:"waiting"`
	RPM                  int   `json:"rpm"`
	TPM                  int64 `json:"tpm"`
	EffectiveConcurrency int   `json:"effective_concurrency"`
	CooldownUntil        int64 `json:"cooldown_until"`
	PoolInFlight         int   `json:"pool_in_flight"`
	PoolRPM              int   `json:"pool_rpm"`
	PoolTPM              int64 `json:"pool_tpm"`
}

func DispatchCapacitySnapshot(p *operation_setting.DispatchPolicy) map[string]DispatchCapacityStatus {
	result := make(map[string]DispatchCapacityStatus)
	if p == nil || !p.Enabled {
		return result
	}
	if common.RedisEnabled {
		return dispatchRedisCapacitySnapshot(p)
	}
	dispatchCapacity.Lock()
	defer dispatchCapacity.Unlock()
	now := time.Now()
	dispatchCapacity.sweep(p, now)
	for id := range p.Channels {
		channelID, err := strconv.Atoi(id)
		if err != nil || channelID <= 0 {
			continue
		}
		pair := dispatchCapacity.pair(p, channelID, now, false)
		row := DispatchCapacityStatus{EffectiveConcurrency: pair.channel.concurrency(p.RecoveryEnabled), StateAvailable: true}
		if s := pair.channel.state; s != nil {
			row.InFlight, row.Waiting, row.RPM, row.TPM = s.inFlight, s.waiting, s.window.requests, s.window.tokens
			if p.RecoveryEnabled && now.Before(s.until) {
				row.CooldownUntil = s.until.Unix()
			}
		}
		if n := pair.pool.concurrency(p.RecoveryEnabled); n > 0 && (row.EffectiveConcurrency == 0 || n < row.EffectiveConcurrency) {
			row.EffectiveConcurrency = n
		}
		if s := pair.pool.state; s != nil {
			row.PoolInFlight, row.PoolRPM, row.PoolTPM = s.inFlight, s.window.requests, s.window.tokens
			if now.Before(s.until) {
				row.CooldownUntil = max(row.CooldownUntil, s.until.Unix())
			}
		}
		if row.CooldownUntil != 0 {
			row.EffectiveConcurrency = 0
		}
		result[id] = row
	}
	return result
}
