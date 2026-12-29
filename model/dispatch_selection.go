package model

import (
	"math"
	"math/rand"
	"time"

	"github.com/QuantumNous/new-api/setting/operation_setting"
)

type dispatchCandidate struct {
	id                             int
	base, success, fallbackLatency float64
	upstreamRatio                  float64
	latencyMs                      int
	hasUpstreamRatio               bool
	inFlight, sessions             int
	first, speed, complete, hit    float64
	penalty                        float64
	weight                         float64
	tier                           int
	capacityKnown                  bool
	pressure                       float64
}

func dispatchHealth(candidate MainFlowDispatchCandidate, health channelModelHealthStat) dispatchCandidate {
	success := health.SuccessRate / 100
	if health.TotalCount == 0 && success <= 0 {
		success = .9
	}
	latency := health.AvgUseTimeMs
	if latency <= 0 {
		latency = candidate.ResponseTimeMs
	}
	// A fast error or an empty response must not win extra traffic. Keep the
	// monitor's independent health and recovery guard outside speed scoring.
	penalty := 1.
	switch health.HealthState {
	case "empty_degraded":
		penalty = .01
	case "empty_penalty":
		penalty = .09
	case "half_open":
		penalty = .04
	case "recovering":
		penalty = .36
	}
	if success < .8 {
		penalty *= math.Max(.01, math.Pow(success/.8, 2))
	}
	return dispatchCandidate{
		id: candidate.ChannelId, base: math.Max(1, float64(candidate.Weight)+10), latencyMs: latency,
		upstreamRatio: candidate.UpstreamRatio, hasUpstreamRatio: candidate.HasUpstreamRatio && candidate.UpstreamRatio > 0,
		success: success, penalty: penalty, fallbackLatency: channelMonitorLatencyScore(latency) / 100,
	}
}

const dispatchValueMaxLatencyMultiple = 3

func dispatchStrategyOptions(candidates []dispatchCandidate, strategy string) []dispatchCandidate {
	if strategy != operation_setting.DispatchGroupStrategyCost && strategy != operation_setting.DispatchGroupStrategyValue {
		return candidates
	}
	viable := make([]dispatchCandidate, 0, len(candidates))
	for _, candidate := range candidates {
		if candidate.penalty >= .36 {
			viable = append(viable, candidate)
		}
	}
	if len(viable) == 0 {
		return candidates
	}
	if strategy == operation_setting.DispatchGroupStrategyValue {
		fastestMs := 0
		for _, candidate := range viable {
			if candidate.latencyMs > 0 && (fastestMs == 0 || candidate.latencyMs < fastestMs) {
				fastestMs = candidate.latencyMs
			}
		}
		if fastestMs > 0 {
			withinLatency := make([]dispatchCandidate, 0, len(viable))
			for _, candidate := range viable {
				if candidate.latencyMs <= 0 || candidate.latencyMs <= fastestMs*dispatchValueMaxLatencyMultiple {
					withinLatency = append(withinLatency, candidate)
				}
			}
			if len(withinLatency) > 0 {
				viable = withinLatency
			}
		}
	}
	cheapest := math.MaxFloat64
	for _, candidate := range viable {
		if candidate.hasUpstreamRatio && candidate.upstreamRatio < cheapest {
			cheapest = candidate.upstreamRatio
		}
	}
	if cheapest == math.MaxFloat64 {
		return candidates
	}
	selected := make([]dispatchCandidate, 0, len(viable))
	for _, candidate := range viable {
		if candidate.hasUpstreamRatio && candidate.upstreamRatio <= cheapest*1.01 {
			selected = append(selected, candidate)
		}
	}
	if len(selected) == 0 {
		return candidates
	}
	return selected
}

type dispatchBaseline struct {
	minInFlight, minSessions int
	bestFirst, bestSpeed     float64
	exempt                   bool
	outputLimit              int
}

func (b dispatchBaseline) score(c dispatchCandidate) float64 {
	// In the absence of vendor capacity limits compare actual pressure with
	// the least loaded eligible peer, without inventing a hard request limit.
	headroom := float64(1+b.minInFlight) / float64(1+c.inFlight)
	if c.capacityKnown {
		headroom = 1 - c.pressure
	}
	sessionRoom := float64(1+b.minSessions) / float64(1+c.sessions)
	first, speed := c.fallbackLatency, c.fallbackLatency
	firstWeight := .15
	if b.exempt {
		first, speed = 1, 1
	} else {
		if b.bestFirst > 0 {
			first = .5
			if c.first > 0 {
				first = b.bestFirst / c.first
			}
		}
		if b.bestSpeed > 0 {
			speed = .5
			if c.speed > 0 {
				speed = c.speed / b.bestSpeed
			}
		}
		// The output limit is only a hint. Keep both speed terms at 25% total.
		if b.outputLimit > 0 && b.outputLimit <= 256 {
			firstWeight = .20
		} else if b.outputLimit >= 1024 {
			firstWeight = .10
		}
	}
	return .30*c.success + .25*headroom + firstWeight*first + (.25-firstWeight)*speed +
		.10*sessionRoom + .05*c.complete + .05*c.hit
}

// choose and reserve are one operation. Never perform database, Redis or
// upstream I/O while holding the runtime lock.
func (rt *dispatchRuntime) choose(req *DispatchRequest, scope dispatchScope, candidates []dispatchCandidate, now time.Time, ttl time.Duration, exempt bool, draw float64) int {
	rt.Lock()
	defer rt.Unlock()
	rt.sweep(now)
	req.releaseLocked(rt)
	baseline := dispatchBaseline{minInFlight: math.MaxInt, minSessions: math.MaxInt, exempt: exempt, outputLimit: req.OutputLimit}
	for i := range candidates {
		c := &candidates[i]
		c.inFlight, c.sessions, c.first, c.speed = 0, 0, 0, 0
		if load := rt.active[c.id]; load != nil {
			c.inFlight, c.sessions = load.inFlight, len(load.sessions)
		}
		baseline.minInFlight = min(baseline.minInFlight, c.inFlight)
		baseline.minSessions = min(baseline.minSessions, c.sessions)
		c.complete, c.hit = .9, .5
		if m := rt.metrics[channelModelHealthKey{ChannelId: c.id, ModelName: scope.model}]; m != nil {
			c.first = m.firstByte.recent(now, ttl, 0)
			c.speed = m.throughput.recent(now, ttl, 0)
			c.complete = m.stream.recent(now, ttl, .9)
			c.hit = m.cache.recent(now, ttl, .5)
		}
		if c.first > 0 && (baseline.bestFirst == 0 || c.first < baseline.bestFirst) {
			baseline.bestFirst = c.first
		}
		baseline.bestSpeed = max(baseline.bestSpeed, c.speed)
	}
	all := rt.window(scope, now)
	var customer *dispatchWindow
	if req.UserID > 0 {
		scope.userID = req.UserID
		customer = rt.window(scope, now)
	}
	// Never force a recovering or saturated channel to take the entire draw.
	healthy := 0
	for i := range candidates {
		c := &candidates[i]
		c.tier = 0
		if c.penalty == 1 {
			healthy++
		} else {
			c.tier = -1
		}
	}
	bestTier := 7
	for i := range candidates {
		c := &candidates[i]
		if c.tier < 0 {
			continue
		}
		if all.overTarget(c.id, healthy) {
			c.tier += 2
		}
		if customer.overTarget(c.id, healthy) {
			c.tier++
		}
		if !c.capacityKnown && (1+c.inFlight) > 2*(1+baseline.minInFlight) {
			c.tier += 4
		}
		bestTier = min(bestTier, c.tier)
	}
	total := 0.
	for i := range candidates {
		c := &candidates[i]
		if c.tier > bestTier {
			c.weight = 0
			continue
		}
		score := baseline.score(*c)
		c.weight = c.base * score * score * c.penalty
		total += c.weight
	}
	pick := draw * total
	selected := 0
	for _, c := range candidates {
		if c.weight <= 0 {
			continue
		}
		selected = c.id
		pick -= c.weight
		if pick < 0 {
			break
		}
	}
	all.add(selected, now)
	if customer != nil {
		customer.add(selected, now)
	}
	req.reserveLocked(rt, selected)
	return selected
}

func selectDispatchChannel(candidates []MainFlowDispatchCandidate, req *DispatchRequest) int {
	setting := operation_setting.GetChannelMonitorSetting()
	advanced := req != nil && req.Policy.Applies(req.Group)
	if (!setting.DynamicPriorityEnabled && !advanced) || len(candidates) == 0 {
		return 0
	}
	var pressure map[int]float64
	if advanced {
		candidates, pressure = dispatchEligible(candidates, req, setting, rand.Float64())
	}
	options := make([]dispatchCandidate, 0, len(candidates))
	for _, c := range candidates {
		// Both sources have already applied channel, group and model blocks.
		if c.ChannelId <= 0 || c.EffectivePriority < 0 {
			continue
		}
		health := getChannelModelHealthStat(c.ChannelId, c.ModelName)
		if health.HealthState != "empty_circuit" {
			option := dispatchHealth(c, health)
			if load, ok := pressure[c.ChannelId]; ok {
				option.capacityKnown, option.pressure = true, load
			}
			if advanced && req.Policy.PriorityEnabled && setting.DynamicPriorityEnabled && setting.PriorityStrategy == operation_setting.ChannelMonitorPriorityStrategyStability {
				option.base *= 1 + float64(min(int64(100), c.EffectivePriority))/100
			}
			options = append(options, option)
		} else {
			req.Trace(c.ChannelId, "skip", "empty_circuit")
		}
	}
	if len(options) == 0 {
		return 0
	}
	if advanced {
		strategy := req.Policy.StrategyForGroup(req.Group)
		strategyOptions := dispatchStrategyOptions(options, strategy)
		if len(strategyOptions) > 0 && len(strategyOptions) < len(options) {
			selectedIDs := make(map[int]struct{}, len(strategyOptions))
			for _, option := range strategyOptions {
				selectedIDs[option.id] = struct{}{}
			}
			for _, option := range options {
				if _, ok := selectedIDs[option.id]; !ok {
					req.Trace(option.id, "skip", "group_strategy_"+strategy)
				}
			}
			options = strategyOptions
		}
	}
	if len(options) == 1 {
		req.Reserve(options[0].id)
		return options[0].id
	}
	scope := dispatchScope{group: candidates[0].Group, model: channelModelDispatchKey(candidates[0].ModelName)}
	selected := liveDispatch.choose(req, scope, options, time.Now(), time.Duration(setting.DynamicPriorityWindowMinutes)*time.Minute,
		operation_setting.ChannelMonitorIsLatencyExemptModel(scope.model), rand.Float64())
	for _, option := range options {
		if option.id == selected {
			continue
		}
		if option.weight == 0 {
			req.Trace(option.id, "skip", "load_or_share")
		} else {
			req.Trace(option.id, "skip", "weighted_draw")
		}
	}
	return selected
}
