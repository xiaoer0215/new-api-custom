package model

import (
	"context"
	"errors"
	"math"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/shopspring/decimal"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// Sub2APIUsageCheckpoint tracks the upstream key's cumulative daily usage.
// The API only exposes aggregate usage. A delta is attached to an individual
// log only when one request matches one local consume log. Multi-request deltas
// are preserved as a separate batch and never split into fabricated call costs.
type Sub2APIUsageCheckpoint struct {
	ChannelID  int     `json:"channel_id" gorm:"primaryKey;autoIncrement:false"`
	Period     string  `json:"period" gorm:"size:16"`
	Requests   int64   `json:"requests"`
	ActualCost float64 `json:"actual_cost"`
	LastLogID  int     `json:"last_log_id"`
	SampledAt  int64   `json:"sampled_at"`
}

// Sub2APIUsageCostBatch preserves an aggregate cost delta when the upstream
// only reports multiple requests together. The cost belongs to the whole ID
// interval and must never be divided into fabricated per-request values.
type Sub2APIUsageCostBatch struct {
	ID           int     `json:"id" gorm:"primaryKey"`
	ChannelID    int     `json:"channel_id" gorm:"uniqueIndex:idx_sub2api_cost_batch,priority:1;index:idx_sub2api_cost_batch_channel_ids,priority:1"`
	Period       string  `json:"period" gorm:"size:16;uniqueIndex:idx_sub2api_cost_batch,priority:2"`
	FirstLogID   int     `json:"first_id" gorm:"uniqueIndex:idx_sub2api_cost_batch,priority:3;index:idx_sub2api_cost_batch_channel_ids,priority:2"`
	LastLogID    int     `json:"last_id" gorm:"uniqueIndex:idx_sub2api_cost_batch,priority:4;index:idx_sub2api_cost_batch_channel_ids,priority:3"`
	Calls        int     `json:"calls"`
	Cost         float64 `json:"cost"`
	SampledAt    int64   `json:"sampled_at"`
	LogIDs       string  `json:"-" gorm:"type:text"`
	ContainsTest bool    `json:"contains_test"`
}

// ReconcileSub2APIUsage advances only to the last row in the exact set that
// matched the upstream counter. A concurrent insert belongs to the next poll.
func ReconcileSub2APIUsage(ctx context.Context, channelID int, sampledAt int64, period string, requests int64, actualCost float64) (bool, error) {
	if DB == nil || LOG_DB == nil {
		return false, errors.New("database is not initialized")
	}
	day, err := time.Parse("2006-01-02", period)
	if err != nil || channelID <= 0 || sampledAt <= 0 || requests < 0 ||
		math.IsNaN(actualCost) || math.IsInf(actualCost, 0) || actualCost < 0 || actualCost >= 1e12 {
		return false, errors.New("invalid Sub2API usage sample")
	}
	var checkpoint Sub2APIUsageCheckpoint
	err = DB.WithContext(ctx).First(&checkpoint, "channel_id = ?", channelID).Error
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		return false, err
	}
	if checkpoint.SampledAt > sampledAt || checkpoint.Period > period {
		return false, nil
	}
	daily := checkpoint.ChannelID == 0 || checkpoint.Period != period
	// A baseline with usage but no matched log may have been sampled before
	// the first local batch committed. Recheck it even if the total is steady.
	provisional := !daily && checkpoint.LastLogID == 0 && checkpoint.Requests > 0
	if !daily && (requests < checkpoint.Requests || (requests == checkpoint.Requests && !provisional) || actualCost < checkpoint.ActualCost) {
		// Do not reset a valid same-day baseline on a stale or partial response.
		return false, nil
	}
	if daily {
		checkpoint = Sub2APIUsageCheckpoint{ChannelID: channelID, Period: period}
	}
	query := LOG_DB.WithContext(ctx).Model(&Log{}).
		Select("id", "channel_id", "type", "other", "created_at").
		Where("channel_id = ? AND type = ? AND id > ?", channelID, LogTypeConsume, checkpoint.LastLogID).
		Where("created_at >= ? AND created_at < ?", day.Unix(), day.AddDate(0, 0, 1).Unix())
	var pending []Log
	if err := query.Order("id asc").Find(&pending).Error; err != nil {
		return false, err
	}
	if daily && (requests == 0 || len(pending) == 0) {
		// A key can already have usage when it is first added. Never consume a
		// local row while establishing a zero baseline, or skip a lone bill
		// that appeared before the first local log.
		if requests == 1 || (requests == 0 && actualCost != 0) || (requests > 0 && actualCost == 0) {
			return false, nil
		}
		checkpoint.Requests, checkpoint.ActualCost, checkpoint.SampledAt = requests, actualCost, sampledAt
		return false, DB.WithContext(ctx).Save(&checkpoint).Error
	}
	if provisional && int64(len(pending)) == requests {
		// Do not charge pre-existing key usage to newer local calls merely
		// because their count happens to match a stale upstream counter.
		for _, log := range pending[:checkpoint.Requests] {
			if log.CreatedAt > checkpoint.SampledAt {
				return false, nil
			}
		}
		checkpoint.Requests, checkpoint.ActualCost = 0, 0
	}
	delta := requests - checkpoint.Requests
	if delta != int64(len(pending)) || delta == 0 {
		// The first poll can also race a delayed bill. Saving a mismatched
		// baseline here would leave every subsequent sample one request off.
		return false, nil
	}

	cost := decimal.NewFromFloat(actualCost).Sub(decimal.NewFromFloat(checkpoint.ActualCost))
	matched := false
	if containsMarginChannelTest(pending) {
		// A test's request count can arrive before its cost too. Advancing
		// early would charge that test to the following user request.
		if !cost.IsPositive() {
			return false, nil
		}
		if delta > 1 {
			if err := saveSub2APIUsageCostBatch(ctx, channelID, period, pending, delta, cost.InexactFloat64(), sampledAt); err != nil {
				return false, err
			}
		}
	} else {
		unknown := make([]Log, 0, len(pending))
		for i := range pending {
			amount, _ := ResolveMarginUpstreamCost(&pending[i], nil)
			if amount == nil {
				unknown = append(unknown, pending[i])
				continue
			}
			cost = cost.Sub(decimal.NewFromFloat(*amount))
		}
		// An unchanged cumulative cost may be lagging the request count.
		// Only a provider's explicit bill can establish a zero-cost call.
		if cost.IsNegative() || (len(unknown) > 0 && !cost.IsPositive()) {
			return false, nil
		}
		switch len(unknown) {
		case 0:
			// All calls already have itemized bills.
		case 1:
			matched, err = setLogUpstreamCost(ctx, &unknown[0], cost.InexactFloat64(), "delta")
			if err != nil {
				return false, err
			}
		default:
			if err := saveSub2APIUsageCostBatch(ctx, channelID, period, unknown, int64(len(unknown)), cost.InexactFloat64(), sampledAt); err != nil {
				return false, err
			}
		}
	}
	checkpoint.Requests, checkpoint.ActualCost = requests, actualCost
	checkpoint.LastLogID, checkpoint.SampledAt = pending[len(pending)-1].Id, sampledAt
	return matched, DB.WithContext(ctx).Save(&checkpoint).Error
}

func containsMarginChannelTest(logs []Log) bool {
	for i := range logs {
		if isMarginChannelTest(&logs[i]) {
			return true
		}
	}
	return false
}

func saveSub2APIUsageCostBatch(ctx context.Context, channelID int, period string, logs []Log, calls int64, cost float64, sampledAt int64) error {
	if channelID <= 0 || period == "" || len(logs) == 0 || calls <= 1 || calls != int64(len(logs)) || math.IsNaN(cost) || math.IsInf(cost, 0) || cost < 0 {
		return errors.New("invalid Sub2API aggregate cost batch")
	}
	firstID := logs[0].Id
	lastID := logs[len(logs)-1].Id
	for i := range logs {
		if logs[i].Id <= 0 || logs[i].ChannelId != channelID || logs[i].Type != LogTypeConsume {
			return errors.New("Sub2API aggregate cost batch contains an invalid log")
		}
	}
	if lastID <= firstID {
		return errors.New("Sub2API aggregate cost batch has an invalid log range")
	}
	logIDs := make([]string, 0, len(logs))
	containsTest := false
	for i := range logs {
		logIDs = append(logIDs, strconv.Itoa(logs[i].Id))
		if isMarginChannelTest(&logs[i]) {
			containsTest = true
		}
	}
	batch := Sub2APIUsageCostBatch{
		ChannelID: channelID, Period: period, FirstLogID: firstID,
		LastLogID: lastID, Calls: int(calls), Cost: cost, SampledAt: sampledAt, LogIDs: strings.Join(logIDs, ","), ContainsTest: containsTest,
	}
	return DB.WithContext(ctx).Clauses(clause.OnConflict{
		Columns:   []clause.Column{{Name: "channel_id"}, {Name: "period"}, {Name: "first_log_id"}, {Name: "last_log_id"}},
		DoUpdates: clause.Assignments(map[string]any{"calls": batch.Calls, "cost": batch.Cost, "sampled_at": sampledAt, "log_ids": batch.LogIDs, "contains_test": batch.ContainsTest}),
	}).Create(&batch).Error
}

// FindSub2APIUsageCostBatchesForLogs returns only batches intersecting the
// supplied consume logs, indexed by each log ID in the batch. A caller should
// display the batch total once and keep individual call costs unknown.
func FindSub2APIUsageCostBatchesForLogs(ctx context.Context, logs []Log) (map[int]Sub2APIUsageCostBatch, error) {
	result := make(map[int]Sub2APIUsageCostBatch)
	if len(logs) == 0 {
		return result, nil
	}
	if DB == nil {
		return nil, errors.New("database is not initialized")
	}
	channelIDs := make(map[int]struct{})
	minID, maxID := 0, 0
	for i := range logs {
		if logs[i].ChannelId <= 0 || logs[i].Id <= 0 {
			continue
		}
		channelIDs[logs[i].ChannelId] = struct{}{}
		if minID == 0 || logs[i].Id < minID {
			minID = logs[i].Id
		}
		if logs[i].Id > maxID {
			maxID = logs[i].Id
		}
	}
	if len(channelIDs) == 0 {
		return result, nil
	}
	ids := make([]int, 0, len(channelIDs))
	for id := range channelIDs {
		ids = append(ids, id)
	}
	var batches []Sub2APIUsageCostBatch
	if err := DB.WithContext(ctx).Where("channel_id IN ? AND first_log_id <= ? AND last_log_id >= ?", ids, maxID, minID).Find(&batches).Error; err != nil {
		return nil, err
	}
	wanted := make(map[int]int, len(logs))
	for i := range logs {
		wanted[logs[i].Id] = logs[i].ChannelId
	}
	for _, batch := range batches {
		if batch.LogIDs == "" {
			// Legacy rows did not record explicit membership.
			for id, channelID := range wanted {
				if channelID == batch.ChannelID && id >= batch.FirstLogID && id <= batch.LastLogID {
					result[id] = batch
				}
			}
			continue
		}
		for _, raw := range strings.Split(batch.LogIDs, ",") {
			id, err := strconv.Atoi(raw)
			if err == nil && wanted[id] == batch.ChannelID {
				result[id] = batch
			}
		}
	}
	return result, nil
}

func setLogUpstreamCost(ctx context.Context, log *Log, cost float64, source string) (bool, error) {
	if log == nil || log.Id <= 0 {
		return false, nil
	}
	values := map[string]any{}
	if log.Other != "" {
		if err := common.UnmarshalJsonStr(log.Other, &values); err != nil {
			return false, err
		}
	}
	if values == nil {
		values = map[string]any{}
	}
	admin, _ := values["admin_info"].(map[string]any)
	if admin == nil {
		admin = map[string]any{}
		values["admin_info"] = admin
	}
	if _, exists := admin["upstream_cost_usd"]; exists {
		return false, nil
	}
	admin["upstream_cost_usd"] = cost
	admin["upstream_cost_source"] = source
	encoded, err := common.Marshal(values)
	if err != nil {
		return false, err
	}
	result := LOG_DB.WithContext(ctx).Model(&Log{}).
		Where("id = ? AND channel_id = ? AND type = ? AND COALESCE(other, '') = ?", log.Id, log.ChannelId, LogTypeConsume, log.Other).
		Update("other", string(encoded))
	if result.Error != nil {
		return false, result.Error
	}
	if result.RowsAffected != 1 {
		return false, errors.New("consume log changed during cost reconciliation")
	}
	return true, nil
}
