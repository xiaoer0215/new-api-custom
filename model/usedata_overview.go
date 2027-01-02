package model

import (
	"cmp"
	"context"
	"slices"
)

type UsageHour struct {
	CreatedAt int64 `json:"created_at"`
	Count     int64 `json:"count"`
	Quota     int64 `json:"quota"`
	TokenUsed int64 `json:"token_used"`
}

// GetUserActivity collapses all models and channels into one row per UTC
// hour, so a year of activity doesn't require a year of model-level data.
func GetUserActivity(ctx context.Context, userID int, start, end int64) ([]UsageHour, error) {
	// A flush must not move the pending rows into the database mid-read.
	quotaDataFlushLock.RLock()
	defer quotaDataFlushLock.RUnlock()

	rows := make([]UsageHour, 0)
	err := DB.WithContext(ctx).Table("quota_data").
		Select("created_at, SUM(count) AS count, SUM(quota) AS quota, SUM(token_used) AS token_used").
		Where("user_id = ? AND created_at BETWEEN ? AND ?", userID, start, end).
		Group("created_at").Find(&rows).Error
	if err != nil {
		return nil, err
	}

	index := make(map[int64]int, len(rows))
	for i := range rows {
		index[rows[i].CreatedAt] = i
	}
	CacheQuotaDataLock.Lock()
	for _, pending := range CacheQuotaData {
		if pending.UserID != userID || pending.CreatedAt < start || pending.CreatedAt > end {
			continue
		}
		i, ok := index[pending.CreatedAt]
		if !ok {
			i = len(rows)
			index[pending.CreatedAt] = i
			rows = append(rows, UsageHour{CreatedAt: pending.CreatedAt})
		}
		rows[i].Count += int64(pending.Count)
		rows[i].Quota += int64(pending.Quota)
		rows[i].TokenUsed += int64(pending.TokenUsed)
	}
	CacheQuotaDataLock.Unlock()
	testLogs, err := loadChannelTestLogs(start, end, userID, "")
	if err != nil {
		return nil, err
	}
	rows = subtractUsageHoursChannelTests(rows, testLogs)
	slices.SortFunc(rows, func(a, b UsageHour) int { return cmp.Compare(a.CreatedAt, b.CreatedAt) })
	return rows, nil
}

type ModelTokenHour struct {
	CreatedAt        int64  `json:"created_at" gorm:"column:hour_start"`
	ModelName        string `json:"model_name"`
	PromptTokens     int64  `json:"prompt_tokens"`
	CompletionTokens int64  `json:"completion_tokens"`
}

// Only consumption logs retain the input/output split. Bucket integer Unix
// timestamps without relying on the database's time zone or division rules.
func GetUserTokenBreakdown(ctx context.Context, userID int, start, end int64) ([]ModelTokenHour, error) {
	const hour = "created_at - (created_at % 3600)"
	rows := make([]ModelTokenHour, 0)
	err := LOG_DB.WithContext(ctx).Table("logs").
		Select(hour+" AS hour_start, model_name, SUM(prompt_tokens) AS prompt_tokens, SUM(completion_tokens) AS completion_tokens").
		Where("user_id = ? AND type = ? AND created_at BETWEEN ? AND ?", userID, LogTypeConsume, start, end).
		Group(hour + ", model_name").Order("hour_start, model_name").Find(&rows).Error
	if err != nil {
		return nil, err
	}
	testLogs, err := loadChannelTestLogs(start, end, userID, "")
	if err != nil {
		return nil, err
	}
	return subtractTokenBreakdownChannelTests(rows, testLogs), nil
}
