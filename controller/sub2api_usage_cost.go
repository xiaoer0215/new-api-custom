package controller

import (
	"context"
	"errors"
	"fmt"
	"math"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"gorm.io/gorm/clause"
)

// readSub2APIActualUsage reads the current API key's daily request count and
// actual charged cost. Sub2API exposes aggregate totals, so model code maps a
// sample to one log only when counts match, or preserves a multi-log delta as
// one batch without inventing per-request costs.
func readSub2APIActualUsage(get balanceGET, now time.Time) (int64, float64, string, error) {
	body, err := get("/v1/sub2api/usage?timezone=UTC", true)
	if err != nil {
		return 0, 0, "", err
	}
	var response struct {
		Today *struct {
			Requests   *int64   `json:"requests"`
			ActualCost *float64 `json:"actual_cost"`
		} `json:"today"`
		Partial []string `json:"partial"`
	}
	if err := common.Unmarshal(body, &response); err != nil {
		return 0, 0, "", err
	}
	for _, block := range response.Partial {
		if block == "today" {
			return 0, 0, "", errors.New("Sub2API daily usage is incomplete")
		}
	}
	if response.Today == nil || response.Today.Requests == nil || response.Today.ActualCost == nil {
		return 0, 0, "", errors.New("Sub2API daily usage is missing requests or actual_cost")
	}
	if *response.Today.Requests < 0 || math.IsNaN(*response.Today.ActualCost) || math.IsInf(*response.Today.ActualCost, 0) || *response.Today.ActualCost < 0 || *response.Today.ActualCost >= 1e12 {
		return 0, 0, "", errors.New("Sub2API daily usage contains invalid values")
	}
	period := now.UTC().Format("2006-01-02")
	return *response.Today.Requests, *response.Today.ActualCost, period, nil
}

func sampleSub2APIActualUsage(ctx context.Context, channel *model.Channel, now time.Time) (bool, error) {
	if channel == nil || channel.MonitorBalanceProtocol() != "sub2api" {
		return false, nil
	}
	return sampleSub2APIUsage(ctx, channel, now)
}

func sampleSub2APIUsage(ctx context.Context, channel *model.Channel, now time.Time) (bool, error) {
	if channel == nil {
		return false, nil
	}
	get, err := newBalanceProbe(ctx, channel, channel.GetSetting())
	if err != nil {
		return false, errors.New("Sub2API usage query unavailable")
	}
	requests, actualCost, period, err := readSub2APIActualUsage(get, now)
	if err != nil {
		return false, err
	}
	return reconcileSub2APIUsageSample(ctx, channel, now, period, requests, actualCost)
}

func reconcileSub2APIUsageSample(ctx context.Context, channel *model.Channel, now time.Time, period string, requests int64, actualCost float64) (bool, error) {
	groupKey, channelIDs, err := sub2APIUsageGroup(ctx, channel)
	if err != nil {
		return false, err
	}
	sampledAt := now
	age := time.Since(now)
	if age >= 0 && age < 30*time.Second {
		sampledAt = time.Now()
		period = sampledAt.UTC().Format("2006-01-02")
	}
	if groupKey == "" {
		return model.ReconcileSub2APIUsage(ctx, channel.Id, sampledAt.Unix(), period, requests, actualCost)
	}
	return model.ReconcileSub2APIUsageGroup(ctx, channel.Id, channelIDs, groupKey, sampledAt.Unix(), period, requests, actualCost)
}

func sub2APIUsageGroup(ctx context.Context, channel *model.Channel) (string, []int, error) {
	if channel == nil {
		return "", nil, nil
	}
	groupKey := model.Sub2APIUsageGroupKey(channel)
	if groupKey == "" || model.DB == nil {
		return "", []int{channel.Id}, nil
	}
	var channels []model.Channel
	if err := model.DB.WithContext(ctx).
		Where(clause.Eq{Column: clause.Column{Name: "key"}, Value: channel.Key}).
		Find(&channels).Error; err != nil {
		return "", nil, err
	}
	channelIDs := make([]int, 0, 2)
	for i := range channels {
		if !channels[i].ChannelInfo.IsMultiKey && model.Sub2APIUsageGroupKey(&channels[i]) == groupKey {
			channelIDs = append(channelIDs, channels[i].Id)
		}
	}
	if len(channelIDs) < 2 {
		return "", []int{channel.Id}, nil
	}
	return groupKey, channelIDs, nil
}

func sampleSub2APIActualUsageForChannels(ctx context.Context, now time.Time) error {
	var channels []model.Channel
	if err := model.DB.WithContext(ctx).Where("status = ?", common.ChannelStatusEnabled).Find(&channels).Error; err != nil {
		return err
	}
	seenGroups := make(map[string]struct{})
	for i := range channels {
		if channels[i].MonitorBalanceProtocol() != "sub2api" {
			continue
		}
		groupKey := model.Sub2APIUsageGroupKey(&channels[i])
		if groupKey != "" && channels[i].ChannelInfo.IsMultiKey {
			groupKey = ""
		}
		groupID := groupKey
		if groupID == "" {
			groupID = fmt.Sprintf("channel:%d", channels[i].Id)
		}
		if _, seen := seenGroups[groupID]; seen {
			continue
		}
		seenGroups[groupID] = struct{}{}
		matched, err := sampleChannelUpstreamCostLocked(ctx, &channels[i], now, false)
		if err != nil {
			common.SysError(common.LogText("Sub2API actual-cost sample failed for channel %d: %v", channels[i].Id, err))
			continue
		}
		if matched {
			common.SysLog(fmt.Sprintf("matched Sub2API actual cost to a consume log for channel %d", channels[i].Id))
		}
	}
	return nil
}

// Recheck channels with unaccounted calls, plus overlapping monthly billing
// windows waiting for a quiet sample. Transfer one ID per active channel.
func sampleActiveUpstreamUsageForChannels(ctx context.Context, now time.Time) error {
	if model.DB == nil || model.LOG_DB == nil {
		return errors.New("database is not initialized")
	}
	var recentLogs []struct {
		ChannelID int
		LastID    int
	}
	if err := model.LOG_DB.WithContext(ctx).Model(&model.Log{}).
		Select("channel_id, MAX(id) AS last_id").
		Where("type = ? AND channel_id > 0 AND created_at >= ?", model.LogTypeConsume, now.Add(-2*time.Minute).Unix()).
		Group("channel_id").
		Find(&recentLogs).Error; err != nil {
		return err
	}
	if len(recentLogs) == 0 {
		return nil
	}
	latestLogID := make(map[int]int, len(recentLogs))
	channelIDs := make([]int, 0, len(recentLogs))
	for _, entry := range recentLogs {
		latestLogID[entry.ChannelID] = entry.LastID
		channelIDs = append(channelIDs, entry.ChannelID)
	}

	var checkpoints []model.Sub2APIUsageCheckpoint
	if err := model.DB.WithContext(ctx).Where("channel_id IN ?", channelIDs).Find(&checkpoints).Error; err != nil {
		return err
	}
	checkpointByChannel := make(map[int]model.Sub2APIUsageCheckpoint, len(checkpoints))
	for _, checkpoint := range checkpoints {
		checkpointByChannel[checkpoint.ChannelID] = checkpoint
	}
	var monthly []model.OpenAIUsageCheckpoint
	if err := model.DB.WithContext(ctx).Where("channel_id IN ?", channelIDs).Find(&monthly).Error; err != nil {
		return err
	}
	retryMonthly := make(map[int]bool, len(monthly))
	for _, checkpoint := range monthly {
		retryMonthly[checkpoint.ChannelID] = checkpoint.Ambiguous || latestLogID[checkpoint.ChannelID] > checkpoint.LastLogID
	}

	var channels []model.Channel
	if err := model.DB.WithContext(ctx).Where("id IN ? AND status = ?", channelIDs, common.ChannelStatusEnabled).Find(&channels).Error; err != nil {
		return err
	}
	for i := range channels {
		channel := &channels[i]
		checkpoint, hasCheckpoint := checkpointByChannel[channel.Id]
		isSub2APIChannel := channel.MonitorBalanceProtocol() == "sub2api"
		if hasCheckpoint && latestLogID[channel.Id] <= checkpoint.LastLogID {
			continue
		}
		useMonthly := !isSub2APIChannel && !hasCheckpoint
		// No checkpoint can also mean the first poll failed. Retry while the
		// log is recent, but stop once a monthly checkpoint covers the call.
		if retry, exists := retryMonthly[channel.Id]; useMonthly && exists && !retry {
			continue
		}
		matched, err := sampleChannelUpstreamCostLocked(ctx, channel, now, useMonthly)
		if err != nil {
			common.SysError(common.LogText("active upstream cost sample failed for channel %d: %v", channel.Id, err))
			continue
		}
		if matched {
			common.SysLog(common.LogText("matched an active cost delta to a consume log for channel %d", channel.Id))
		}
	}
	return nil
}
