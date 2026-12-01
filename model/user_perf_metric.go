package model

import (
	"errors"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// UserPerfMetric keeps private request aggregates separate from public model metrics.
type UserPerfMetric struct {
	Id             int    `gorm:"primaryKey"`
	UserId         int    `gorm:"uniqueIndex:idx_user_perf_bucket,priority:1"`
	ModelName      string `gorm:"size:128;uniqueIndex:idx_user_perf_bucket,priority:2"`
	BucketTs       int64  `gorm:"uniqueIndex:idx_user_perf_bucket,priority:3;index"`
	RequestCount   int64
	SuccessCount   int64
	TotalLatencyMs int64
	OutputTokens   int64
	GenerationMs   int64
}

func UpsertUserPerfMetric(m *UserPerfMetric) error {
	if m == nil || m.UserId <= 0 || m.RequestCount <= 0 {
		return errors.New("invalid user performance aggregate")
	}
	return DB.Clauses(clause.OnConflict{
		Columns: []clause.Column{{Name: "user_id"}, {Name: "model_name"}, {Name: "bucket_ts"}},
		DoUpdates: clause.Assignments(map[string]any{
			"request_count":    gorm.Expr("user_perf_metrics.request_count + ?", m.RequestCount),
			"success_count":    gorm.Expr("user_perf_metrics.success_count + ?", m.SuccessCount),
			"total_latency_ms": gorm.Expr("user_perf_metrics.total_latency_ms + ?", m.TotalLatencyMs),
			"output_tokens":    gorm.Expr("user_perf_metrics.output_tokens + ?", m.OutputTokens),
			"generation_ms":    gorm.Expr("user_perf_metrics.generation_ms + ?", m.GenerationMs),
		}),
	}).Create(m).Error
}

func GetUserPerfMetrics(userId int, start, end int64) ([]UserPerfMetric, error) {
	if userId <= 0 {
		return nil, errors.New("invalid user")
	}
	rows := make([]UserPerfMetric, 0)
	err := DB.Model(&UserPerfMetric{}).
		Where("user_id = ? AND bucket_ts >= ? AND bucket_ts <= ?", userId, start, end).
		Find(&rows).Error
	return rows, err
}
