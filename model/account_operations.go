package model

import (
	"context"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// Account operations apply to upstream channel accounts, not to gateway users.
type AccountNotificationSettings struct {
	ID        int    `json:"-" gorm:"primaryKey;autoIncrement:false"`
	Enabled   bool   `json:"enabled"`
	Recipient string `json:"recipient" gorm:"size:254"`
}

type AccountReminder struct {
	ID        int     `json:"id" gorm:"primaryKey"`
	ChannelID int     `json:"channel_id" gorm:"uniqueIndex:idx_reminder_sample"`
	ReadAt    int64   `json:"read_at" gorm:"uniqueIndex:idx_reminder_sample"`
	Name      string  `json:"name"`
	Amount    float64 `json:"amount"`
	Threshold float64 `json:"threshold"`
	Unit      string  `json:"unit" gorm:"size:32"`
	State     string  `json:"state" gorm:"size:20"`
}

func ReadAccountNotificationSettings(ctx context.Context) (AccountNotificationSettings, error) {
	var settings AccountNotificationSettings
	err := DB.WithContext(ctx).Where("id = ?", 1).Limit(1).Find(&settings).Error
	return settings, err
}

func CaptureAccountReminders(ctx context.Context) error {
	rows, err := GetUpstreamMonitorAccounts(ctx)
	if err != nil {
		return err
	}
	rules, _, err := GetUpstreamAlertRules(ctx)
	if err != nil {
		return err
	}
	byID := make(map[int]UpstreamAlertRule)
	for _, rule := range rules {
		if rule.Enabled {
			byID[rule.ChannelID] = rule
		}
	}
	return DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		for _, row := range rows {
			rule, ok := byID[row.ID]
			if !ok || row.Status != "ok" || row.Unlimited || row.Amount == nil || row.Unit != rule.Unit || *row.Amount > rule.Threshold {
				continue
			}
			event := AccountReminder{ChannelID: row.ID, Name: row.Name, ReadAt: row.ReadAt, Amount: *row.Amount, Threshold: rule.Threshold, Unit: row.Unit, State: "pending"}
			result := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&event)
			if result.Error != nil {
				return result.Error
			}
		}
		return nil
	})
}
