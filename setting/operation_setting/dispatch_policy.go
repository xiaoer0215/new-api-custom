package operation_setting

import (
	"errors"
	"math"
	"slices"
	"strconv"
	"strings"
	"sync/atomic"
	"unicode"

	"github.com/QuantumNous/new-api/common"
)

const DispatchPolicyKey = "ChannelDispatchPolicy"

const (
	DispatchGroupStrategyCost      = "cost"
	DispatchGroupStrategyStability = "stability"
	DispatchGroupStrategyValue     = "value"
)

type DispatchLimit struct {
	Concurrency int     `json:"concurrency"`
	RPM         int     `json:"rpm"`
	TPM         int     `json:"tpm"`
	Pool        string  `json:"pool"`
	MaxRate     float64 `json:"max_rate"`
	PriceBlock  bool    `json:"price_block"`
	AutoResume  bool    `json:"auto_resume"`
}

type DispatchPolicy struct {
	Enabled           bool                     `json:"enabled"`
	PriorityEnabled   bool                     `json:"priority_enabled"`
	CapacityEnabled   bool                     `json:"capacity_enabled"`
	LoadEnabled       bool                     `json:"load_enabled"`
	StickyKeyEnabled  bool                     `json:"sticky_key_enabled"`
	PoolEnabled       bool                     `json:"pool_enabled"`
	QueueEnabled      bool                     `json:"queue_enabled"`
	RecoveryEnabled   bool                     `json:"recovery_enabled"`
	PriceEnabled      bool                     `json:"price_enabled"`
	RejectionsEnabled bool                     `json:"rejections_enabled"`
	TraceEnabled      bool                     `json:"trace_enabled"`
	Groups            []string                 `json:"groups"`
	GroupStrategies   map[string]string        `json:"group_strategies"`
	QueueSize         int                      `json:"queue_size"`
	WaitMs            int                      `json:"wait_ms"`
	RecoverySuccess   int                      `json:"recovery_success"`
	CooldownSeconds   int                      `json:"cooldown_seconds"`
	OverflowPercent   int                      `json:"overflow_percent"`
	Channels          map[string]DispatchLimit `json:"channels"`
	Pools             map[string]DispatchLimit `json:"pools"`
}

func DefaultDispatchPolicy() DispatchPolicy {
	return DispatchPolicy{
		PriorityEnabled: true, CapacityEnabled: true, LoadEnabled: true, StickyKeyEnabled: true,
		PoolEnabled: true, QueueEnabled: true, RecoveryEnabled: true, RejectionsEnabled: true, TraceEnabled: true,
		Groups: []string{}, QueueSize: 5, WaitMs: 2000, RecoverySuccess: 3, CooldownSeconds: 60, OverflowPercent: 95,
		GroupStrategies: map[string]string{},
		Channels:        map[string]DispatchLimit{}, Pools: map[string]DispatchLimit{},
	}
}

func (p *DispatchPolicy) Applies(group string) bool {
	return p != nil && p.Enabled && (len(p.Groups) == 0 || slices.Contains(p.Groups, group))
}

// StrategyForGroup returns value-for-money for groups without an explicit strategy.
func (p *DispatchPolicy) StrategyForGroup(group string) string {
	if p == nil {
		return DispatchGroupStrategyValue
	}
	if strategy := p.GroupStrategies[group]; strategy != "" {
		return strategy
	}
	return DispatchGroupStrategyValue
}

func (p *DispatchPolicy) Validate() error {
	if p.QueueSize < 0 || p.QueueSize > 1000 || p.WaitMs < 0 || p.WaitMs > 30000 || p.RecoverySuccess < 1 || p.RecoverySuccess > 1000 || p.CooldownSeconds < 1 || p.CooldownSeconds > 86400 || p.OverflowPercent < 1 || p.OverflowPercent > 100 {
		return errors.New("invalid dispatch queue, recovery or overflow limits")
	}
	if len(p.Groups) > 4096 || len(p.GroupStrategies) > 4096 || len(p.Channels) > 20000 || len(p.Pools) > 4096 {
		return errors.New("dispatch policy is too large")
	}
	if p.Groups == nil {
		p.Groups = []string{}
	}
	if p.GroupStrategies == nil {
		p.GroupStrategies = map[string]string{}
	}
	if p.Channels == nil {
		p.Channels = map[string]DispatchLimit{}
	}
	if p.Pools == nil {
		p.Pools = map[string]DispatchLimit{}
	}
	validName := func(s string) bool {
		return len(s) > 0 && len(s) <= 128 && strings.TrimSpace(s) == s && strings.IndexFunc(s, unicode.IsControl) < 0
	}
	validLimits := func(l DispatchLimit) bool {
		return l.Concurrency >= 0 && l.Concurrency <= 1000000 && l.RPM >= 0 && l.RPM <= 100000000 && l.TPM >= 0 && l.TPM <= 2000000000
	}
	for _, g := range p.Groups {
		if !validName(g) || strings.Contains(g, ",") {
			return errors.New("invalid dispatch group")
		}
	}
	for group, strategy := range p.GroupStrategies {
		if !validName(group) || strings.Contains(group, ",") {
			return errors.New("invalid dispatch strategy group")
		}
		if strategy != DispatchGroupStrategyCost && strategy != DispatchGroupStrategyStability && strategy != DispatchGroupStrategyValue {
			return errors.New("invalid dispatch group strategy")
		}
	}
	for name, l := range p.Pools {
		if !validName(name) || !validLimits(l) || l.Pool != "" || l.MaxRate != 0 || l.PriceBlock || l.AutoResume {
			return errors.New("invalid shared pool")
		}
	}
	for k, l := range p.Channels {
		id, err := strconv.Atoi(k)
		if err != nil || id <= 0 || strconv.Itoa(id) != k || !validLimits(l) || l.MaxRate < 0 || l.MaxRate > 1000000 || math.IsNaN(l.MaxRate) {
			return errors.New("invalid channel limits")
		}
		if _, ok := p.Pools[l.Pool]; l.Pool != "" && !ok {
			return errors.New("channel references an unknown pool")
		}
	}
	return nil
}

var dispatchPolicy atomic.Pointer[DispatchPolicy]

func init() { p := DefaultDispatchPolicy(); dispatchPolicy.Store(&p) }

// GetDispatchPolicy returns an immutable snapshot. Never edit its maps in place.
func GetDispatchPolicy() *DispatchPolicy { return dispatchPolicy.Load() }

func ParseDispatchPolicy(raw string) (*DispatchPolicy, error) {
	p := DefaultDispatchPolicy()
	if len(raw) > 4<<20 || !strings.HasPrefix(strings.TrimSpace(raw), "{") {
		return nil, errors.New("invalid dispatch policy")
	}
	if err := common.UnmarshalJsonStr(raw, &p); err != nil {
		return nil, err
	}
	if err := p.Validate(); err != nil {
		return nil, err
	}
	return &p, nil
}

func LoadDispatchPolicy(raw string) error {
	p, err := ParseDispatchPolicy(raw)
	if err != nil {
		return err
	}
	dispatchPolicy.Store(p)
	return nil
}
