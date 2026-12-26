package model

import (
	"context"
	"errors"
	"math"

	"github.com/shopspring/decimal"
	"gorm.io/gorm"
)

// OpenAIUsageCheckpoint stores the monthly cumulative billing value. OpenAI's
// compatibility endpoint has no request IDs, so a delta is attached only when
// exactly one local consume log exists after the previous sample.
type OpenAIUsageCheckpoint struct {
	ChannelID  int     `json:"channel_id" gorm:"primaryKey;autoIncrement:false"`
	Period     string  `json:"period" gorm:"size:16"`
	ActualCost float64 `json:"actual_cost"`
	LastLogID  int     `json:"last_log_id"`
	SampledAt  int64   `json:"sampled_at"`
	Ambiguous  bool    `json:"-"`
}

func ReconcileOpenAIUsage(ctx context.Context, channelID int, sampledAt int64, period string, actualCost float64) (bool, error) {
	if DB == nil || LOG_DB == nil {
		return false, errors.New("database is not initialized")
	}
	if channelID <= 0 || sampledAt <= 0 || period == "" || math.IsNaN(actualCost) || math.IsInf(actualCost, 0) || actualCost < 0 || actualCost >= 1e12 {
		return false, errors.New("invalid OpenAI usage sample")
	}
	var checkpoint OpenAIUsageCheckpoint
	err := DB.WithContext(ctx).First(&checkpoint, "channel_id = ?", channelID).Error
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		return false, err
	}
	if checkpoint.SampledAt > sampledAt || checkpoint.Period > period {
		return false, nil
	}
	logs := LOG_DB.WithContext(ctx).Model(&Log{}).Where("channel_id = ? AND type = ?", channelID, LogTypeConsume)
	if checkpoint.ChannelID == 0 || checkpoint.Period != period {
		var lastLogID int
		if err := logs.Select("COALESCE(MAX(id), 0)").Scan(&lastLogID).Error; err != nil {
			return false, err
		}
		checkpoint = OpenAIUsageCheckpoint{ChannelID: channelID, Period: period, ActualCost: actualCost, LastLogID: lastLogID, SampledAt: sampledAt}
		return false, DB.WithContext(ctx).Save(&checkpoint).Error
	}
	if actualCost < checkpoint.ActualCost || (actualCost == checkpoint.ActualCost && !checkpoint.Ambiguous) {
		// In particular, an unchanged total must not consume A's log. If A's
		// bill arrives after B, both calls must remain unattributed.
		return false, nil
	}
	var pending []Log
	if err := logs.Select("id", "channel_id", "type", "other", "created_at").
		Where("id > ?", checkpoint.LastLogID).Order("id desc").Limit(2).Find(&pending).Error; err != nil {
		return false, err
	}
	matched := false
	if checkpoint.Ambiguous {
		// Wait for a quiet, unchanged sample after an overlapping interval.
		// There is no upstream request count to prove what its delta covered.
		if len(pending) == 0 && actualCost == checkpoint.ActualCost {
			if sampledAt-checkpoint.SampledAt < 5 {
				return false, nil
			}
			checkpoint.Ambiguous = false
		}
	} else if len(pending) > 1 || (len(pending) == 1 && pending[0].CreatedAt < checkpoint.SampledAt) {
		// A late commit can predate the previous bill. Its cost may already
		// be in that total, so never attach the following delta to it.
		checkpoint.Ambiguous = true
	} else if len(pending) == 1 && !isMarginChannelTest(&pending[0]) {
		if bill, _ := ResolveMarginUpstreamCost(&pending[0], nil); bill == nil {
			delta := decimal.NewFromFloat(actualCost).Sub(decimal.NewFromFloat(checkpoint.ActualCost))
			matched, err = setLogUpstreamCost(ctx, &pending[0], delta.InexactFloat64(), "delta")
			if err != nil {
				return false, err
			}
		}
	}
	if len(pending) > 0 {
		checkpoint.LastLogID = pending[0].Id
	}
	checkpoint.ActualCost, checkpoint.SampledAt = actualCost, sampledAt
	return matched, DB.WithContext(ctx).Save(&checkpoint).Error
}
