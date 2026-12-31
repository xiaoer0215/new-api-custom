package model

import (
	"context"
	"errors"
	"math"
	"strconv"
	"strings"

	"github.com/shopspring/decimal"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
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
		var interval *OpenAIUsageUnallocatedInterval
		if lastLogID > 0 {
			var calls int64
			if err := logs.Count(&calls).Error; err != nil {
				return false, err
			}
			interval = &OpenAIUsageUnallocatedInterval{
				ChannelID: channelID, Period: period, ToSampledAt: sampledAt,
				Reason: "baseline_unattributed_history", Calls: int(calls),
			}
		}
		return false, saveOpenAICheckpoint(ctx, &checkpoint, interval)
	}
	if actualCost < checkpoint.ActualCost || (actualCost == checkpoint.ActualCost && !checkpoint.Ambiguous) {
		// In particular, an unchanged total must not consume A's log. If A's
		// bill arrives after B, both calls must remain unattributed.
		return false, nil
	}
	var pending []Log
	if err := logs.Select("id", "channel_id", "type", "other", "created_at").
		Where("id > ?", checkpoint.LastLogID).Order("id desc").Find(&pending).Error; err != nil {
		return false, err
	}
	matched := false
	var interval *OpenAIUsageUnallocatedInterval
	if checkpoint.Ambiguous {
		if actualCost > checkpoint.ActualCost {
			interval = newOpenAIUnallocatedInterval(channelID, period, checkpoint.SampledAt, sampledAt, actualCost, checkpoint.ActualCost, pending,
				"ambiguous_billing_window")
		}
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
		// be in that total, so never attach the following delta to it. Preserve
		// the cumulative delta as an explicit unallocated interval instead.
		checkpoint.Ambiguous = true
		reason := "multiple_pending_calls"
		if len(pending) == 1 {
			reason = "late_local_log"
		}
		interval = newOpenAIUnallocatedInterval(channelID, period, checkpoint.SampledAt, sampledAt, actualCost, checkpoint.ActualCost, pending, reason)
	} else if len(pending) == 1 && !isMarginChannelTest(&pending[0]) {
		if bill, _ := ResolveMarginUpstreamCost(&pending[0], nil); bill == nil {
			delta := decimal.NewFromFloat(actualCost).Sub(decimal.NewFromFloat(checkpoint.ActualCost))
			matched, err = setLogUpstreamCost(ctx, &pending[0], delta.InexactFloat64(), sampledAt)
			if err != nil {
				return false, err
			}
		}
	} else if actualCost > checkpoint.ActualCost {
		reason := "unmatched_upstream_delta"
		if len(pending) == 1 {
			reason = "channel_test"
		}
		interval = newOpenAIUnallocatedInterval(channelID, period, checkpoint.SampledAt, sampledAt, actualCost, checkpoint.ActualCost, pending, reason)
	}
	if len(pending) > 0 {
		checkpoint.LastLogID = pending[0].Id
	}
	checkpoint.ActualCost, checkpoint.SampledAt = actualCost, sampledAt
	return matched, saveOpenAICheckpoint(ctx, &checkpoint, interval)
}

func newOpenAIUnallocatedInterval(channelID int, period string, fromAt, toAt int64, actualCost, previousCost float64, pending []Log, reason string) *OpenAIUsageUnallocatedInterval {
	interval := &OpenAIUsageUnallocatedInterval{
		ChannelID: channelID, Period: period, FromSampledAt: fromAt, ToSampledAt: toAt,
		Reason: reason, Calls: len(pending),
	}
	if fromAt > 0 {
		delta := decimal.NewFromFloat(actualCost).Sub(decimal.NewFromFloat(previousCost))
		if !delta.IsNegative() && !delta.IsZero() {
			amount := delta.InexactFloat64()
			interval.Amount = &amount
		}
	}
	ids := make([]string, 0, len(pending))
	for _, log := range pending {
		if log.Id > 0 {
			ids = append(ids, strconv.Itoa(log.Id))
		}
	}
	interval.LogIDs = strings.Join(ids, ",")
	return interval
}

func saveOpenAICheckpoint(ctx context.Context, checkpoint *OpenAIUsageCheckpoint, interval *OpenAIUsageUnallocatedInterval) error {
	if checkpoint == nil {
		return errors.New("OpenAI usage checkpoint is nil")
	}
	return DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if interval != nil {
			if err := tx.Clauses(clause.OnConflict{
				Columns:   []clause.Column{{Name: "channel_id"}, {Name: "period"}, {Name: "from_sampled_at"}, {Name: "to_sampled_at"}},
				DoNothing: true,
			}).Create(interval).Error; err != nil {
				return err
			}
		}
		return tx.Save(checkpoint).Error
	})
}
