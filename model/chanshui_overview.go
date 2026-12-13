package model

import (
	"context"
	"strings"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type ChanshuiChannelSummary struct {
	ID         int                    `json:"id"`
	Name       string                 `json:"name"`
	GroupNames string                 `json:"group_names"`
	Status     int                    `json:"status"`
	Degraded   int64                  `json:"degraded"`
	Completed  int64                  `json:"completed"`
	Recent     []ChannelChanshuiAudit `json:"recent" gorm:"-"`
}

func ChanshuiOverview(ctx context.Context) ([]ChanshuiChannelSummary, error) {
	rows := []ChanshuiChannelSummary{}
	err := DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		counts := tx.Model(&ChannelChanshuiAudit{}).Select(
			"channel_id, SUM(CASE WHEN status = ? THEN 1 ELSE 0 END) AS degraded, SUM(CASE WHEN status IN ? THEN 1 ELSE 0 END) AS completed",
			"degraded", []string{"passed", "degraded", "unknown"}).Group("channel_id")
		group := tx.Statement.Quote(clause.Column{Table: "channels", Name: "group"})
		err := tx.Model(&Channel{}).Select("channels.id, channels.name, channels.status, "+group+" AS group_names, COALESCE(stats.degraded,0) AS degraded, COALESCE(stats.completed,0) AS completed").
			Joins("LEFT JOIN (?) AS stats ON stats.channel_id = channels.id", counts).Order("channels.id DESC").Scan(&rows).Error
		if err != nil {
			return err
		}
		// Limit each channel before combining results. MySQL 5.7 lacks window functions.
		for start := 0; start < len(rows); start += 50 {
			batch := rows[start:min(start+50, len(rows))]
			byID := make(map[int]*ChanshuiChannelSummary, len(batch))
			var parts []string
			var ids []any
			for i := range batch {
				row := &batch[i]
				byID[row.ID] = row
				parts = append(parts, "SELECT * FROM (SELECT id, channel_id, model, detected_model, reason, status, created_at FROM channel_chanshui_audits WHERE channel_id = ? ORDER BY id DESC LIMIT 10) AS recent")
				ids = append(ids, row.ID)
			}
			var audits []ChannelChanshuiAudit
			if err := tx.Raw(strings.Join(parts, " UNION ALL ")+" ORDER BY id DESC", ids...).Scan(&audits).Error; err != nil {
				return err
			}
			for _, audit := range audits {
				row := byID[audit.ChannelID]
				row.Recent = append(row.Recent, audit)
			}
		}
		return nil
	})
	return rows, err
}
