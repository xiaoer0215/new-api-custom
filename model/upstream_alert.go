package model

import (
	"context"
	"gorm.io/gorm/clause"
)

type UpstreamAlertRule struct {
	ChannelID int     `json:"channel_id" gorm:"primaryKey;autoIncrement:false"`
	Threshold float64 `json:"threshold"`
	Unit      string  `json:"unit" gorm:"size:32"`
	Enabled   bool    `json:"enabled"`
}

type UpstreamAlertAck struct {
	ChannelID int   `json:"channel_id" gorm:"primaryKey;autoIncrement:false"`
	ReadAt    int64 `json:"read_at"`
}

func GetUpstreamAlertRules(ctx context.Context) ([]UpstreamAlertRule, []UpstreamAlertAck, error) {
	var rules []UpstreamAlertRule
	var acks []UpstreamAlertAck
	db := DB.WithContext(ctx)
	if err := db.Find(&rules).Error; err != nil {
		return nil, nil, err
	}
	err := db.Find(&acks).Error
	return rules, acks, err
}

func SaveUpstreamAlertRule(ctx context.Context, rule UpstreamAlertRule) error {
	return DB.WithContext(ctx).Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "channel_id"}}, DoUpdates: clause.AssignmentColumns([]string{"threshold", "unit", "enabled"})}).Create(&rule).Error
}

func AckUpstreamAlert(ctx context.Context, id int, readAt int64) error {
	ack := UpstreamAlertAck{ChannelID: id, ReadAt: readAt}
	return DB.WithContext(ctx).Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "channel_id"}}, DoUpdates: clause.AssignmentColumns([]string{"read_at"})}).Create(&ack).Error
}
