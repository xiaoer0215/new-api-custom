package controller

import (
	"context"
	"errors"
	"fmt"
	"math"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
)

// readOpenAIActualUsage reads OpenAI's cumulative usage amount. The endpoint
// reports cents, and does not expose request IDs or per-request costs.
func readOpenAIActualUsage(get balanceGET, now time.Time) (float64, string, error) {
	now = now.UTC()
	period := now.Format("2006-01")
	startDate := period + "-01"
	endDate := now.Format("2006-01-02")
	body, err := get(fmt.Sprintf("/v1/dashboard/billing/usage?start_date=%s&end_date=%s", startDate, endDate), true)
	if err != nil {
		return 0, "", err
	}
	var response struct {
		TotalUsage *float64 `json:"total_usage"`
	}
	if err := common.Unmarshal(body, &response); err != nil {
		return 0, "", err
	}
	if response.TotalUsage == nil {
		return 0, "", errors.New("OpenAI usage response is missing total_usage")
	}
	if math.IsNaN(*response.TotalUsage) || math.IsInf(*response.TotalUsage, 0) || *response.TotalUsage < 0 || *response.TotalUsage >= 1e14 {
		return 0, "", errors.New("OpenAI usage response contains an invalid total_usage")
	}
	return *response.TotalUsage / 100, period, nil
}

func shouldSampleOpenAIUsage(channel *model.Channel) bool {
	if channel == nil || channel.Status != common.ChannelStatusEnabled || channel.ChannelInfo.IsMultiKey ||
		channel.IsMonitorManuallyBlocked() || channel.GetPriority() < 0 ||
		strings.TrimSpace(channel.Key) == "" || channel.BaseURL == nil || strings.TrimSpace(*channel.BaseURL) == "" {
		return false
	}
	if channel.Type != constant.ChannelTypeOpenAI && channel.Type != constant.ChannelTypeCustom {
		return false
	}
	settings := channel.GetSetting()
	switch settings.BalanceQueryMethod {
	case "openai":
		return true
	case "":
		return channel.Type == constant.ChannelTypeOpenAI
	default:
		return false
	}
}

func sampleOpenAIUsage(ctx context.Context, channel *model.Channel, now time.Time) (bool, error) {
	if channel == nil || !shouldSampleOpenAIUsage(channel) {
		return false, nil
	}
	get, err := newBalanceProbe(ctx, channel, channel.GetSetting())
	if err != nil {
		return false, errors.New("OpenAI usage query unavailable")
	}
	// Some OpenAI-compatible channels expose the richer Sub2API aggregate
	// endpoint even though their channel type is OpenAI. Prefer it because it
	// includes a request counter, which makes a single-call delta attributable.
	if requests, actualCost, period, sub2Err := readSub2APIActualUsage(get, now); sub2Err == nil {
		return reconcileSub2APIUsageSample(ctx, channel, now, period, requests, actualCost)
	} else {
		var rateLimitErr *balanceHTTPError
		if errors.As(sub2Err, &rateLimitErr) && rateLimitErr.statusCode == http.StatusTooManyRequests {
			return false, sub2Err
		}
		// Once this key has a counted daily ledger, a temporary failure must
		// not start a second, monthly ledger over the same calls.
		groupKey, _, err := sub2APIUsageGroup(ctx, channel)
		if err != nil {
			return false, err
		}
		var existing int64
		if groupKey != "" {
			err = model.DB.WithContext(ctx).Model(&model.Sub2APIUsageGroupCheckpoint{}).
				Where("group_key = ?", groupKey).Count(&existing).Error
		} else {
			err = model.DB.WithContext(ctx).Model(&model.Sub2APIUsageCheckpoint{}).
				Where("channel_id = ?", channel.Id).Count(&existing).Error
		}
		if err != nil {
			return false, err
		}
		if existing != 0 {
			return false, sub2Err
		}
	}
	actualCost, period, err := readOpenAIActualUsage(get, now)
	if err != nil {
		return false, err
	}
	return model.ReconcileOpenAIUsage(ctx, channel.Id, now.Unix(), period, actualCost)
}

func sampleOpenAIUsageForChannels(ctx context.Context, now time.Time) error {
	var checkpoints []model.OpenAIUsageCheckpoint
	if err := model.DB.WithContext(ctx).Find(&checkpoints).Error; err != nil {
		return err
	}
	ids := make(map[int]struct{}, len(checkpoints))
	for _, checkpoint := range checkpoints {
		ids[checkpoint.ChannelID] = struct{}{}
	}
	// A new OpenAI-compatible channel has no checkpoint yet. Include channels
	// that produced a consume log recently so its first sample establishes a
	// baseline immediately, without probing every configured provider.
	if model.LOG_DB != nil {
		var recent []int
		if err := model.LOG_DB.WithContext(ctx).Model(&model.Log{}).
			Where("type = ? AND created_at >= ?", model.LogTypeConsume, now.Add(-time.Hour).Unix()).
			Distinct("channel_id").Pluck("channel_id", &recent).Error; err != nil {
			return err
		}
		for _, id := range recent {
			if id > 0 {
				ids[id] = struct{}{}
			}
		}
	}
	if len(ids) == 0 {
		return nil
	}
	channelIDs := make([]int, 0, len(ids))
	for id := range ids {
		channelIDs = append(channelIDs, id)
	}
	var channels []model.Channel
	if err := model.DB.WithContext(ctx).Where("id IN ? AND status = ?", channelIDs, common.ChannelStatusEnabled).Find(&channels).Error; err != nil {
		return err
	}
	jobs := make(chan *model.Channel)
	var wg sync.WaitGroup
	for worker := 0; worker < 4; worker++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for channel := range jobs {
				matched, err := sampleChannelUpstreamCostLocked(ctx, channel, now, true)
				if err != nil {
					common.SysError(common.LogText("OpenAI cumulative-cost sample failed for channel %d: %v", channel.Id, err))
					continue
				}
				if matched {
					common.SysLog(common.LogText("matched an OpenAI cumulative-cost delta to a consume log for channel %d", channel.Id))
				}
			}
		}()
	}
	for i := range channels {
		if shouldSampleOpenAIUsage(&channels[i]) {
			jobs <- &channels[i]
		}
	}
	close(jobs)
	wg.Wait()
	return nil
}
