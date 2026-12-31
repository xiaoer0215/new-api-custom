package model

import (
	"context"
	"strconv"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"
)

type alertCacheMinute struct {
	minute, total, hits int64
}

// Only completed requests with known cache usage contribute. Keep a five-minute
// moving count instead of scanning the consumption log once per minute.
func recentCacheHits(now time.Time) map[int]alertCacheMinute {
	minute := now.Unix() / 60
	values := make(map[int]alertCacheMinute)
	liveDispatch.Lock()
	defer liveDispatch.Unlock()
	for key, metrics := range liveDispatch.metrics {
		v := values[key.ChannelId]
		for _, bucket := range metrics.cacheSamples {
			if bucket.minute > minute-5 && bucket.minute <= minute {
				v.total += bucket.total
				v.hits += bucket.hits
			}
		}
		values[key.ChannelId] = v
	}
	return values
}

type opsSignal struct {
	key       string
	kind      string
	target    string
	channelID int
	critical  bool
	active    bool
	reading   float64
	threshold float64
	unit      string
}

func collectOpsSignals(ctx context.Context, settings OpsAlertSettings, now time.Time) ([]opsSignal, error) {
	var channels []Channel
	if err := DB.WithContext(ctx).Select("id", "name", "status").Find(&channels).Error; err != nil {
		return nil, err
	}
	ids := make([]int, 0, len(channels))
	for _, ch := range channels {
		if ch.Status == common.ChannelStatusEnabled {
			ids = append(ids, ch.Id)
		}
	}
	policy := operation_setting.GetDispatchPolicy()
	load := DispatchAvailabilityBatch(policy, ids, 0)
	prices := make(map[int]DispatchPriceReading)
	if policy.Enabled && policy.PriceEnabled {
		for _, p := range DispatchPriceSnapshot(policy) {
			prices[p.ChannelID] = p
		}
	}
	hits := recentCacheHits(now)
	signals := make([]opsSignal, 0, len(channels))
	for _, ch := range channels {
		id := strconv.Itoa(ch.Id)
		if ch.Status != common.ChannelStatusEnabled && ch.Status != common.ChannelStatusAutoDisabled {
			continue
		}
		_, throttled := GetChannelMonitor429TemporaryBlock(ch.Id)
		fault := ch.Status == common.ChannelStatusAutoDisabled || throttled || IsChannelMonitorBalanceBlocked(ch.Id)
		signals = append(signals, opsSignal{key: "channel:" + id, kind: "channel", target: ch.Name, channelID: ch.Id, active: fault, critical: true})
		if ch.Status != common.ChannelStatusEnabled {
			continue
		}
		if p, ok := prices[ch.Id]; ok && p.Status == "current" {
			reading, unit := p.Rate, "x"
			if p.Basis != "" {
				reading, unit = p.Margin, "%"
			}
			if reading != nil {
				signals = append(signals, opsSignal{key: "price:" + id, kind: "price", target: ch.Name, channelID: ch.Id, critical: p.Blocked,
					active: p.Alert, reading: *reading, threshold: p.Threshold, unit: unit})
			}
		}
		if v, ok := load[ch.Id]; ok && v.load >= 0 && v.reason != "cooldown" && v.reason != "pool_cooldown" {
			percent := 100 * v.load
			signals = append(signals, opsSignal{key: "load:" + id, kind: "load", target: ch.Name, channelID: ch.Id,
				active: percent >= float64(settings.LoadPercent), critical: percent >= 100, reading: percent, threshold: float64(settings.LoadPercent), unit: "%"})
		}
		if v := hits[ch.Id]; settings.CachePercent > 0 && v.total >= 10 {
			percent := 100 * float64(v.hits) / float64(v.total)
			signals = append(signals, opsSignal{key: "cache:" + id, kind: "cache", target: ch.Name, channelID: ch.Id,
				active: percent < float64(settings.CachePercent), reading: percent, threshold: float64(settings.CachePercent), unit: "%"})
		}
	}

	status, config := common.GetSystemStatus(), common.GetPerformanceMonitorConfig()
	if config.Enabled && !status.SampledAt.IsZero() && now.Sub(status.SampledAt) <= 30*time.Second {
		for _, sensor := range []struct {
			name       string
			current    float64
			threshold  int
			overloaded bool
		}{
			{"CPU", status.CPUUsage, config.CPUThreshold, status.CPUOverloaded},
			{"Memory", status.MemoryUsage, config.MemoryThreshold, status.MemoryOverloaded},
			{"Disk", status.DiskUsage, config.DiskThreshold, status.DiskOverloaded},
		} {
			if sensor.threshold > 0 {
				signals = append(signals, opsSignal{key: "system:" + sensor.name, kind: "system", target: sensor.name, critical: true,
					active: sensor.overloaded && int(sensor.current) > sensor.threshold, reading: sensor.current, threshold: float64(sensor.threshold), unit: "%"})
			}
		}
	}
	wallets, err := accountWalletReadings(ctx)
	if err != nil {
		return signals, err
	}
	for key, reading := range wallets {
		row := reading.row
		signals = append(signals, opsSignal{key: "balance:" + key, kind: "balance", target: row.Name, channelID: row.ID, critical: *row.Amount <= 0,
			active: *row.Amount <= reading.threshold, reading: *row.Amount, threshold: reading.threshold, unit: row.Unit})
	}
	return signals, captureWalletReminders(ctx, wallets, "managed")
}
