package model

import (
	"context"
	"errors"

	"gorm.io/gorm/clause"
)

// Keep the most recent explicit probe separate from quality grading. Only
// bounded diagnostic codes and counters are persisted, never provider text.
type ChannelCapability struct {
	ChannelID int    `json:"channel_id" gorm:"primaryKey;autoIncrement:false"`
	Model     string `json:"model" gorm:"primaryKey;size:255"`
	Feature   string `json:"feature" gorm:"primaryKey;size:32"`
	Recorded  int64  `json:"recorded"`
	Status    string `json:"status" gorm:"size:24"`
	Evidence  string `json:"evidence" gorm:"size:48"`
	Tokens    int    `json:"tokens,omitempty"`
	HTTPCode  int    `json:"http_code,omitempty"`
}

func SaveChannelCapability(ctx context.Context, row ChannelCapability) error {
	if row.ChannelID <= 0 || row.Model == "" || row.Feature == "" || row.Recorded <= 0 {
		return errors.New("invalid capability result")
	}
	return DB.WithContext(ctx).Clauses(clause.OnConflict{
		Columns:   []clause.Column{{Name: "channel_id"}, {Name: "model"}, {Name: "feature"}},
		DoUpdates: clause.AssignmentColumns([]string{"recorded", "status", "evidence", "tokens", "http_code"}),
	}).Create(&row).Error
}

func ChannelCapabilities(ctx context.Context, id int) ([]ChannelCapability, error) {
	rows := []ChannelCapability{}
	err := DB.WithContext(ctx).Where("channel_id = ?", id).Order("model, feature").Find(&rows).Error
	return rows, err
}
