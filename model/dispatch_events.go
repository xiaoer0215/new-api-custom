package model

import (
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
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

func RecordDispatchRejection(reason string) {
	p := operation_setting.GetDispatchPolicy()
	if !p.Enabled || !p.RejectionsEnabled {
		return
	}
	reason = normalizeDispatchHistoryReason(reason)
	dispatchEvents.Lock()
	r := dispatchEvents.rejects[reason]
	r.Reason = reason
	r.Count++
	r.LastAt = time.Now().Unix()
	dispatchEvents.rejects[reason] = r
	dispatchEvents.Unlock()
	enqueueDispatchHistoryEvent(DispatchHistoryEvent{
		At:       r.LastAt,
		NodeName: sanitizeDispatchHistoryLabel(common.NodeName, 128),
		Action:   "reject",
		Reason:   normalizeDispatchHistoryReason(reason),
	})
}

func (d *DispatchRequest) Trace(id int, action, reason string) {
	if d == nil || !d.Policy.Applies(d.Group) || !d.Policy.TraceEnabled {
		return
	}
	if reason == "cancel" {
		reason = "canceled"
	}
	// Reject oversized labels rather than keeping a substring of unbounded input.
	name, group := d.Model, d.Group
	if len(name) > 200 {
		name = "…"
	}
	if len(group) > 128 {
		group = "…"
	}
	requestID := d.RequestID
	if len(requestID) > 128 {
		requestID = ""
	}
	row := DispatchEvent{At: time.Now().Unix(), RequestID: strings.Clone(requestID), Group: strings.Clone(group), Model: strings.Clone(name), ChannelID: id, Action: action, Reason: reason}
	dispatchEvents.Lock()
	dispatchEvents.rows[dispatchEvents.next] = row
	dispatchEvents.next = (dispatchEvents.next + 1) % len(dispatchEvents.rows)
	dispatchEvents.count = min(dispatchEvents.count+1, len(dispatchEvents.rows))
	dispatchEvents.Unlock()
	if persistent, ok := dispatchHistoryEventFromTrace(row); ok && d.historyEventCount.Add(1) <= maxDispatchHistoryEventsPerRequest {
		enqueueDispatchHistoryEvent(persistent)
	}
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
