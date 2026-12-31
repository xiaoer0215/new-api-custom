package model

import (
	"context"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"
)

// Read the existing price probe cache without reusing a previous credential's
// observation or evaluating a price policy for the selected historical call.
func CostMarginRate(ch *Channel, now int64) DispatchPriceReading {
	dispatchPrices.RLock()
	s, ok := dispatchPrices.byChannel[ch.Id]
	dispatchPrices.RUnlock()
	if !ok || s.Source == "" || s.Source != DispatchPriceSource(ch) {
		return DispatchPriceReading{ChannelID: ch.Id, Status: "unknown"}
	}
	return s.reading(ch.Id, operation_setting.DispatchLimit{}, false, now)
}

// Keep request evidence separate from accounting. A refund or a failed
// attempt must not silently change the amount of the selected consume log.
type CostMarginEvent struct {
	ID        int      `json:"id"`
	At        int64    `json:"at"`
	ChannelID int      `json:"channel_id"`
	Kind      string   `json:"kind"`
	Refund    *float64 `json:"refund,omitempty"`
	Cost      *float64 `json:"cost,omitempty"`
}

type marginRequestKey struct {
	userID int
	id     string
}

type marginResponse struct {
	EmptyFailure bool `json:"empty_failure"`
	Stream       struct {
		End string `json:"end_reason"`
	} `json:"stream_status"`
	Admin struct {
		SampledAt int64    `json:"upstream_cost_sampled_at"`
		Channels  []string `json:"use_channel"`
	} `json:"admin_info"`
	ToolSurcharges []struct{} `json:"tool_surcharges"`
}

func marginResponseInfo(other string) marginResponse {
	var info marginResponse
	if other != "" {
		if err := common.UnmarshalJsonStr(other, &info); err != nil {
			return marginResponse{}
		}
	}
	return info
}

func (info marginResponse) status() string {
	switch {
	case info.Stream.End == "client_gone":
		return "client_gone"
	case info.EmptyFailure:
		return "empty_response"
	case len(info.ToolSurcharges) > 0:
		return "tool_charge"
	default:
		// Zero completion tokens alone say nothing about tool calls or output.
		return ""
	}
}

func marginRequestEvents(ctx context.Context, logs []Log) (map[marginRequestKey][]CostMarginEvent, error) {
	requests := make([]string, 0, len(logs))
	result := make(map[marginRequestKey][]CostMarginEvent)
	for _, row := range logs {
		if row.RequestId != "" {
			requests = append(requests, row.RequestId)
			result[marginRequestKey{row.UserId, row.RequestId}] = nil
		}
	}
	if len(requests) == 0 {
		return result, nil
	}
	var related []Log
	if err := LOG_DB.WithContext(ctx).
		Select("id", "user_id", "request_id", "channel_id", "created_at", "type", "quota", "other").
		Where("request_id IN ? AND type IN ?", requests, []int{LogTypeError, LogTypeRefund}).
		Order("id asc").Find(&related).Error; err != nil {
		return nil, err
	}
	for _, row := range related {
		key := marginRequestKey{row.UserId, row.RequestId}
		if _, ok := result[key]; !ok || isMarginChannelTest(&row) {
			continue
		}
		event := CostMarginEvent{ID: row.Id, At: row.CreatedAt, ChannelID: row.ChannelId, Kind: "error"}
		if row.Type == LogTypeRefund {
			event.Kind = "refund"
			if row.Quota > 0 && common.QuotaPerUnit > 0 {
				amount := float64(row.Quota) / common.QuotaPerUnit
				event.Refund = &amount
			}
		} else {
			if status := marginResponseInfo(row.Other).status(); status == "empty_response" || status == "client_gone" {
				event.Kind = status
			}
			event.Cost, _ = ResolveMarginUpstreamCost(&row, nil)
		}
		result[key] = append(result[key], event)
	}
	return result, nil
}

// Intersect the log IDs on this page with recorded billing windows.
// A sample can arrive after the end of the selected range or cover calls
// on older pages where the interval summary isn't present.
func attachMarginIntervalReasons(ctx context.Context, items []CostMarginItem) error {
	pending := make(map[int]*CostMarginItem)
	channels := make([]int, 0, len(items))
	months := make([]string, 0, len(items))
	var firstID, lastID int
	for i := range items {
		row := &items[i]
		if row.Cost != nil || row.CostBatch != nil || row.CostReason != "" || row.ChannelID <= 0 {
			continue
		}
		pending[row.ID] = row
		channels = append(channels, row.ChannelID)
		months = append(months, time.Unix(row.CreatedAt, 0).UTC().Format("2006-01"))
		if firstID == 0 || firstID > row.ID {
			firstID = row.ID
		}
		lastID = max(lastID, row.ID)
	}
	if len(pending) == 0 {
		return nil
	}
	var daily []Sub2APIUsageUnallocatedInterval
	if err := DB.WithContext(ctx).
		Where("first_log_id <= ? AND last_log_id >= ?", lastID, firstID).
		Order("sampled_at asc").Find(&daily).Error; err != nil {
		return err
	}
	for _, interval := range daily {
		var ids []int
		if interval.ChannelIDs != "" {
			if err := common.UnmarshalJsonStr(interval.ChannelIDs, &ids); err != nil {
				return err
			}
		}
		if len(ids) == 0 {
			ids = []int{interval.ChannelID}
		}
		for id, row := range pending {
			if id >= interval.FirstLogID && id <= interval.LastLogID && slices.Contains(ids, row.ChannelID) &&
				time.Unix(row.CreatedAt, 0).UTC().Format("2006-01-02") == interval.Period {
				row.CostReason, row.SampledAt = interval.Reason, interval.SampledAt
			}
		}
	}
	var monthly []OpenAIUsageUnallocatedInterval
	if err := DB.WithContext(ctx).
		Where("channel_id IN ? AND period IN ? AND log_ids <> ''", slices.Compact(channels), slices.Compact(months)).
		Find(&monthly).Error; err != nil {
		return err
	}
	for _, interval := range monthly {
		for _, raw := range strings.Split(interval.LogIDs, ",") {
			id, err := strconv.Atoi(raw)
			if row := pending[id]; err == nil && row != nil && row.ChannelID == interval.ChannelID && row.SampledAt < interval.ToSampledAt {
				row.CostReason, row.SampledAt = interval.Reason, interval.ToSampledAt
			}
		}
	}
	return nil
}
