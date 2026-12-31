package model

import (
	"context"
	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
)

// GetAllLogs keeps the rc47 filter API while delegating pagination and legacy
// request-ID matching to the customized query implementation.
func GetAllLogs(filter LogFilter, startIdx int, num int) ([]*Log, int64, error) {
	return getAllLogsLegacy(filter.Type, filter.StartTimestamp, filter.EndTimestamp,
		filter.ModelName, filter.Username, filter.TokenName, startIdx, num,
		filter.Channel, filter.Group, filter.RequestId, filter.UpstreamRequestId)
}

// GetUserLogs keeps the rc47 filter API and the customized user-log visibility.
func GetUserLogs(userId int, filter LogFilter, startIdx int, num int) ([]*Log, int64, error) {
	return getUserLogsLegacy(userId, filter.Type, filter.StartTimestamp, filter.EndTimestamp,
		filter.ModelName, filter.TokenName, startIdx, num, filter.Group,
		filter.RequestId, filter.UpstreamRequestId)
}

type LogFilter struct {
	Type              int    `json:"type,omitempty"`
	StartTimestamp    int64  `json:"start_timestamp"`
	EndTimestamp      int64  `json:"end_timestamp"`
	ModelName         string `json:"model_name,omitempty"`
	Username          string `json:"username,omitempty"`
	TokenName         string `json:"token_name,omitempty"`
	Channel           int    `json:"channel,omitempty"`
	Group             string `json:"group,omitempty"`
	RequestId         string `json:"request_id,omitempty"`
	UpstreamRequestId string `json:"upstream_request_id,omitempty"`
}

func CountExportLogs(ctx context.Context, filter LogFilter, userID int, all bool) (int64, error) {
	tx, err := filter.apply(LOG_DB.WithContext(ctx).Model(&Log{}))
	if err != nil {
		return 0, err
	}
	if !all {
		tx = tx.Where("logs.user_id = ?", userID)
	}
	var count int64
	err = tx.Count(&count).Error
	return count, err
}

func (f LogFilter) apply(tx *gorm.DB) (*gorm.DB, error) {
	var err error
	if f.Type != LogTypeUnknown {
		tx = tx.Where("logs.type = ?", f.Type)
	}
	if tx, err = applyExplicitLogTextFilter(tx, "logs.model_name", f.ModelName); err != nil {
		return nil, err
	}
	if tx, err = applyExplicitLogTextFilter(tx, "logs.username", f.Username); err != nil {
		return nil, err
	}
	if f.TokenName != "" {
		tx = tx.Where("logs.token_name = ?", f.TokenName)
	}
	if f.RequestId != "" {
		tx = tx.Where("logs.request_id = ?", f.RequestId)
	}
	if f.UpstreamRequestId != "" {
		tx = tx.Where("logs.upstream_request_id = ?", f.UpstreamRequestId)
	}
	if f.StartTimestamp != 0 {
		tx = tx.Where("logs.created_at >= ?", f.StartTimestamp)
	}
	if f.EndTimestamp != 0 {
		tx = tx.Where("logs.created_at <= ?", f.EndTimestamp)
	}
	if f.Channel != 0 {
		tx = tx.Where("logs.channel_id = ?", f.Channel)
	}
	if f.Group != "" {
		tx = tx.Where("logs."+logGroupCol+" = ?", f.Group)
	}
	return tx, nil
}

// StreamAllLogs calls fn with each log matching filter, newest first, as an
// administrator with role sees it. Rows are read one at a time, so an export
// never holds the whole result in memory.
func StreamAllLogs(ctx context.Context, filter LogFilter, role int, fn func(*Log) error) error {
	tx, err := filter.apply(LOG_DB.WithContext(ctx))
	if err != nil {
		return err
	}
	visibility := logOtherVisibilityAdmin
	if role >= common.RoleRootUser {
		visibility = logOtherVisibilityRoot
	}
	channelNames := make(map[int]string)
	return streamLogs(tx, "logs.created_at desc, logs.id desc", func(log *Log) error {
		if log.ChannelId != 0 {
			name, ok := channelNames[log.ChannelId]
			if !ok {
				if channel, err := CacheGetChannel(log.ChannelId); err == nil {
					name = channel.Name
				}
				channelNames[log.ChannelId] = name
			}
			log.ChannelName = name
		}
		log.formatForViewer(visibility)
		return fn(log)
	})
}

// StreamUserLogs is StreamAllLogs for one user's own logs, shaped like the
// user log list.
func StreamUserLogs(ctx context.Context, userId int, filter LogFilter, fn func(*Log) error) error {
	tx, err := filter.apply(LOG_DB.WithContext(ctx).Where("logs.user_id = ?", userId))
	if err != nil {
		return err
	}
	count := 0
	return streamLogs(tx, "logs.id desc", func(log *Log) error {
		count++
		log.Id = count
		log.ChannelName = ""
		log.formatForViewer(logOtherVisibilityUser)
		return fn(log)
	})
}

func streamLogs(tx *gorm.DB, order string, fn func(*Log) error) error {
	if common.UsingLogDatabase(common.DatabaseTypeClickHouse) {
		order = clickHouseLogOrder("logs.")
	}
	rows, err := tx.Model(&Log{}).Order(order).Rows()
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var log Log
		if err := LOG_DB.ScanRows(rows, &log); err != nil {
			return err
		}
		if err := fn(&log); err != nil {
			return err
		}
	}
	return reportDirectDatabaseError(tx, rows.Err())
}
