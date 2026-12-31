package model

import (
	"context"
	"encoding/hex"
	"errors"
	"math"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// Price holds are independent of the channel's status, manual fuse and balance
// holds. A successful probe may release only its own hold.
type DispatchPriceState struct {
	ChannelID  int    `gorm:"primaryKey;autoIncrement:false"`
	Source     string `gorm:"size:64"`
	Rate       *float64
	Basis      string `gorm:"size:16"`
	BasisSince int64
	Margin     *float64
	Calls      int
	SampledAt  int64
	CheckedAt  int64
	NextCheck  int64
	Status     string `gorm:"size:20"`
	Blocked    bool
}

type DispatchPriceReading struct {
	ChannelID int      `json:"channel_id"`
	Rate      *float64 `json:"rate"`
	Basis     string   `json:"basis,omitempty"`
	Margin    *float64 `json:"margin,omitempty"`
	Calls     int      `json:"calls,omitempty"`
	Threshold float64  `json:"threshold"`
	At        int64    `json:"at"`
	Status    string   `json:"status"`
	Alert     bool     `json:"alert"`
	Blocked   bool     `json:"blocked"`
}

const dispatchPriceFreshSeconds = 10 * 60

// Serialize refreshes with completed probes, never with relay reads.
var dispatchPriceWriter sync.Mutex
var dispatchPrices = struct {
	sync.RWMutex
	byChannel map[int]DispatchPriceState
}{byChannel: make(map[int]DispatchPriceState)}

// Key and host changes invalidate samples. This digest stays server-side.
func DispatchPriceSource(ch *Channel) string {
	protocol := ch.MonitorBalanceProtocol()
	base := strings.TrimRight(ch.GetBaseURL(), "/")
	key := strings.TrimSpace(ch.Key)
	if protocol == "" || base == "" || key == "" {
		return ""
	}
	base = strings.TrimSuffix(base, "/v1")
	if protocol == "newapi" {
		base = strings.TrimSuffix(base, "/api")
	}
	return hex.EncodeToString(common.Sha256Raw([]byte(protocol + "\n" + base + "\n" + ch.GetSetting().Proxy + "\n" + key)))
}

func dispatchBillSource(ch *Channel) string {
	return hex.EncodeToString(common.Sha256Raw([]byte(strconv.Itoa(ch.Type) + "\n" + ch.GetBaseURL() + "\n" + ch.Key)))
}

func (s DispatchPriceState) reading(id int, limit operation_setting.DispatchLimit, enabled bool, now int64) DispatchPriceReading {
	if limit.PriceBasis != s.Basis {
		s = DispatchPriceState{}
	}
	r := DispatchPriceReading{ChannelID: id, Rate: s.Rate, Threshold: limit.MaxRate, At: s.SampledAt, Status: s.Status}
	hasValue := r.Rate != nil
	if limit.PriceBasis != "" {
		r.Basis, r.Margin, r.Calls, r.Threshold = limit.PriceBasis, s.Margin, s.Calls, 0
		if limit.PriceBasis == "margin" {
			r.Threshold = limit.MinMargin
		}
		hasValue = r.Margin != nil
	}
	if r.Status == "" {
		r.Status = "unknown"
	}
	if r.Status == "current" && (!hasValue || r.At <= 0 || r.At > now || now-r.At > dispatchPriceFreshSeconds) {
		r.Status = "stale"
	}
	if !enabled || !limit.HasPriceGuard() {
		return r
	}
	if limit.PriceBasis != "" {
		r.Alert = r.Status == "current" && *r.Margin < r.Threshold-1e-9
	} else {
		r.Alert = r.Status == "current" && *r.Rate > limit.MaxRate
	}
	r.Blocked = limit.PriceBlock && (r.Alert || (s.Blocked && (!limit.AutoResume || r.Status != "current")))
	return r
}

// DispatchPriceBlocked performs a memory-only check. The caller has already
// applied the group scope. Unknown readings neither create nor lift a hold.
func DispatchPriceBlocked(policy *operation_setting.DispatchPolicy, channelID int) bool {
	if policy == nil || !policy.Enabled || !policy.PriceEnabled {
		return false
	}
	limit := policy.Channels[strconv.Itoa(channelID)]
	if !limit.PriceBlock || !limit.HasPriceGuard() {
		return false
	}
	dispatchPrices.RLock()
	s := dispatchPrices.byChannel[channelID]
	dispatchPrices.RUnlock()
	return s.reading(channelID, limit, true, time.Now().Unix()).Blocked
}

func DispatchPriceSnapshot(policy *operation_setting.DispatchPolicy) []DispatchPriceReading {
	out := make([]DispatchPriceReading, 0)
	if policy == nil {
		return out
	}
	now := time.Now().Unix()
	dispatchPrices.RLock()
	for key, limit := range policy.Channels {
		if !limit.HasPriceGuard() {
			continue
		}
		id, _ := strconv.Atoi(key)
		out = append(out, dispatchPrices.byChannel[id].reading(id, limit, policy.Enabled && policy.PriceEnabled, now))
	}
	dispatchPrices.RUnlock()
	sort.Slice(out, func(i, j int) bool { return out[i].ChannelID < out[j].ChannelID })
	return out
}

// RefreshDispatchPrices restores the latch after restart and reconciles
// administrator changes. Only the master polls upstreams. All nodes can read.
func RefreshDispatchPrices(ctx context.Context, policy *operation_setting.DispatchPolicy) error {
	dispatchPriceWriter.Lock()
	defer dispatchPriceWriter.Unlock()
	cache := make(map[int]DispatchPriceState)
	if policy == nil {
		return errors.New("missing dispatch policy")
	}
	var rows []DispatchPriceState
	if err := DB.WithContext(ctx).Find(&rows).Error; err != nil {
		return err
	}
	ids := make([]int, 0, len(rows))
	for _, s := range rows {
		if policy.Enabled && policy.PriceEnabled && policy.Channels[strconv.Itoa(s.ChannelID)].HasPriceGuard() {
			ids = append(ids, s.ChannelID)
		}
	}
	sources := make(map[int]string, len(ids))
	for len(ids) > 0 {
		n := min(len(ids), 500)
		var channels []Channel
		if err := DB.WithContext(ctx).Where("id IN ?", ids[:n]).Find(&channels).Error; err != nil {
			return err
		}
		for i := range channels {
			id := channels[i].Id
			if policy.Channels[strconv.Itoa(id)].PriceBasis != "" {
				sources[id] = dispatchBillSource(&channels[i])
			} else {
				sources[id] = DispatchPriceSource(&channels[i])
			}
		}
		ids = ids[n:]
	}
	now := time.Now().Unix()
	for _, s := range rows {
		source, ok := sources[s.ChannelID]
		limit := policy.Channels[strconv.Itoa(s.ChannelID)]
		valid := ok && s.Source == source && s.Basis == limit.PriceBasis
		hold := valid && s.reading(s.ChannelID, limit, true, now).Blocked
		if s.Blocked != hold {
			if err := DB.WithContext(ctx).Model(&DispatchPriceState{}).Where("channel_id = ? AND checked_at = ?", s.ChannelID, s.CheckedAt).Update("blocked", hold).Error; err != nil {
				return err
			}
			s.Blocked = hold
		}
		if valid {
			cache[s.ChannelID] = s
		}
	}
	dispatchPrices.Lock()
	dispatchPrices.byChannel = cache
	dispatchPrices.Unlock()
	return nil
}

func DispatchPriceDue(ch *Channel, now int64) bool {
	dispatchPrices.RLock()
	s := dispatchPrices.byChannel[ch.Id]
	dispatchPrices.RUnlock()
	return s.Source != DispatchPriceSource(ch) || now >= s.NextCheck
}

// RecordDispatchPrice stores a confirmed effective rate or a failed check.
// Never use historical group list prices, guesses or synthetic zeroes here.
func RecordDispatchPrice(ctx context.Context, ch *Channel, rate *float64, status string, retryAfter time.Duration) error {
	if ch == nil || ch.Id <= 0 || (rate != nil && (*rate < 0 || math.IsNaN(*rate) || math.IsInf(*rate, 0))) {
		return errors.New("invalid dispatch rate")
	}
	if status != "current" && status != "unavailable" && status != "unknown" && status != "unsupported" || (status == "current") != (rate != nil) {
		return errors.New("invalid dispatch observation")
	}
	dispatchPriceWriter.Lock()
	defer dispatchPriceWriter.Unlock()
	policy := operation_setting.GetDispatchPolicy()
	limit := policy.Channels[strconv.Itoa(ch.Id)]
	if !policy.Enabled || !policy.PriceEnabled || limit.MaxRate <= 0 || limit.PriceBasis != "" {
		return nil
	}
	source := DispatchPriceSource(ch)
	if source == "" && rate != nil {
		return errors.New("missing dispatch price source")
	}
	var s DispatchPriceState
	var before, wasAlert bool
	if err := DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var current Channel
		if err := lockForUpdate(tx).First(&current, ch.Id).Error; err != nil {
			return err
		}
		if DispatchPriceSource(&current) != source {
			return errors.New("dispatch price source changed")
		}
		if err := tx.Where("channel_id = ?", ch.Id).Limit(1).Find(&s).Error; err != nil {
			return err
		}
		if s.Source != source || s.Basis != "" {
			s = DispatchPriceState{}
		}
		before = s.Blocked
		now := time.Now().Unix()
		wasAlert = s.reading(ch.Id, limit, true, now).Alert
		s.Source, s.ChannelID, s.Status, s.CheckedAt = source, ch.Id, status, now
		s.NextCheck = now + int64(max(2*time.Minute, retryAfter)/time.Second)
		if rate != nil {
			v := *rate
			s.Rate, s.SampledAt = &v, now
		}
		s.Blocked = s.reading(ch.Id, limit, true, now).Blocked
		return tx.Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "channel_id"}}, UpdateAll: true}).Create(&s).Error
	}); err != nil {
		return err
	}
	dispatchPrices.Lock()
	dispatchPrices.byChannel[ch.Id] = s
	dispatchPrices.Unlock()
	if alert := s.reading(ch.Id, limit, true, s.CheckedAt).Alert; before != s.Blocked || (alert && !wasAlert) {
		common.SysLog(common.LogText("upstream price protection channel=%d alert=%t blocked=%t threshold=%g", ch.Id, alert, s.Blocked, limit.MaxRate))
	}
	return nil
}
