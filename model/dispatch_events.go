package model

import (
	"sort"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/setting/operation_setting"
)

// Only bounded, structured metadata belongs here. Never retain headers, request
// bodies, provider error text, key material or raw session identifiers.
type DispatchEvent struct {
	At        int64  `json:"at"`
	RequestID string `json:"request_id"`
	Group     string `json:"group"`
	Model     string `json:"model"`
	ChannelID int    `json:"channel_id"`
	Action    string `json:"action"`
	Reason    string `json:"reason"`
	DispatchDetails
}

// KeySlot is one-based and local to the channel. No key material or stable
// credential digest is ever passed to the history writer or the browser.
type DispatchDetails struct {
	Stage           string   `json:"stage,omitempty" gorm:"size:16"`
	HTTPStatus      int      `json:"http_status,omitempty"`
	QueueMS         *int64   `json:"queue_ms,omitempty"`
	KeySlot         int      `json:"key_slot,omitempty"`
	Priority        *int64   `json:"priority,omitempty"`
	Score           *float64 `json:"score,omitempty"`
	Weight          *float64 `json:"weight,omitempty"`
	SuccessRatio    *float64 `json:"success_ratio,omitempty"`
	LatencyMS       int      `json:"latency_ms,omitempty"`
	UpstreamRatio   *float64 `json:"upstream_ratio,omitempty"`
	QualityScore    *float64 `json:"quality_score,omitempty"`
	Pressure        *float64 `json:"pressure,omitempty"`
	CompletionRatio *float64 `json:"completion_ratio,omitempty"`
	CacheHitRatio   *float64 `json:"cache_hit_ratio,omitempty"`
	CacheHit        *bool    `json:"cache_hit,omitempty"`
	Waiting         *int     `json:"waiting,omitempty"`
	UnitCost        *float64 `json:"unit_cost,omitempty"`
	Balance         *float64 `json:"balance,omitempty"`
	Quota           *int     `json:"quota,omitempty"`
	Truncated       bool     `json:"truncated,omitempty"`
}

// Capture the inputs used at selection time, including the selector's
// cold-start defaults. Do not fetch health or pricing again when tracing.
func (c *dispatchCandidate) traceDetails() DispatchDetails {
	details := DispatchDetails{
		Priority:  &c.priority,
		LatencyMS: max(c.latencyMs, 0),
		Waiting:   &c.waiting,
	}
	if c.successKnown {
		details.SuccessRatio = &c.success
	}
	if c.unitCost >= 0 {
		details.UnitCost = &c.unitCost
	}
	if c.balance >= 0 {
		details.Balance = &c.balance
	}
	if c.hasUpstreamRatio {
		details.UpstreamRatio = &c.upstreamRatio
	}
	if c.qualityKnown {
		details.QualityScore = &c.qualityScore
	}
	if c.capacityKnown {
		details.Pressure = &c.pressure
	}
	if c.weight > 0 {
		details.Weight, details.Score = &c.weight, &c.score
		details.CompletionRatio, details.CacheHitRatio = &c.complete, &c.hit
	}
	return details
}

type DispatchRejection struct {
	Reason string `json:"reason"`
	Count  uint64 `json:"count"`
	LastAt int64  `json:"last_at"`
}

var dispatchEvents = struct {
	sync.Mutex
	rows        [8192]DispatchEvent
	next, count int
	rejects     map[string]DispatchRejection
}{rejects: make(map[string]DispatchRejection)}

func RecordDispatchRejection(row DispatchEvent) {
	p := operation_setting.GetDispatchPolicy()
	if !p.Enabled || !p.RejectionsEnabled {
		return
	}
	row.At, row.Action = time.Now().Unix(), "reject"
	row.Reason = normalizeDispatchHistoryReason(row.Reason)
	switch row.Reason {
	case "invalid_token":
		row.Stage = "auth"
	case "ip_restricted", "access_denied", "api_paused":
		row.Stage = "access"
	case "system_cpu_overloaded", "system_memory_overloaded", "system_disk_overloaded":
		row.Stage = "performance"
	case "user_concurrency", "user_rpm", "model_rate":
		row.Stage = "rate_limit"
	case "insufficient_balance", "token_quota":
		row.Stage = "billing"
	default:
		row.Stage = "dispatch"
	}
	recordDispatchEvent(row, true)
}

func recordDispatchEvent(row DispatchEvent, persist bool) {
	row.RequestID = sanitizeDispatchHistoryLabel(row.RequestID, 128)
	row.Group = sanitizeDispatchHistoryLabel(row.Group, 128)
	row.Model = sanitizeDispatchHistoryLabel(row.Model, 200)
	dispatchEvents.Lock()
	if row.Action == "reject" {
		r := dispatchEvents.rejects[row.Reason]
		r.Reason = row.Reason
		r.Count++
		r.LastAt = row.At
		dispatchEvents.rejects[row.Reason] = r
	}
	dispatchEvents.rows[dispatchEvents.next] = row
	dispatchEvents.next = (dispatchEvents.next + 1) % len(dispatchEvents.rows)
	dispatchEvents.count = min(dispatchEvents.count+1, len(dispatchEvents.rows))
	dispatchEvents.Unlock()
	if persist {
		if event, ok := dispatchHistoryEventFromTrace(row); ok {
			enqueueDispatchHistoryEvent(event)
		}
	}
}

func (d *DispatchRequest) Trace(id int, action, reason string) {
	d.TraceWithDetails(id, action, reason, DispatchDetails{})
}

func (d *DispatchRequest) TraceWithDetails(id int, action, reason string, details DispatchDetails) {
	if d == nil || !d.Policy.Applies(d.Group) || !d.Policy.TraceEnabled {
		return
	}
	if reason == "cancel" {
		reason = "canceled"
	}
	// Reserve room for the outcome even if there are many candidate channels.
	limit := uint32(maxDispatchHistoryEventsPerRequest)
	if action == "skip" || action == "candidate" {
		limit -= 8
	}
	count := d.historyEventCount.Load()
	for count < limit && !d.historyEventCount.CompareAndSwap(count, count+1) {
		count = d.historyEventCount.Load()
	}
	if count >= limit {
		d.historyTruncated.Store(true)
	}
	details.Truncated = d.historyTruncated.Load() || count+1 == maxDispatchHistoryEventsPerRequest
	recordDispatchEvent(DispatchEvent{
		At: time.Now().Unix(), RequestID: d.RequestID, Group: d.Group, Model: d.Model,
		ChannelID: id, Action: action, Reason: reason, DispatchDetails: details,
	}, count < limit)
}

func (d *DispatchRequest) traceFiltered(original, kept []int) {
	pass := make(map[int]bool, len(kept))
	for _, id := range kept {
		pass[id] = true
	}
	for _, id := range original {
		if !pass[id] {
			d.Trace(id, "skip", "unsupported")
		}
	}
}

func DispatchEvents(requestID string) ([]DispatchRejection, []DispatchEvent) {
	dispatchEvents.Lock()
	defer dispatchEvents.Unlock()
	rejected := make([]DispatchRejection, 0, len(dispatchEvents.rejects))
	for _, r := range dispatchEvents.rejects {
		rejected = append(rejected, r)
	}
	sort.Slice(rejected, func(i, j int) bool { return rejected[i].Reason < rejected[j].Reason })
	rows := make([]DispatchEvent, 0, 100)
	for i := 1; i <= dispatchEvents.count; i++ {
		r := dispatchEvents.rows[(dispatchEvents.next-i+len(dispatchEvents.rows))%len(dispatchEvents.rows)]
		if requestID == "" || r.RequestID == requestID {
			rows = append(rows, r)
		}
		if requestID == "" && len(rows) >= 300 {
			break
		}
	}
	return rejected, rows
}
