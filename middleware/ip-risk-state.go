package middleware

import (
	"container/list"
	"sort"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
)

type IPRiskBan struct {
	ID        string `json:"id"`
	Kind      string `json:"kind"`
	Target    string `json:"target"`
	Reason    string `json:"reason"`
	CreatedAt int64  `json:"created_at"`
	ExpiresAt int64  `json:"expires_at"`
}

type IPRiskEvent struct {
	ID      uint64 `json:"id"`
	At      int64  `json:"at"`
	Host    string `json:"host"`
	IP      string `json:"ip"`
	Country string `json:"country"`
	Action  string `json:"action"`
	Reason  string `json:"reason"`
	Target  string `json:"target"`
}

type IPRiskSnapshot struct {
	Attempts uint64        `json:"attempts"`
	Failures uint64        `json:"failures"`
	Blocked  uint64        `json:"blocked"`
	Observed uint64        `json:"observed"`
	Bans     []IPRiskBan   `json:"bans"`
	Events   []IPRiskEvent `json:"events"`
}

const (
	maxRiskWindows = 32768
	maxRiskBans    = 4096
	maxRiskEvents  = 500
)

type riskWindow struct {
	key     string
	expires int64
	hits    int
}

// Protect the login path with bounded per-process state. All operations on
// counters and decisions use the same lock. Never hold it across authentication.
type ipRiskGuard struct {
	mu         sync.Mutex
	now        func() time.Time
	raw        string
	policy     *ipRiskPolicy
	windows    map[string]*list.Element
	recent     list.List
	bans       map[string]IPRiskBan
	lastPurge  int64
	totals     IPRiskSnapshot
	events     [maxRiskEvents]IPRiskEvent
	eventCount uint64
}

var passwordIPRisk = &ipRiskGuard{now: time.Now}

// A fixed-size counter per key avoids allocating an entry for every request.
func (g *ipRiskGuard) count(key string, seconds int, now int64) int {
	elem := g.windows[key]
	if elem == nil {
		if len(g.windows) >= maxRiskWindows {
			g.clearWindow(g.recent.Back().Value.(*riskWindow).key)
		}
		elem = g.recent.PushFront(&riskWindow{key: key})
		g.windows[key] = elem
	} else {
		g.recent.MoveToFront(elem)
	}
	w := elem.Value.(*riskWindow)
	if w.expires <= now {
		w.hits, w.expires = 0, now+int64(seconds)
	}
	w.hits++
	return w.hits
}

func (g *ipRiskGuard) clearWindow(key string) {
	if elem := g.windows[key]; elem != nil {
		g.recent.Remove(elem)
		delete(g.windows, key)
	}
}

func (g *ipRiskGuard) record(event IPRiskEvent, action, reason, target string, now int64) {
	event.ID = g.eventCount + 1
	event.At, event.Action, event.Reason, event.Target = now, action, reason, target
	g.events[g.eventCount%maxRiskEvents] = event
	g.eventCount++
}

func (g *ipRiskGuard) activeBan(key string, now int64) (IPRiskBan, bool) {
	ban, exists := g.bans[key]
	if exists && ban.ExpiresAt <= now {
		delete(g.bans, key)
		return IPRiskBan{}, false
	}
	return ban, exists
}

func (g *ipRiskGuard) ban(event IPRiskEvent, kind, target, reason string, duration int, now int64) bool {
	if _, exists := g.activeBan(target, now); exists {
		return false
	}
	if len(g.bans) >= maxRiskBans && now != g.lastPurge {
		g.lastPurge = now
		for key := range g.bans {
			g.activeBan(key, now)
		}
	}
	if len(g.bans) >= maxRiskBans {
		// Preserve existing sanctions and retain the counter for later attempts.
		return false
	}
	g.bans[target] = IPRiskBan{
		ID: common.GetUUID(), Kind: kind, Target: target, Reason: reason,
		CreatedAt: now, ExpiresAt: now + int64(duration),
	}
	g.clearWindow(target)
	g.clearWindow("attempts:" + target)
	if g.policy.ObserveOnly {
		g.totals.Observed++
		g.record(event, "observed", reason, target, now)
	} else {
		g.record(event, "banned", reason, target, now)
	}
	return true
}

func GetIPRiskSnapshot() IPRiskSnapshot {
	return passwordIPRisk.snapshot()
}

func (g *ipRiskGuard) snapshot() IPRiskSnapshot {
	g.mu.Lock()
	g.syncPolicy()
	now := g.now().Unix()
	result := g.totals
	result.Bans = []IPRiskBan{}
	for key := range g.bans {
		if ban, active := g.activeBan(key, now); active && !g.policy.ObserveOnly {
			result.Bans = append(result.Bans, ban)
		}
	}
	result.Events = make([]IPRiskEvent, min(g.eventCount, maxRiskEvents))
	for i := range result.Events {
		result.Events[i] = g.events[(g.eventCount-1-uint64(i))%maxRiskEvents]
	}
	g.mu.Unlock()
	sort.Slice(result.Bans, func(i, j int) bool {
		if result.Bans[i].CreatedAt == result.Bans[j].CreatedAt {
			return result.Bans[i].ID < result.Bans[j].ID
		}
		return result.Bans[i].CreatedAt > result.Bans[j].CreatedAt
	})
	return result
}

// A stale release request must never remove a later ban on the same address.
func ReleaseIPRiskBan(id string) bool {
	return passwordIPRisk.release(id)
}

func (g *ipRiskGuard) release(id string) bool {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.syncPolicy()
	now := g.now().Unix()
	for target, ban := range g.bans {
		if id == ban.ID && !g.policy.ObserveOnly && ban.ExpiresAt > now {
			delete(g.bans, target)
			g.record(IPRiskEvent{}, "released", ban.Reason, target, now)
			return true
		}
	}
	return false
}
