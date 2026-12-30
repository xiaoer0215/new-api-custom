package controller

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
)

const upstreamCostSampleQueueSize = 256
const upstreamCostSampleMinInterval = 30 * time.Second
const upstreamCostSampleTransientRetry = upstreamCostSampleMinInterval
const upstreamCostSamplePermanentFailureRetry = 5 * time.Minute
const upstreamCost429InitialBackoff = 2 * time.Minute
const upstreamCost429MaxBackoff = 30 * time.Minute

var upstreamCostSampler struct {
	once   sync.Once
	queue  chan int
	queued sync.Map
	gates  sync.Map
}

type upstreamCostSampleGate struct {
	mu              sync.Mutex
	nextAllowedAt   time.Time
	consecutive429s int
}

func canSampleChannelUpstreamCost(channel *model.Channel) bool {
	return channel != nil && channel.Status == common.ChannelStatusEnabled && !channel.ChannelInfo.IsMultiKey &&
		!channel.IsMonitorManuallyBlocked() && channel.GetPriority() >= 0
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
	if !canSampleChannelUpstreamCost(channel) {
		return false, nil
	}
	lockKey := "channel:" + strconv.Itoa(channel.Id)
	if groupKey := model.Sub2APIUsageGroupKey(channel); groupKey != "" {
		lockKey = "upstream-usage-key:" + groupKey
	}
	gateValue, _ := upstreamCostSampler.gates.LoadOrStore(lockKey, &upstreamCostSampleGate{})
	gate := gateValue.(*upstreamCostSampleGate)
	gate.mu.Lock()
	defer gate.mu.Unlock()
	if err := ctx.Err(); err != nil {
		return false, err
	}
	startedAt := time.Now()
	if startedAt.Before(gate.nextAllowedAt) {
		return false, nil
	}
	// Immediate and scheduled cost samplers share this gate. The interval is
	// keyed by the normalized upstream URL and credential fingerprint, so
	// channels sharing one usage counter cannot multiply its polling rate.
	gate.nextAllowedAt = startedAt.Add(upstreamCostSampleMinInterval)

	var matched bool
	var err error
	if channel.MonitorBalanceProtocol() == "sub2api" {
		matched, err = sampleSub2APIActualUsage(ctx, channel, now)
	} else if shouldSampleOpenAIUsage(channel) && allowOpenAIFallback {
		matched, err = sampleOpenAIUsage(ctx, channel, now)
	} else if shouldSampleOpenAIUsage(channel) {
		matched, err = sampleSub2APIUsage(ctx, channel, now)
	}
	updateUpstreamCostSampleGate(gate, err, time.Now())
	return matched, err
}

func updateUpstreamCostSampleGate(gate *upstreamCostSampleGate, err error, now time.Time) {
	if err == nil {
		gate.consecutive429s = 0
		return
	}
	var rateLimitErr *balanceHTTPError
	if errors.As(err, &rateLimitErr) && rateLimitErr.statusCode == http.StatusTooManyRequests {
		gate.consecutive429s++
		gate.nextAllowedAt = now.Add(upstreamCost429RetryDelay(gate.consecutive429s, rateLimitErr.retryAfter))
		return
	}
	// Keep transient failures retryable without letting every new consume log
	// immediately repeat the same upstream request. Permanent client failures
	// usually need an operator or configuration change, so probe them less often.
	delay := upstreamCostSampleTransientRetry
	if errors.As(err, &rateLimitErr) && rateLimitErr.statusCode >= http.StatusBadRequest && rateLimitErr.statusCode < http.StatusInternalServerError &&
		rateLimitErr.statusCode != http.StatusRequestTimeout && rateLimitErr.statusCode != http.StatusTooEarly {
		delay = upstreamCostSamplePermanentFailureRetry
	}
	gate.nextAllowedAt = now.Add(delay)
	gate.consecutive429s = 0
}

func upstreamCost429Backoff(consecutive int) time.Duration {
	if consecutive < 1 {
		consecutive = 1
	}
	backoff := upstreamCost429InitialBackoff
	for attempt := 1; attempt < consecutive && backoff < upstreamCost429MaxBackoff; attempt++ {
		backoff *= 2
	}
	return min(backoff, upstreamCost429MaxBackoff)
}

func upstreamCost429RetryDelay(consecutive int, retryAfter time.Duration) time.Duration {
	return max(upstreamCost429Backoff(consecutive), retryAfter)
}
