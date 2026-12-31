package model

import (
	"context"
	"math"
	"sync"
	"sync/atomic"
	"time"

	"github.com/QuantumNous/new-api/setting/operation_setting"
)

// DispatchSample describes one upstream attempt. A zero timing is unobserved.
type DispatchSample struct {
	FirstByteMs     float64
	TokensPerSecond float64
	Stream          bool
	Complete        bool
	CacheKnown      bool
	CacheHit        bool
	UnitCost        float64 // USD per reported token, for the same model only
	CostKnown       bool
}

type dispatchAverage struct {
	value float64
	at    time.Time
}

func (m *dispatchAverage) observe(value float64, now time.Time, ttl time.Duration) {
	if !m.at.IsZero() && now.Sub(m.at) < ttl {
		value = m.value*.8 + value*.2
	}
	m.value, m.at = value, now
}

func (m dispatchAverage) recent(now time.Time, ttl time.Duration, fallback float64) float64 {
	if m.at.IsZero() || now.Sub(m.at) >= ttl {
		return fallback
	}
	return m.value
}

type dispatchMetrics struct {
	firstByte, throughput, stream, cache, cost dispatchAverage
	updated                                    time.Time
	cacheSamples                               [5]alertCacheMinute
}

// These are transient, per-process signals. DB-backed health and administrator
// blocks remain authoritative. There is no monitor loop or per-request SQL.
type dispatchRuntime struct {
	sync.Mutex
	metrics   map[channelModelHealthKey]*dispatchMetrics
	active    map[int]*dispatchLoad
	windows   map[dispatchScope]*dispatchWindow
	nextSweep time.Time
}

func newDispatchRuntime() *dispatchRuntime {
	return &dispatchRuntime{
		metrics: make(map[channelModelHealthKey]*dispatchMetrics),
		active:  make(map[int]*dispatchLoad),
		windows: make(map[dispatchScope]*dispatchWindow),
	}
}

var liveDispatch = newDispatchRuntime()

func (rt *dispatchRuntime) sweep(now time.Time) {
	if now.Before(rt.nextSweep) {
		return
	}
	rt.nextSweep = now.Add(time.Minute)
	for k, stats := range rt.metrics {
		if now.Sub(stats.updated) >= time.Hour {
			delete(rt.metrics, k)
		}
	}
	for k, window := range rt.windows {
		if now.Sub(window.last) >= time.Minute {
			delete(rt.windows, k)
		}
	}
}

func RecordDispatchSample(channelID int, modelName string, sample DispatchSample) {
	setting := operation_setting.GetChannelMonitorSetting()
	if (!setting.DynamicPriorityEnabled && !operation_setting.GetDispatchPolicy().Enabled) || channelID <= 0 || !sample.Stream && (!sample.Complete || !sample.CacheKnown && !sample.CostKnown) {
		return
	}
	key := channelModelHealthKey{ChannelId: channelID, ModelName: channelModelDispatchKey(modelName)}
	if key.ModelName == "" {
		return
	}
	ttl := time.Duration(setting.DynamicPriorityWindowMinutes) * time.Minute
	liveDispatch.Lock()
	defer liveDispatch.Unlock()
	now := time.Now()
	liveDispatch.sweep(now)
	stats := liveDispatch.metrics[key]
	if stats == nil {
		if len(liveDispatch.metrics) >= 50000 {
			return
		}
		stats = &dispatchMetrics{}
		liveDispatch.metrics[key] = stats
	}
	stats.updated = now
	if sample.Stream {
		complete := 0.
		if sample.Complete {
			complete = 1
		}
		stats.stream.observe(complete, now, ttl)
	}
	if !sample.Complete {
		return
	}
	if sample.CostKnown && sample.UnitCost >= 0 && !math.IsInf(sample.UnitCost, 0) {
		stats.cost.observe(sample.UnitCost, now, ttl)
	}
	if sample.FirstByteMs > 0 && !math.IsInf(sample.FirstByteMs, 0) {
		stats.firstByte.observe(sample.FirstByteMs, now, ttl)
	}
	if sample.TokensPerSecond > 0 && !math.IsInf(sample.TokensPerSecond, 0) {
		stats.throughput.observe(sample.TokensPerSecond, now, ttl)
	}
	if sample.CacheKnown {
		hit := 0.
		if sample.CacheHit {
			hit = 1
		}
		stats.cache.observe(hit, now, ttl)
		minute := now.Unix() / 60
		bucket := &stats.cacheSamples[minute%5]
		if bucket.minute != minute {
			*bucket = alertCacheMinute{minute: minute}
		}
		bucket.total++
		if sample.CacheHit {
			bucket.hits++
		}
	}
}

type dispatchLoad struct {
	inFlight int
	sessions map[string]int
}

// DispatchRequest has the lifetime of a single relay, including its retries.
// Session is an isolated digest, never the raw token or conversation id.
type DispatchRequest struct {
	Context                 context.Context
	Policy                  *operation_setting.DispatchPolicy
	RequestID, Group, Model string
	ReserveTokens           int
	RequestedOutput         int
	BlockedReason           string
	Lease                   *DispatchLease
	AdmittedID              int
	AttemptStarted          bool
	ActualTokens            int
	Sticky                  bool
	SessionKeyChanged       bool
	CacheHit                *bool
	keySelected             bool
	keyWeight               uint64
	UserID                  int
	OutputLimit             int
	Session                 string
	channelID               int
	reservedSession         string
	historyEventCount       atomic.Uint32
	historyTruncated        atomic.Bool
}

func (d *DispatchRequest) releaseLocked(rt *dispatchRuntime) {
	if d.channelID == 0 {
		return
	}
	load := rt.active[d.channelID]
	load.inFlight--
	if d.reservedSession != "" {
		load.sessions[d.reservedSession]--
		if load.sessions[d.reservedSession] == 0 {
			delete(load.sessions, d.reservedSession)
		}
	}
	if load.inFlight == 0 {
		delete(rt.active, d.channelID)
	}
	d.channelID, d.reservedSession = 0, ""
}

func (d *DispatchRequest) reserveLocked(rt *dispatchRuntime, id int) {
	if d.channelID == id && d.reservedSession == d.Session {
		return
	}
	d.releaseLocked(rt)
	load := rt.active[id]
	if load == nil {
		load = &dispatchLoad{sessions: make(map[string]int)}
		rt.active[id] = load
	}
	load.inFlight++
	if d.Session != "" {
		load.sessions[d.Session]++
	}
	d.channelID, d.reservedSession = id, d.Session
}

// Reserve also accounts for pins, single candidates and affinity hits. They
// contribute to load without using up the share budget for new conversations.
func (d *DispatchRequest) Reserve(id int) {
	if d == nil || id <= 0 || (d.channelID == id && d.reservedSession == d.Session) {
		return
	}
	liveDispatch.Lock()
	defer liveDispatch.Unlock()
	d.reserveLocked(liveDispatch, id)
}

func (d *DispatchRequest) Release() {
	if d == nil || d.channelID == 0 {
		return
	}
	liveDispatch.Lock()
	defer liveDispatch.Unlock()
	d.releaseLocked(liveDispatch)
}

type dispatchScope struct {
	group, model string
	userID       int
}

type dispatchAssignment struct {
	channelID int
	at        time.Time
}

// Retain at most the last 100 placements within one minute. Counts are
// updated incrementally so that a hot model does not need a scan per request.
type dispatchWindow struct {
	recent      [100]dispatchAssignment
	start, size int
	count       map[int]int
	last        time.Time
}

func (rt *dispatchRuntime) window(scope dispatchScope, now time.Time) *dispatchWindow {
	w := rt.windows[scope]
	if w == nil {
		w = &dispatchWindow{count: make(map[int]int)}
		if len(rt.windows) < 8192 {
			rt.windows[scope] = w
		}
	}
	for w.size > 0 {
		old := w.recent[w.start]
		if w.size < len(w.recent) && now.Sub(old.at) < time.Minute {
			break
		}
		w.count[old.channelID]--
		if w.count[old.channelID] == 0 {
			delete(w.count, old.channelID)
		}
		w.start = (w.start + 1) % len(w.recent)
		w.size--
	}
	return w
}

func (w *dispatchWindow) add(id int, now time.Time) {
	w.recent[(w.start+w.size)%len(w.recent)] = dispatchAssignment{id, now}
	w.size++
	w.count[id]++
	w.last = now
}

func (w *dispatchWindow) overTarget(id, eligible int) bool {
	if w == nil || eligible < 2 {
		return false
	}
	// With only two peers allow a faster peer to take a modest lead.
	percent := 40
	if eligible == 2 {
		percent = 60
	}
	return w.count[id] >= ((w.size+1)*percent+99)/100
}
