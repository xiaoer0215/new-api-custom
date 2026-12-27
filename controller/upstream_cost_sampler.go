package controller

import (
	"context"
	"errors"
	"strconv"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
)

const upstreamCostSampleQueueSize = 256

var upstreamCostSampler struct {
	once    sync.Once
	queue   chan int
	queued  sync.Map
	channel sync.Map
}

func enqueueUpstreamCostSample(log *model.Log) {
	if log == nil || log.ChannelId <= 0 {
		return
	}
	if amount, _ := model.ResolveMarginUpstreamCost(log, nil); amount != nil {
		return
	}
	if _, loaded := upstreamCostSampler.queued.LoadOrStore(log.ChannelId, struct{}{}); loaded {
		return
	}
	select {
	case upstreamCostSampler.queue <- log.ChannelId:
	default:
		upstreamCostSampler.queued.Delete(log.ChannelId)
		common.SysError(common.LogText("upstream cost sample queue is full; channel %d will be retried by scheduled sampling", log.ChannelId))
	}
}

func startUpstreamCostSampler() {
	upstreamCostSampler.once.Do(func() {
		upstreamCostSampler.queue = make(chan int, upstreamCostSampleQueueSize)
		model.SetConsumeLogCreatedHook(enqueueUpstreamCostSample)
		for worker := 0; worker < 4; worker++ {
			go func() {
				for channelID := range upstreamCostSampler.queue {
					// Keep at most one follow-up queued while this poll is in flight.
					upstreamCostSampler.queued.Delete(channelID)
					ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
					matched, err := sampleChannelUpstreamCost(ctx, channelID, time.Now())
					cancel()
					if err != nil {
						common.SysError(common.LogText("immediate upstream cost sample failed for channel %d: %v", channelID, err))
						continue
					}
					if matched {
						common.SysLog(common.LogText("matched an upstream cost sample to a consume log for channel %d", channelID))
					}
				}
			}()
		}
	})
}

func sampleChannelUpstreamCost(ctx context.Context, channelID int, now time.Time) (bool, error) {
	if model.DB == nil {
		return false, errors.New("database is not initialized")
	}
	var channel model.Channel
	if err := model.DB.WithContext(ctx).Where("id = ? AND status = ?", channelID, common.ChannelStatusEnabled).First(&channel).Error; err != nil {
		return false, err
	}
	return sampleChannelUpstreamCostLocked(ctx, &channel, now, true)
}

func sampleChannelUpstreamCostLocked(ctx context.Context, channel *model.Channel, now time.Time, allowOpenAIFallback bool) (bool, error) {
	if channel == nil || channel.Status != common.ChannelStatusEnabled || channel.ChannelInfo.IsMultiKey ||
		channel.IsMonitorManuallyBlocked() || channel.GetPriority() < 0 {
		return false, nil
	}
	lockKey := "channel:" + strconv.Itoa(channel.Id)
	if groupKey := model.Sub2APIUsageGroupKey(channel); groupKey != "" {
		lockKey = "sub2api-group:" + groupKey
	}
	mutexValue, _ := upstreamCostSampler.channel.LoadOrStore(lockKey, &sync.Mutex{})
	mutex := mutexValue.(*sync.Mutex)
	mutex.Lock()
	defer mutex.Unlock()
	if err := ctx.Err(); err != nil {
		return false, err
	}
	if channel.MonitorBalanceProtocol() == "sub2api" {
		return sampleSub2APIActualUsage(ctx, channel, now)
	}
	if !shouldSampleOpenAIUsage(channel) {
		return false, nil
	}
	if allowOpenAIFallback {
		return sampleOpenAIUsage(ctx, channel, now)
	}
	return sampleSub2APIUsage(ctx, channel, now)
}
