package model

import (
	"context"
	"errors"
	"time"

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

type AccountOAuthTemplate struct {
	ID       int    `json:"-" gorm:"primaryKey;autoIncrement:false"`
	Enabled  bool   `json:"enabled"`
	Priority int64  `json:"priority"`
	Weight   uint   `json:"weight"`
	Groups   string `json:"groups" gorm:"size:64"`
}

func GetAccountOAuthTemplate(ctx context.Context) (AccountOAuthTemplate, error) {
	result := AccountOAuthTemplate{Groups: "default"}
	err := DB.WithContext(ctx).Where("id = ?", 1).Limit(1).Find(&result).Error
	return result, err
}

type CredentialInspection struct {
	ChannelID       int    `json:"channel_id" gorm:"primaryKey;autoIncrement:false"`
	Enabled         bool   `json:"enabled"`
	IntervalSeconds int    `json:"interval_seconds"`
	LastChecked     int64  `json:"last_checked"`
	NextCheck       int64  `json:"-" gorm:"index"`
	State           string `json:"state" gorm:"size:20"`
}

func SaveCredentialInspection(ctx context.Context, row CredentialInspection) error {
	row.NextCheck = time.Now().Unix()
	return DB.WithContext(ctx).Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "channel_id"}}, DoUpdates: clause.AssignmentColumns([]string{"enabled", "interval_seconds", "next_check"})}).Create(&row).Error
}

func ClaimCredentialInspection(ctx context.Context, id int, manual bool) (CredentialInspection, error) {
	var row CredentialInspection
	err := DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := lockForUpdate(tx).First(&row, "channel_id = ?", id).Error; err != nil {
			return err
		}
		now := time.Now().Unix()
		if !manual && (!row.Enabled || row.NextCheck > now) {
			return errors.New("inspection not due")
		}
		lease := now + 60
		if row.State == "checking" && row.NextCheck > now {
			return errors.New("inspection in progress")
		}
		res := tx.Model(&row).Where("next_check = ? AND state = ?", row.NextCheck, row.State).Updates(map[string]any{"state": "checking", "next_check": lease})
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected != 1 {
			return errors.New("inspection in progress")
		}
		row.NextCheck = lease
		return nil
	})
	return row, err
}
