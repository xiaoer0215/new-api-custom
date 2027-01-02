package operation_setting

import (
	"errors"
	"math"
	"net/url"
	"reflect"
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

const autoDispatchPoolPrefix = "auto-upstream-"

type DispatchLimit struct {
	Concurrency  int     `json:"concurrency"`
	RPM          int     `json:"rpm"`
	TPM          int     `json:"tpm"`
	Pool         string  `json:"pool"`
	AutoPool     bool    `json:"auto_pool"`
	MaxRate      float64 `json:"max_rate"`
	PriceBlock   bool    `json:"price_block"`
	AutoResume   bool    `json:"auto_resume"`
	SharedWallet bool    `json:"shared_wallet,omitempty"`
	PriceBasis   string  `json:"price_basis,omitempty"`
	MinMargin    float64 `json:"min_margin,omitempty"`
}

func (l DispatchLimit) HasPriceGuard() bool {
	return l.PriceBasis == "sale" || l.PriceBasis == "margin" || l.MaxRate > 0
}

// A group opts into weighted scoring explicitly. Existing policies keep their
// original adaptive weights until the administrator configures the group.
type DispatchGroupTuning struct {
	LatencyMultiple float64              `json:"latency_multiple"`
	MinSuccess      float64              `json:"min_success"`
	PriceTolerance  float64              `json:"price_tolerance"`
	Weights         DispatchScoreWeights `json:"weights"`
}

type DispatchScoreWeights struct {
	Success    int `json:"success"`
	Quality    int `json:"quality"`
	Capacity   int `json:"capacity"`
	FirstByte  int `json:"first_byte"`
	Throughput int `json:"throughput"`
	Completion int `json:"completion"`
	Cache      int `json:"cache"`
	Queue      int `json:"queue"`
	Cost       int `json:"cost"`
	Balance    int `json:"balance"`
}

func (t DispatchGroupTuning) valid() bool {
	if !(t.LatencyMultiple >= 1 && t.LatencyMultiple <= 100 && t.MinSuccess >= 0 && t.MinSuccess <= 100 && t.PriceTolerance >= 0 && t.PriceTolerance <= 100) {
		return false
	}
	w := t.Weights
	total := 0
	for _, v := range []int{w.Success, w.Capacity, w.FirstByte, w.Throughput, w.Completion, w.Cache, w.Queue, w.Cost, w.Balance} {
		if v < 0 || v > 100 {
			return false
		}
		total += v
	}
	return total+w.Quality == 100 && w.Quality >= 0 && w.Quality <= 100
}

type DispatchPolicy struct {
	Enabled           bool                           `json:"enabled"`
	PriorityEnabled   bool                           `json:"priority_enabled"`
	CapacityEnabled   bool                           `json:"capacity_enabled"`
	LoadEnabled       bool                           `json:"load_enabled"`
	StickyKeyEnabled  bool                           `json:"sticky_key_enabled"`
	PoolEnabled       bool                           `json:"pool_enabled"`
	AutoPoolEnabled   bool                           `json:"auto_pool_enabled"`
	QueueEnabled      bool                           `json:"queue_enabled"`
	RecoveryEnabled   bool                           `json:"recovery_enabled"`
	PriceEnabled      bool                           `json:"price_enabled"`
	RejectionsEnabled bool                           `json:"rejections_enabled"`
	TraceEnabled      bool                           `json:"trace_enabled"`
	Groups            []string                       `json:"groups"`
	GroupStrategies   map[string]string              `json:"group_strategies"`
	GroupTuning       map[string]DispatchGroupTuning `json:"group_tuning,omitempty"`
	QueueSize         int                            `json:"queue_size"`
	WaitMs            int                            `json:"wait_ms"`
	RecoverySuccess   int                            `json:"recovery_success"`
	CooldownSeconds   int                            `json:"cooldown_seconds"`
	OverflowPercent   int                            `json:"overflow_percent"`
	Channels          map[string]DispatchLimit       `json:"channels"`
	Pools             map[string]DispatchLimit       `json:"pools"`
	AutoPools         map[string]bool                `json:"auto_pools"`
}

func DefaultDispatchPolicy() DispatchPolicy {
	return DispatchPolicy{
		PriorityEnabled: true, CapacityEnabled: true, LoadEnabled: true, StickyKeyEnabled: true,
		PoolEnabled: true, AutoPoolEnabled: true, QueueEnabled: true, RecoveryEnabled: true, RejectionsEnabled: true, TraceEnabled: true,
		Groups: []string{}, QueueSize: 5, WaitMs: 2000, RecoverySuccess: 3, CooldownSeconds: 60, OverflowPercent: 95,
		GroupStrategies: map[string]string{},
		Channels:        map[string]DispatchLimit{}, Pools: map[string]DispatchLimit{}, AutoPools: map[string]bool{},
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
	if len(p.Groups) > 4096 || len(p.GroupStrategies) > 4096 || len(p.GroupTuning) > 4096 || len(p.Channels) > 20000 || len(p.Pools) > 20000 || len(p.AutoPools) > 20000 {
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
	if p.AutoPools == nil {
		p.AutoPools = map[string]bool{}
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
	for group, tuning := range p.GroupTuning {
		if !validName(group) || strings.Contains(group, ",") || !tuning.valid() {
			return errors.New("invalid dispatch group tuning or weights")
		}
	}
	for name, l := range p.Pools {
		if !validName(name) || !validLimits(l) || l.Pool != "" || l.AutoPool || l.MaxRate != 0 || l.PriceBlock || l.AutoResume || l.PriceBasis != "" || l.MinMargin != 0 {
			return errors.New("invalid shared pool")
		}
	}
	for name, generated := range p.AutoPools {
		if !generated || !validName(name) || !strings.HasPrefix(name, autoDispatchPoolPrefix) {
			return errors.New("invalid automatic shared pool")
		}
		if _, exists := p.Pools[name]; !exists {
			return errors.New("automatic shared pool has no limits")
		}
	}
	for k, l := range p.Channels {
		if (l.PriceBasis != "" && l.PriceBasis != "sale" && l.PriceBasis != "margin") || !(l.MinMargin >= 0 && l.MinMargin <= 100) {
			return errors.New("invalid dispatch price comparison")
		}
		id, err := strconv.Atoi(k)
		if err != nil || id <= 0 || strconv.Itoa(id) != k || !validLimits(l) || l.SharedWallet || l.MaxRate < 0 || l.MaxRate > 1000000 || math.IsNaN(l.MaxRate) {
			return errors.New("invalid channel limits")
		}
		if _, ok := p.Pools[l.Pool]; l.Pool != "" && !ok {
			return errors.New("channel references an unknown pool")
		}
		if l.AutoPool && (l.Pool == "" || !p.AutoPools[l.Pool]) {
			return errors.New("automatic channel pool has an invalid name")
		}
	}
	return nil
}

// DispatchUpstreamIdentity contains only the fields needed for safe automatic
// pool classification. Key is processed in memory and never returned or stored.
type DispatchUpstreamIdentity struct {
	ChannelID int
	Type      int
	BaseURL   string
	Key       string
	MultiKey  bool
}

func normalizeDispatchUpstreamBaseURL(raw string) string {
	parsed, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || parsed.Host == "" || parsed.User != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") {
		return ""
	}
	parsed.Scheme = strings.ToLower(parsed.Scheme)
	parsed.Host = strings.ToLower(parsed.Host)
	parsed.Path = strings.TrimRight(parsed.Path, "/")
	parsed.RawPath = ""
	parsed.Fragment = ""
	return parsed.String()
}

// DispatchUpstreamPoolName returns a stable, irreversible pool ID for one
// channel type, normalized endpoint, and single credential. Multi-key or
// incomplete identities deliberately do not produce a pool name.
func DispatchUpstreamPoolName(identity DispatchUpstreamIdentity) string {
	key := strings.TrimSpace(identity.Key)
	baseURL := normalizeDispatchUpstreamBaseURL(identity.BaseURL)
	if identity.ChannelID <= 0 || identity.Type <= 0 || identity.MultiKey || key == "" || baseURL == "" || strings.ContainsAny(key, "\r\n\x00") {
		return ""
	}
	fingerprint := common.GenerateHMAC("dispatch-upstream-pool\n" + strconv.Itoa(identity.Type) + "\n" + baseURL + "\n" + key)
	return autoDispatchPoolPrefix + fingerprint
}

// ReconcileAutomaticDispatchPools rebuilds generated memberships while
// retaining manual pool assignments. Generated pool limits are derived from
// the current member channel limits, so deleted or changed members cannot
// leave stale limits behind.
func ReconcileAutomaticDispatchPools(policy *DispatchPolicy, identities []DispatchUpstreamIdentity) (*DispatchPolicy, bool) {
	if policy == nil {
		return nil, false
	}
	updated := *policy
	updated.Channels = make(map[string]DispatchLimit, len(policy.Channels)+len(identities))
	for id, limit := range policy.Channels {
		updated.Channels[id] = limit
	}
	updated.Pools = make(map[string]DispatchLimit, len(policy.Pools))
	for name, limit := range policy.Pools {
		updated.Pools[name] = limit
	}
	updated.AutoPools = make(map[string]bool, len(policy.AutoPools))
	for name, generated := range policy.AutoPools {
		updated.AutoPools[name] = generated
	}
	previousAutoPools := make(map[string]bool, len(policy.AutoPools))
	for pool := range policy.AutoPools {
		previousAutoPools[pool] = true
	}
	for id, limit := range updated.Channels {
		if !limit.AutoPool {
			continue
		}
		limit.Pool = ""
		limit.AutoPool = false
		updated.Channels[id] = limit
	}
	manualReferencedPools := make(map[string]bool)
	for _, limit := range updated.Channels {
		if limit.Pool != "" && !limit.AutoPool {
			manualReferencedPools[limit.Pool] = true
		}
	}
	manualSources := make(map[string]bool)
	for _, identity := range identities {
		pool := DispatchUpstreamPoolName(identity)
		if pool == "" {
			continue
		}
		id := strconv.Itoa(identity.ChannelID)
		if updated.Channels[id].Pool != "" && !updated.Channels[id].AutoPool {
			manualSources[pool] = true
		}
	}
	// Drop generated pools before rebuilding them. A generated name that is
	// explicitly referenced by a manually assigned channel becomes a manual
	// pool and keeps its configured limits.
	updated.AutoPools = make(map[string]bool)
	for pool := range previousAutoPools {
		if !manualReferencedPools[pool] {
			delete(updated.Pools, pool)
		}
	}
	if !updated.AutoPoolEnabled {
		return &updated, !reflect.DeepEqual(updated, *policy)
	}

	groups := make(map[string][]int)
	for _, identity := range identities {
		pool := DispatchUpstreamPoolName(identity)
		if pool == "" {
			continue
		}
		id := strconv.Itoa(identity.ChannelID)
		if updated.Channels[id].Pool != "" && !updated.Channels[id].AutoPool {
			continue
		}
		groups[pool] = append(groups[pool], identity.ChannelID)
	}
	for pool, channelIDs := range groups {
		if manualSources[pool] {
			continue
		}
		if _, exists := updated.Pools[pool]; exists && !updated.AutoPools[pool] {
			continue
		}
		if len(channelIDs) < 2 {
			continue
		}
		limit := DispatchLimit{}
		for _, channelID := range channelIDs {
			channelLimit := updated.Channels[strconv.Itoa(channelID)]
			limit.Concurrency = tighterDispatchLimit(limit.Concurrency, channelLimit.Concurrency)
			limit.RPM = tighterDispatchLimit(limit.RPM, channelLimit.RPM)
			limit.TPM = tighterDispatchLimit(limit.TPM, channelLimit.TPM)
		}
		updated.Pools[pool] = DispatchLimit{Concurrency: limit.Concurrency, RPM: limit.RPM, TPM: limit.TPM}
		updated.AutoPools[pool] = true
		for _, channelID := range channelIDs {
			id := strconv.Itoa(channelID)
			channelLimit := updated.Channels[id]
			channelLimit.Pool = pool
			channelLimit.AutoPool = true
			updated.Channels[id] = channelLimit
		}
	}
	return &updated, !reflect.DeepEqual(updated, *policy)
}

func tighterDispatchLimit(current, next int) int {
	if current == 0 {
		return next
	}
	if next == 0 {
		return current
	}
	return min(current, next)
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
