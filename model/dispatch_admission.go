package model

import (
	"time"

	"github.com/QuantumNous/new-api/setting/operation_setting"
)

// Admit is the final atomic check for all routes, including pinned and sticky
// requests that do not go through the weighted selector.
func (d *DispatchRequest) Admit(id int, wait bool) string {
	if d == nil || !d.Policy.Applies(d.Group) || id <= 0 {
		return ""
	}
	if d.AdmittedID == id {
		return ""
	}
	if d.AdmittedID != 0 {
		d.EndAdmission("cancel")
	}
	if d.Context != nil && d.Context.Err() != nil {
		d.BlockedReason = "canceled"
		d.Trace(id, "skip", d.BlockedReason)
		return d.BlockedReason
	}
	reason := ""
	if DispatchPriceBlocked(d.Policy, id) {
		reason = "price_guard"
	} else {
		var queuedAt time.Time
		var queueReason string
		if wait && d.Policy.QueueEnabled {
			if _, r := DispatchAvailability(d.Policy, id, d.ReserveTokens); r == "concurrency" || r == "pool_concurrency" {
				queuedAt, queueReason = time.Now(), r
			}
		}
		var lease *DispatchLease
		lease, reason = AcquireDispatchCapacity(d.Context, d.Policy, id, d.ReserveTokens, wait)
		if !queuedAt.IsZero() {
			ms := time.Since(queuedAt).Milliseconds()
			d.TraceWithDetails(id, "queue", queueReason, DispatchDetails{QueueMS: &ms})
		}
		if reason == "" && wait && DispatchPriceBlocked(d.Policy, id) {
			lease.Finish(0, "cancel")
			reason = "price_guard"
		}
		if reason == "" {
			d.Lease = lease
		}
	}
	d.BlockedReason = reason
	if reason != "" {
		d.Trace(id, "skip", reason)
		return reason
	}
	d.AdmittedID = id
	d.CacheHit = nil
	d.ActualTokens = -1
	d.AttemptStarted = false
	return ""
}

func (d *DispatchRequest) EndAdmission(result string) {
	if d == nil || d.AdmittedID == 0 {
		return
	}
	d.Lease.Finish(d.ActualTokens, result)
	if result == "success" && d.keySelected {
		dispatchKeyBindings.Set(d.keyScope(), d.keyWeight)
	}
	d.keySelected = false
	d.TraceWithDetails(d.AdmittedID, "finish", result, DispatchDetails{CacheHit: d.CacheHit})
	d.CacheHit = nil
	d.Lease = nil
	d.AdmittedID = 0
	d.AttemptStarted = false
}

func dispatchEligible(input []MainFlowDispatchCandidate, d *DispatchRequest, s *operation_setting.ChannelMonitorSetting, draw float64) ([]MainFlowDispatchCandidate, map[int]float64) {
	p := d.Policy
	options := make([]MainFlowDispatchCandidate, 0, len(input))
	flowEnabled := p.PriorityEnabled && operation_setting.ChannelMonitorUseMainFlow()
	flowInfo := make(map[int]ChannelMainFlowScheduleInfo)
	var overflow []MainFlowDispatchCandidate
	pressures := make(map[int]float64, len(input))
	candidateIDs := make([]int, 0, len(input))
	for _, candidate := range input {
		if candidate.ChannelId <= 0 || candidate.EffectivePriority < 0 || IsChannelMonitorModelCircuitOpen(candidate.ChannelId, candidate.ModelName) || DispatchPriceBlocked(p, candidate.ChannelId) {
			continue
		}
		candidateIDs = append(candidateIDs, candidate.ChannelId)
	}
	availability := DispatchAvailabilityBatch(p, candidateIDs, d.ReserveTokens)
	for _, c := range input {
		id := c.ChannelId
		if id <= 0 || c.EffectivePriority < 0 || IsChannelMonitorModelCircuitOpen(id, c.ModelName) {
			d.Trace(id, "skip", "disabled_or_circuit")
			continue
		}
		if DispatchPriceBlocked(p, id) {
			d.BlockedReason = "price_guard"
			d.Trace(id, "skip", d.BlockedReason)
			continue
		}
		hint := availability[id]
		if p.LoadEnabled {
			c.Waiting = hint.waiting
		}
		load, why := hint.load, hint.reason
		if why != "" {
			d.BlockedReason = why
			d.Trace(id, "skip", why)
			continue
		}
		if flowEnabled {
			info := GetChannelMainFlowScheduleInfoForModel(id, c.ResponseTimeMs, c.ModelName)
			switch info.DispatchMode {
			case "slow_block", "balance_insufficient", "request_error_circuit", "empty_circuit":
				d.Trace(id, "skip", "disabled_or_circuit")
				continue
			}
			flowInfo[id] = info
		}
		if p.LoadEnabled && load >= 0 {
			pressures[id] = load
			if load*100 >= float64(p.OverflowPercent) {
				overflow = append(overflow, c)
				continue
			}
		}
		options = append(options, c)
	}
	// Overflow is a preference. The final atomic reservation enforces hard limits.
	if len(options) == 0 {
		options = overflow
	} else {
		for _, c := range overflow {
			d.Trace(c.ChannelId, "skip", "overflow")
		}
	}
	if len(options) < 2 || !p.PriorityEnabled {
		return options, pressures
	}
	// Draw the role first. Applying the new-session share cap across roles
	// would silently turn an 85/15 primary/secondary split into 60/40.
	if flowEnabled {
		states := make([]mainFlowDispatchState, 0, len(options))
		for _, c := range options {
			states = append(states, mainFlowDispatchState{candidate: c, info: flowInfo[c.ChannelId]})
		}
		pool, _, _ := channelMonitorBuildFlowOptions(states)
		total := 0
		for _, item := range pool {
			total += max(0, item.weight)
		}
		if total > 0 {
			choice := int(draw * float64(total))
			selectedRole := ""
			weights := make(map[int]flowWeightedCandidate, len(pool))
			for _, item := range pool {
				if item.weight <= 0 {
					continue
				}
				weights[item.channelId] = item
				if choice >= 0 {
					choice -= item.weight
					if choice < 0 {
						selectedRole = item.role
					}
				}
			}
			kept := options[:0]
			for _, c := range options {
				weight, ok := weights[c.ChannelId]
				if !ok || weight.role != selectedRole {
					d.Trace(c.ChannelId, "skip", "flow_share")
					continue
				}
				kept = append(kept, c)
			}
			options = kept
		}
	}
	if !s.DynamicPriorityEnabled || s.PriorityStrategy == operation_setting.ChannelMonitorPriorityStrategyManual {
		highest := int64(0)
		for _, c := range options {
			highest = max(highest, c.EffectivePriority)
		}
		kept := options[:0]
		for _, c := range options {
			if c.EffectivePriority != highest {
				d.TraceWithDetails(c.ChannelId, "skip", "lower_priority", DispatchDetails{Priority: &c.EffectivePriority})
				continue
			}
			kept = append(kept, c)
		}
		options = kept
	}
	return options, pressures
}
