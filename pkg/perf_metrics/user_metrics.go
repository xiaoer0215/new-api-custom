package perfmetrics

import (
	"errors"
	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/perf_metrics_setting"
	"sort"
	"sync"
	"time"
)

type userBucketKey struct {
	userId   int
	model    string
	bucketTs int64
}

var userBuckets sync.Map

// Keep a sample's counters together while flushing without holding the DB lock on requests.
type userBucket struct {
	mu sync.Mutex
	atomicBucket
}

func (b *userBucket) add(sample Sample) {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.atomicBucket.add(sample)
}

func (b *userBucket) drain() counters {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.atomicBucket.drain()
}

func (b *userBucket) snapshot() counters {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.atomicBucket.snapshot()
}

func (b *userBucket) addCounters(value counters) {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.atomicBucket.addCounters(value)
}

// Serialize reads with draining, so an aggregate never disappears or counts twice during a flush.
var userFlushMu sync.RWMutex

func recordUserSample(sample Sample) {
	if sample.UserId <= 0 {
		return
	}
	key := userBucketKey{sample.UserId, sample.Model, bucketStart(time.Now().Unix())}
	bucket, _ := userBuckets.LoadOrStore(key, &userBucket{})
	bucket.(*userBucket).add(sample)
}

func flushUserBuckets() {
	userFlushMu.Lock()
	defer userFlushMu.Unlock()
	userBuckets.Range(func(rawKey, rawBucket any) bool {
		k, b := rawKey.(userBucketKey), rawBucket.(*userBucket)
		v := b.drain()
		if v.requestCount > 0 {
			err := model.UpsertUserPerfMetric(&model.UserPerfMetric{UserId: k.userId, ModelName: k.model, BucketTs: k.bucketTs, RequestCount: v.requestCount, SuccessCount: v.successCount, TotalLatencyMs: v.totalLatencyMs, OutputTokens: v.outputTokens, GenerationMs: v.generationMs})
			if err != nil {
				b.addCounters(v)
				common.SysError("failed to persist user performance metrics: " + err.Error())
				return true
			}
		}
		if k.bucketTs < bucketStart(time.Now().Add(-24*time.Hour).Unix()) {
			userBuckets.Delete(rawKey)
		}
		return true
	})
}

type UserSummaryResult struct {
	RequestSuccessSeries []RequestSuccessPoint `json:"request_success_series"`
	Summary              *Summary              `json:"summary"`
	Models               []ModelSummary        `json:"models"`
	WindowStart          int64                 `json:"window_start"`
	WindowEnd            int64                 `json:"window_end"`
	Enabled              bool                  `json:"enabled"`
}

func QueryUserSummary(userId int) (UserSummaryResult, error) {
	if userId <= 0 {
		return UserSummaryResult{}, errors.New("invalid user")
	}
	start, end := queryWindow(time.Now(), 24)
	result := UserSummaryResult{Models: []ModelSummary{}, WindowStart: start, WindowEnd: end, Enabled: perf_metrics_setting.GetSetting().Enabled}
	if !result.Enabled {
		return result, nil
	}
	userFlushMu.RLock()
	defer userFlushMu.RUnlock()
	rows, err := model.GetUserPerfMetrics(userId, start, end)
	if err != nil {
		return result, err
	}
	totals := map[string]counters{}
	hourly := map[int64]counters{}
	for _, row := range rows {
		value := counters{requestCount: row.RequestCount, successCount: row.SuccessCount, totalLatencyMs: row.TotalLatencyMs, outputTokens: row.OutputTokens, generationMs: row.GenerationMs}
		mergeModelTotals(totals, row.ModelName, value)
		mergeRequestHour(hourly, row.BucketTs, value)
	}
	userBuckets.Range(func(rawKey, rawBucket any) bool {
		k := rawKey.(userBucketKey)
		if k.userId != userId || k.bucketTs < start || k.bucketTs > end {
			return true
		}
		v, prev := rawBucket.(*userBucket).snapshot(), totals[k.model]
		mergeRequestHour(hourly, k.bucketTs, v)
		prev.requestCount += v.requestCount
		prev.successCount += v.successCount
		prev.totalLatencyMs += v.totalLatencyMs
		prev.outputTokens += v.outputTokens
		prev.generationMs += v.generationMs
		totals[k.model] = prev
		return true
	})
	all := counters{}
	for name, v := range totals {
		if v.requestCount == 0 {
			continue
		}
		summary := summarize(v)
		result.Models = append(result.Models, ModelSummary{ModelName: name, AvgLatencyMs: summary.AvgLatencyMs, SuccessRate: summary.SuccessRate, AvgTps: summary.AvgTps, RequestCount: v.requestCount})
		all.requestCount += v.requestCount
		all.successCount += v.successCount
		all.totalLatencyMs += v.totalLatencyMs
		all.outputTokens += v.outputTokens
		all.generationMs += v.generationMs
	}
	sort.Slice(result.Models, func(i, j int) bool {
		if result.Models[i].RequestCount == result.Models[j].RequestCount {
			return result.Models[i].ModelName < result.Models[j].ModelName
		}
		return result.Models[i].RequestCount > result.Models[j].RequestCount
	})
	result.Summary = summarize(all)
	result.RequestSuccessSeries = requestSuccessSeries(hourly)
	return result, nil
}
