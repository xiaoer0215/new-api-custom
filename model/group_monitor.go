package model

import (
	"fmt"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
)

// windowParams returns (numBuckets, bucketSecs, lookbackDuration) for a given window string.
func windowParams(window string) (int, int64, time.Duration) {
	switch window {
	case "1h":
		return 60, 60, 1 * time.Hour // 60 鑴?1 min
	case "3h":
		return 30, 360, 3 * time.Hour
	case "6h":
		return 60, 360, 6 * time.Hour // 60 鑴?6 min
	case "12h":
		return 24, 1800, 12 * time.Hour
	case "30d":
		return 30, 86400, 30 * 24 * time.Hour
	case "90d":
		return 91, 86400, 90 * 24 * time.Hour
	default: // "24h"
		return 24, 3600, 24 * time.Hour // 24 鑴?1 hour
	}
}

// BucketStat holds stats for one time window bucket.
type BucketStat struct {
	Index        int     `json:"index"`
	SuccessCount int64   `json:"success_count"`
	ErrorCount   int64   `json:"error_count"`
	TotalCount   int64   `json:"total_count"`
	SuccessRate  float64 `json:"success_rate"`
	AvgUseTime   float64 `json:"avg_use_time"`
	Status       string  `json:"status"` // green / orange / red
}

// GroupMonitorStats holds the aggregated and bucketed stats for one API group.
type GroupMonitorStats struct {
	Group         string       `json:"group"`
	GroupRatio    float64      `json:"group_ratio"`
	SuccessCount  int64        `json:"success_count"`
	ErrorCount    int64        `json:"error_count"`
	TotalCount    int64        `json:"total_count"`
	SuccessRate   float64      `json:"success_rate"`
	AvgUseTime    float64      `json:"avg_use_time"`
	AvgOutputRate float64      `json:"avg_output_rate"`
	Status        string       `json:"status"`
	Buckets       []BucketStat `json:"buckets"`
	UpdatedAt     int64        `json:"updated_at"`
}

// ModelBucketStats holds bucketed stats for a single model within a group.
type ModelBucketStats struct {
	ModelName    string       `json:"model_name"`
	SuccessCount int64        `json:"success_count"`
	ErrorCount   int64        `json:"error_count"`
	TotalCount   int64        `json:"total_count"`
	SuccessRate  float64      `json:"success_rate"`
	AvgUseTime   float64      `json:"avg_use_time"`
	Status       string       `json:"status"`
	Buckets      []BucketStat `json:"buckets"`
}

var (
	groupMonitorCacheMu sync.RWMutex
	// key: "window:group" e.g. "24h:default"
	groupMonitorCache = map[string]*GroupMonitorStats{}
	// key: window e.g. "24h"
	groupMonitorRefreshTs = map[string]int64{}

	modelDetailCacheMu sync.RWMutex
	// key: "window:group" e.g. "24h:default"
	modelDetailCache = map[string][]*ModelBucketStats{}
	// key: window
	modelDetailRefreshTs = map[string]int64{}
)

func ResetGroupMonitorCache() {
	groupMonitorCacheMu.Lock()
	groupMonitorCache = map[string]*GroupMonitorStats{}
	groupMonitorRefreshTs = map[string]int64{}
	groupMonitorCacheMu.Unlock()

	modelDetailCacheMu.Lock()
	modelDetailCache = map[string][]*ModelBucketStats{}
	modelDetailRefreshTs = map[string]int64{}
	modelDetailCacheMu.Unlock()
}

func gmStatus(rate float64, total int64) string {
	if total == 0 {
		return "unknown"
	}
	if rate < 60 {
		return "red"
	}
	if rate < 80 {
		return "orange"
	}
	return "green"
}

func newGreenBuckets(numBuckets int) []BucketStat {
	buckets := make([]BucketStat, numBuckets)
	for i := range buckets {
		buckets[i] = BucketStat{Index: i, Status: "unknown"}
	}
	return buckets
}

// finalizeEmptyBuckets keeps the period before a group's first request unknown.
// Once monitoring has observed a request, later empty buckets represent a
// successful interval with no failures rather than missing history.
func finalizeEmptyBuckets(buckets []BucketStat, firstBucket int) {
	for i := range buckets {
		if buckets[i].TotalCount > 0 {
			continue
		}
		if firstBucket >= 0 && i >= firstBucket {
			buckets[i].SuccessRate = 100
			buckets[i].Status = "green"
			continue
		}
		buckets[i].SuccessRate = 0
		buckets[i].Status = "unknown"
	}
}

func getGroupEnabledModelSet(groups []string) map[string]map[string]struct{} {
	result := make(map[string]map[string]struct{}, len(groups))
	for _, group := range groups {
		modelSet := make(map[string]struct{})
		for _, modelName := range GetGroupEnabledModels(group) {
			if modelName == "" {
				continue
			}
			modelSet[modelName] = struct{}{}
		}
		result[group] = modelSet
	}
	return result
}

// statusBoardModelAllowed treats an empty per-group model list as unrestricted.
// Public status-board groups can be configured independently from the admin
// monitor model selector; an empty selector must not hide real log traffic.
func statusBoardModelAllowed(modelSets map[string]map[string]struct{}, group, modelName string) bool {
	set := modelSets[group]
	if len(set) == 0 {
		return true
	}
	_, ok := set[modelName]
	return ok
}

type firstMonitorRequestRow struct {
	GroupName      string `gorm:"column:group_name"`
	ModelName      string `gorm:"column:model_name"`
	FirstCreatedAt int64  `gorm:"column:first_created_at"`
}

// queryFirstMonitorRequests finds the first consume/error log for each group/model
// in the retained log history. It keeps short windows (such as 24h) aware of
// monitoring that started earlier instead of creating new empty gaps every day.
func queryFirstMonitorRequests(groups []string, before, since int64) ([]firstMonitorRequestRow, error) {
	resetWhere, resetArgs := channelMonitorResetRawWhere(since)
	query := fmt.Sprintf(
		`SELECT %s AS group_name, model_name, MIN(created_at) AS first_created_at`+
			` FROM logs`+
			` WHERE created_at >= %d AND created_at < %d AND %s IN ?`+
			` AND type IN (%d, %d)%s`+
			` GROUP BY %s, model_name`,
		logGroupCol, since, before, logGroupCol,
		LogTypeConsume, LogTypeError, resetWhere,
		logGroupCol,
	)
	rows := make([]firstMonitorRequestRow, 0)
	args := append([]any{groups}, resetArgs...)
	if err := LOG_DB.Raw(query, args...).Scan(&rows).Error; err != nil {
		return nil, err
	}
	return rows, nil
}

func firstMonitorBucket(createdAt, windowStart, windowEnd, bucketSecs int64, numBuckets int) int {
	if createdAt >= windowEnd || numBuckets <= 0 || bucketSecs <= 0 {
		return -1
	}
	if createdAt <= windowStart {
		return 0
	}
	idx := int((createdAt - windowStart) / bucketSecs)
	if idx < 0 || idx >= numBuckets {
		return -1
	}
	return idx
}

func cacheKey(window, group string) string {
	return window + ":" + group
}

func cacheKeyAt(window, group string, endAt int64) string {
	if endAt <= 0 {
		return cacheKey(window, group)
	}
	return fmt.Sprintf("%s:%d:%s", window, endAt, group)
}

// RefreshGroupMonitorStats queries LOG_DB for the specified window and rebuilds the in-memory cache.
func RefreshGroupMonitorStats(groups []string, window string, endAt ...int64) error {
	if len(groups) == 0 {
		groupMonitorCacheMu.Lock()
		for key := range groupMonitorCache {
			if strings.HasPrefix(key, window+":") {
				delete(groupMonitorCache, key)
			}
		}
		delete(groupMonitorRefreshTs, window)
		groupMonitorCacheMu.Unlock()

		modelDetailCacheMu.Lock()
		for key := range modelDetailCache {
			if strings.HasPrefix(key, window+":") {
				delete(modelDetailCache, key)
			}
		}
		delete(modelDetailRefreshTs, window)
		modelDetailCacheMu.Unlock()
		return nil
	}

	numBuckets, bucketSecs, lookback := windowParams(window)
	endTime := time.Now()
	cacheEnd := int64(0)
	if len(endAt) > 0 && endAt[0] > 0 {
		cacheEnd = endAt[0]
		endTime = time.Unix(cacheEnd, 0)
	}
	windowStart := endTime.Add(-lookback).Unix()
	windowEnd := endTime.Unix()
	outputWindowStart := endTime.Add(-time.Hour).Unix()
	since := channelMonitorApplyResetCutoff(windowStart)
	now := endTime.Unix()
	enabledModelSet := getGroupEnabledModelSet(groups)

	var bucketExpr string
	if common.UsingLogDatabase(common.DatabaseTypeMySQL) {
		bucketExpr = fmt.Sprintf("CAST((created_at - %d) / %d AS SIGNED)", windowStart, bucketSecs)
	} else {
		bucketExpr = fmt.Sprintf("(created_at - %d) / %d", windowStart, bucketSecs)
	}
	resetWhere, resetArgs := channelMonitorResetRawWhere(since)

	query := fmt.Sprintf(
		`SELECT %s AS group_name, model_name, %s AS bucket_idx,`+
			` COUNT(CASE WHEN type = %d THEN 1 END) AS success_count,`+
			` COUNT(CASE WHEN type = %d THEN 1 END) AS error_count,`+
			` SUM(CASE WHEN type = %d THEN use_time ELSE 0 END) AS use_time_sum,`+
			` SUM(CASE WHEN type = %d OR type = %d THEN use_time ELSE 0 END) AS total_use_time_sum,`+
			` SUM(CASE WHEN type = %d THEN completion_tokens ELSE 0 END) AS completion_tokens_sum,`+
			` SUM(CASE WHEN type = %d AND created_at >= %d THEN use_time ELSE 0 END) AS output_use_time_sum,`+
			` SUM(CASE WHEN type = %d AND created_at >= %d THEN completion_tokens ELSE 0 END) AS output_completion_tokens_sum`+
			` FROM logs`+
			` WHERE created_at >= %d AND created_at < %d AND %s IN ?%s`+
			` GROUP BY %s, model_name, %s`,
		logGroupCol, bucketExpr,
		LogTypeConsume, LogTypeError, LogTypeConsume, LogTypeConsume, LogTypeError, LogTypeConsume,
		LogTypeConsume, outputWindowStart, LogTypeConsume, outputWindowStart,
		since, windowEnd, logGroupCol, resetWhere,
		logGroupCol, bucketExpr,
	)

	type bucketRow struct {
		GroupName                 string `gorm:"column:group_name"`
		ModelName                 string `gorm:"column:model_name"`
		BucketIdx                 int    `gorm:"column:bucket_idx"`
		SuccessCount              int64  `gorm:"column:success_count"`
		ErrorCount                int64  `gorm:"column:error_count"`
		UseTimeSum                int64  `gorm:"column:use_time_sum"`
		TotalUseTimeSum           int64  `gorm:"column:total_use_time_sum"`
		CompletionTokensSum       int64  `gorm:"column:completion_tokens_sum"`
		OutputUseTimeSum          int64  `gorm:"column:output_use_time_sum"`
		OutputCompletionTokensSum int64  `gorm:"column:output_completion_tokens_sum"`
	}
	var rows []bucketRow
	args := append([]any{groups}, resetArgs...)
	if err := LOG_DB.Raw(query, args...).Scan(&rows).Error; err != nil {
		return err
	}
	historyRows, err := queryFirstMonitorRequests(groups, windowEnd, channelMonitorApplyResetCutoff(0))
	if err != nil {
		return err
	}

	type groupAgg struct {
		buckets                   []BucketStat
		firstBucket               int
		totalSuccess              int64
		totalError                int64
		useTimeSum                int64
		totalUseTimeSum           int64
		completionTokensSum       int64
		outputUseTimeSum          int64
		outputCompletionTokensSum int64
	}
	aggs := make(map[string]*groupAgg, len(groups))
	for _, g := range groups {
		a := &groupAgg{buckets: newGreenBuckets(numBuckets), firstBucket: -1}
		aggs[g] = a
	}
	for _, r := range historyRows {
		a, ok := aggs[r.GroupName]
		if !ok {
			continue
		}
		if !statusBoardModelAllowed(enabledModelSet, r.GroupName, r.ModelName) {
			continue
		}
		bucket := firstMonitorBucket(r.FirstCreatedAt, windowStart, windowEnd, bucketSecs, numBuckets)
		if bucket >= 0 && (a.firstBucket < 0 || bucket < a.firstBucket) {
			a.firstBucket = bucket
		}
	}

	for _, r := range rows {
		a, ok := aggs[r.GroupName]
		if !ok || r.BucketIdx < 0 || r.BucketIdx >= numBuckets {
			continue
		}
		if !statusBoardModelAllowed(enabledModelSet, r.GroupName, r.ModelName) {
			continue
		}
		total := r.SuccessCount + r.ErrorCount
		if total > 0 && (a.firstBucket < 0 || r.BucketIdx < a.firstBucket) {
			a.firstBucket = r.BucketIdx
		}
		rate := float64(100)
		if total > 0 {
			rate = float64(r.SuccessCount) / float64(total) * 100
		}
		bucket := a.buckets[r.BucketIdx]
		previousTotal := bucket.TotalCount
		bucket.SuccessCount += r.SuccessCount
		bucket.ErrorCount += r.ErrorCount
		bucket.TotalCount += total
		if bucket.TotalCount > 0 {
			bucket.SuccessRate = float64(bucket.SuccessCount) / float64(bucket.TotalCount) * 100
		} else {
			bucket.SuccessRate = rate
		}
		if bucket.TotalCount > 0 {
			bucket.AvgUseTime = (bucket.AvgUseTime*float64(previousTotal) + float64(r.TotalUseTimeSum)) / float64(bucket.TotalCount)
		}
		bucket.Status = gmStatus(bucket.SuccessRate, bucket.TotalCount)
		a.buckets[r.BucketIdx] = bucket
		a.totalSuccess += r.SuccessCount
		a.totalError += r.ErrorCount
		a.useTimeSum += r.UseTimeSum
		a.totalUseTimeSum += r.TotalUseTimeSum
		a.completionTokensSum += r.CompletionTokensSum
		a.outputUseTimeSum += r.OutputUseTimeSum
		a.outputCompletionTokensSum += r.OutputCompletionTokensSum
	}

	groupMonitorCacheMu.Lock()
	for _, g := range groups {
		a := aggs[g]
		finalizeEmptyBuckets(a.buckets, a.firstBucket)
		total := a.totalSuccess + a.totalError
		rate := float64(100)
		if total > 0 {
			rate = float64(a.totalSuccess) / float64(total) * 100
		}
		avgUseTime := float64(0)
		if total > 0 {
			avgUseTime = float64(a.totalUseTimeSum) / float64(total)
		}
		avgOutputRate := float64(0)
		if a.outputUseTimeSum > 0 {
			avgOutputRate = float64(a.outputCompletionTokensSum) / float64(a.outputUseTimeSum)
		}
		buckets := make([]BucketStat, numBuckets)
		copy(buckets, a.buckets)
		groupMonitorCache[cacheKeyAt(window, g, cacheEnd)] = &GroupMonitorStats{
			Group:         g,
			GroupRatio:    ratio_setting.GetGroupRatio(g),
			SuccessCount:  a.totalSuccess,
			ErrorCount:    a.totalError,
			TotalCount:    total,
			SuccessRate:   rate,
			AvgUseTime:    avgUseTime,
			AvgOutputRate: avgOutputRate,
			Status:        gmStatus(rate, total),
			Buckets:       buckets,
			UpdatedAt:     now,
		}
	}
	refreshKey := window
	if cacheEnd > 0 {
		refreshKey = fmt.Sprintf("%s:%d", window, cacheEnd)
	}
	groupMonitorRefreshTs[refreshKey] = time.Now().Unix()
	groupMonitorCacheMu.Unlock()
	return nil
}

// RefreshModelDetailStats queries LOG_DB for per-model stats within each group.
func RefreshModelDetailStats(groups []string, window string) error {
	if len(groups) == 0 {
		return nil
	}

	numBuckets, bucketSecs, lookback := windowParams(window)
	windowEnd := time.Now().Unix()
	windowStart := windowEnd - int64(lookback/time.Second)
	since := channelMonitorApplyResetCutoff(windowStart)
	enabledModelSet := getGroupEnabledModelSet(groups)

	var bucketExpr string
	if common.UsingLogDatabase(common.DatabaseTypeMySQL) {
		bucketExpr = fmt.Sprintf("CAST((created_at - %d) / %d AS SIGNED)", windowStart, bucketSecs)
	} else {
		bucketExpr = fmt.Sprintf("(created_at - %d) / %d", windowStart, bucketSecs)
	}
	resetWhere, resetArgs := channelMonitorResetRawWhere(since)

	query := fmt.Sprintf(
		`SELECT %s AS group_name, model_name, %s AS bucket_idx,`+
			` COUNT(CASE WHEN type = %d THEN 1 END) AS success_count,`+
			` COUNT(CASE WHEN type = %d THEN 1 END) AS error_count,`+
			` SUM(CASE WHEN type = %d THEN use_time ELSE 0 END) AS use_time_sum,`+
			` SUM(CASE WHEN type = %d OR type = %d THEN use_time ELSE 0 END) AS total_use_time_sum`+
			` FROM logs`+
			` WHERE created_at >= %d AND %s IN ?%s`+
			` GROUP BY %s, model_name, %s`,
		logGroupCol, bucketExpr,
		LogTypeConsume, LogTypeError, LogTypeConsume, LogTypeConsume, LogTypeError,
		since, logGroupCol, resetWhere,
		logGroupCol, bucketExpr,
	)

	type modelRow struct {
		GroupName       string `gorm:"column:group_name"`
		ModelName       string `gorm:"column:model_name"`
		BucketIdx       int    `gorm:"column:bucket_idx"`
		SuccessCount    int64  `gorm:"column:success_count"`
		ErrorCount      int64  `gorm:"column:error_count"`
		UseTimeSum      int64  `gorm:"column:use_time_sum"`
		TotalUseTimeSum int64  `gorm:"column:total_use_time_sum"`
	}
	var rows []modelRow
	args := append([]any{groups}, resetArgs...)
	if err := LOG_DB.Raw(query, args...).Scan(&rows).Error; err != nil {
		return err
	}
	historyRows, err := queryFirstMonitorRequests(groups, windowEnd, channelMonitorApplyResetCutoff(0))
	if err != nil {
		return err
	}

	// Aggregate: group -> model -> buckets
	type modelAgg struct {
		buckets         []BucketStat
		firstBucket     int
		totalSuccess    int64
		totalError      int64
		useTimeSum      int64
		totalUseTimeSum int64
	}
	// groupModels: group_name -> model_name -> *modelAgg
	groupModels := make(map[string]map[string]*modelAgg)
	for _, r := range historyRows {
		if !statusBoardModelAllowed(enabledModelSet, r.GroupName, r.ModelName) {
			continue
		}
		models, ok := groupModels[r.GroupName]
		if !ok {
			models = make(map[string]*modelAgg)
			groupModels[r.GroupName] = models
		}
		ma, ok := models[r.ModelName]
		if !ok {
			ma = &modelAgg{buckets: newGreenBuckets(numBuckets), firstBucket: -1}
			models[r.ModelName] = ma
		}
		bucket := firstMonitorBucket(r.FirstCreatedAt, windowStart, windowEnd, bucketSecs, numBuckets)
		if bucket >= 0 && (ma.firstBucket < 0 || bucket < ma.firstBucket) {
			ma.firstBucket = bucket
		}
	}

	for _, r := range rows {
		if r.BucketIdx < 0 || r.BucketIdx >= numBuckets {
			continue
		}
		if !statusBoardModelAllowed(enabledModelSet, r.GroupName, r.ModelName) {
			continue
		}
		models, ok := groupModels[r.GroupName]
		if !ok {
			models = make(map[string]*modelAgg)
			groupModels[r.GroupName] = models
		}
		ma, ok := models[r.ModelName]
		if !ok {
			ma = &modelAgg{buckets: newGreenBuckets(numBuckets), firstBucket: -1}
			models[r.ModelName] = ma
		}
		total := r.SuccessCount + r.ErrorCount
		if total > 0 && (ma.firstBucket < 0 || r.BucketIdx < ma.firstBucket) {
			ma.firstBucket = r.BucketIdx
		}
		rate := float64(100)
		if total > 0 {
			rate = float64(r.SuccessCount) / float64(total) * 100
		}
		ma.buckets[r.BucketIdx] = BucketStat{
			Index:        r.BucketIdx,
			SuccessCount: r.SuccessCount,
			ErrorCount:   r.ErrorCount,
			TotalCount:   total,
			SuccessRate:  rate,
			AvgUseTime: func() float64 {
				if total <= 0 {
					return 0
				}
				return float64(r.TotalUseTimeSum) / float64(total)
			}(),
			Status: gmStatus(rate, total),
		}
		ma.totalSuccess += r.SuccessCount
		ma.totalError += r.ErrorCount
		ma.useTimeSum += r.UseTimeSum
		ma.totalUseTimeSum += r.TotalUseTimeSum
	}

	modelDetailCacheMu.Lock()
	for _, g := range groups {
		key := cacheKey(window, g)
		models, ok := groupModels[g]
		if !ok {
			models = make(map[string]*modelAgg)
			groupModels[g] = models
		}
		for modelName := range enabledModelSet[g] {
			if _, exists := models[modelName]; !exists {
				models[modelName] = &modelAgg{buckets: newGreenBuckets(numBuckets), firstBucket: -1}
			}
		}
		stats := make([]*ModelBucketStats, 0, len(models))
		for modelName, ma := range models {
			finalizeEmptyBuckets(ma.buckets, ma.firstBucket)
			total := ma.totalSuccess + ma.totalError
			rate := float64(100)
			if total > 0 {
				rate = float64(ma.totalSuccess) / float64(total) * 100
			}
			avgUseTime := float64(0)
			if total > 0 {
				avgUseTime = float64(ma.totalUseTimeSum) / float64(total)
			}
			buckets := make([]BucketStat, numBuckets)
			copy(buckets, ma.buckets)
			stats = append(stats, &ModelBucketStats{
				ModelName:    modelName,
				SuccessCount: ma.totalSuccess,
				ErrorCount:   ma.totalError,
				TotalCount:   total,
				SuccessRate:  rate,
				AvgUseTime:   avgUseTime,
				Status:       gmStatus(rate, total),
				Buckets:      buckets,
			})
		}
		sort.Slice(stats, func(i, j int) bool {
			if stats[i].TotalCount != stats[j].TotalCount {
				return stats[i].TotalCount > stats[j].TotalCount
			}
			return stats[i].ModelName < stats[j].ModelName
		})
		modelDetailCache[key] = stats
	}
	modelDetailRefreshTs[window] = time.Now().Unix()
	modelDetailCacheMu.Unlock()
	return nil
}

// GetGroupMonitorCacheAge returns how many seconds have elapsed since the last refresh for a given window.
func GetGroupMonitorCacheAge(window string, endAt ...int64) int64 {
	groupMonitorCacheMu.RLock()
	defer groupMonitorCacheMu.RUnlock()
	cacheWindow := window
	if len(endAt) > 0 && endAt[0] > 0 {
		cacheWindow = fmt.Sprintf("%s:%d", window, endAt[0])
	}
	ts, ok := groupMonitorRefreshTs[cacheWindow]
	if !ok || ts == 0 {
		return 999999
	}
	return time.Now().Unix() - ts
}

// GetModelDetailCacheAge returns how many seconds have elapsed since the last model detail refresh.
func GetModelDetailCacheAge(window string) int64 {
	modelDetailCacheMu.RLock()
	defer modelDetailCacheMu.RUnlock()
	ts, ok := modelDetailRefreshTs[window]
	if !ok || ts == 0 {
		return 999999
	}
	return time.Now().Unix() - ts
}

// GetGroupMonitorStats returns cached stats for the requested groups and window.
func GetGroupMonitorStats(groups []string, window string, endAt ...int64) []*GroupMonitorStats {
	groupMonitorCacheMu.RLock()
	defer groupMonitorCacheMu.RUnlock()
	stats := make([]*GroupMonitorStats, 0, len(groups))
	for _, g := range groups {
		end := int64(0)
		if len(endAt) > 0 {
			end = endAt[0]
		}
		if s, ok := groupMonitorCache[cacheKeyAt(window, g, end)]; ok {
			stats = append(stats, s)
		}
	}
	return stats
}

// GetModelDetailStats returns cached per-model stats keyed by group name.
func GetModelDetailStats(groups []string, window string) map[string][]*ModelBucketStats {
	modelDetailCacheMu.RLock()
	defer modelDetailCacheMu.RUnlock()
	result := make(map[string][]*ModelBucketStats, len(groups))
	for _, g := range groups {
		if s, ok := modelDetailCache[cacheKey(window, g)]; ok {
			result[g] = s
		}
	}
	return result
}
