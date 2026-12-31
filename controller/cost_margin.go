package controller

import (
	"context"
	"strconv"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
)

// GetCostMargin returns the admin-only cost and margin ledger.
func GetCostMargin(c *gin.Context) {
	start, err := strconv.ParseInt(c.Query("start"), 10, 64)
	if err != nil || start < 0 {
		common.ApiErrorMsg(c, "invalid start timestamp")
		return
	}
	end, err := strconv.ParseInt(c.Query("end"), 10, 64)
	if err != nil || end <= start {
		common.ApiErrorMsg(c, "invalid end timestamp")
		return
	}
	before := 0
	if raw := c.Query("before_id"); raw != "" {
		before, err = strconv.Atoi(raw)
		if err != nil || before <= 0 {
			common.ApiErrorMsg(c, "invalid cursor")
			return
		}
	}
	page, err := model.GetCostMargin(c.Request.Context(), start, end, before)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	var diagnostics []marginChannelDiagnostic
	if before == 0 {
		diagnostics, err = marginChannelDiagnostics(c.Request.Context(), time.Now())
		if err != nil {
			// A diagnostic read must not stop administrators accessing the ledger.
			common.SysError(common.LogText("unable to read cost sample status: %v", err))
		}
	}
	common.ApiSuccess(c, struct {
		*model.CostMarginPage
		ChannelSamples []marginChannelDiagnostic `json:"channel_samples,omitempty"`
	}{page, diagnostics})
}

type marginChannelDiagnostic struct {
	upstreamCostSample
	ID            int      `json:"channel_id"`
	Name          string   `json:"channel_name"`
	Protocol      string   `json:"protocol,omitempty"`
	Status        string   `json:"status"`
	Stale         bool     `json:"stale,omitempty"`
	Rate          *float64 `json:"rate,omitempty"`
	RateSampledAt int64    `json:"rate_sampled_at,omitempty"`
	RateStatus    string   `json:"rate_status,omitempty"`
}

// Current channel state is sent once, separately from historical call
// evidence. Reading a report must never trigger another upstream query.
func marginChannelDiagnostics(ctx context.Context, now time.Time) ([]marginChannelDiagnostic, error) {
	var channels []model.Channel
	if err := model.DB.WithContext(ctx).
		Select("id", "name", "type", "key", "base_url", "status", "channel_info", "priority", "setting", "other_info").
		Order("id asc").Find(&channels).Error; err != nil {
		return nil, err
	}
	var mismatches []model.Sub2APIUsageCheckpoint
	var groups []model.Sub2APIUsageGroupCheckpoint
	period := now.UTC().Format("2006-01-02")
	if err := model.DB.WithContext(ctx).Select("channel_id", "mismatch_since").
		Where("period = ? AND mismatch_count > 0", period).Find(&mismatches).Error; err != nil {
		return nil, err
	}
	if err := model.DB.WithContext(ctx).Select("group_key", "mismatch_since").
		Where("period = ? AND mismatch_count > 0", period).Find(&groups).Error; err != nil {
		return nil, err
	}
	mismatch := make(map[int]int64)
	groupMismatch := make(map[string]int64)
	for _, row := range mismatches {
		mismatch[row.ChannelID] = row.MismatchSince
	}
	for _, row := range groups {
		groupMismatch[row.GroupKey] = row.MismatchSince
	}
	result := make([]marginChannelDiagnostic, 0, len(channels))
	for i := range channels {
		ch := &channels[i]
		s := marginChannelDiagnostic{ID: ch.Id, Name: ch.Name, Protocol: ch.MonitorBalanceProtocol()}
		rate := model.CostMarginRate(ch, now.Unix())
		s.RateStatus, s.RateSampledAt = rate.Status, rate.At
		if rate.Status == "current" {
			s.Rate = rate.Rate
		}
		if !canSampleChannelUpstreamCost(ch) {
			s.Status = "disabled"
		} else if s.Protocol != "sub2api" && !shouldSampleOpenAIUsage(ch) {
			s.Status = "unsupported"
		} else {
			if s.Protocol == "" {
				s.Protocol = "openai"
			}
			if raw, ok := upstreamCostSampler.gates.Load(upstreamCostGateKey(ch)); ok {
				if latest := raw.(*upstreamCostSampleGate).latest.Load(); latest != nil {
					s.upstreamCostSample = *latest
				}
			}
			since := max(mismatch[ch.Id], groupMismatch[model.Sub2APIUsageGroupKey(ch)])
			switch {
			case s.Failed:
				s.Status = "failed"
			case since > 0:
				s.Status = "mismatch"
				s.CheckedAt = max(since, s.CheckedAt)
			case s.CheckedAt > 0:
				s.Status = "sampled"
			default:
				s.Status = "unknown"
			}
			s.Stale = s.CheckedAt > 0 && now.Unix()-s.CheckedAt > 600 && now.Unix() >= s.RetryAt
			if s.RetryAt <= now.Unix() {
				s.RetryAt = 0
			}
		}
		result = append(result, s)
	}
	return result, nil
}
