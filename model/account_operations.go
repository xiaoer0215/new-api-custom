package model

import (
	"context"
	"encoding/hex"
	"strconv"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"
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
	ActiveWallet *string `json:"-" gorm:"size:64;uniqueIndex"`
	ID           int     `json:"id" gorm:"primaryKey"`
	ChannelID    int     `json:"channel_id" gorm:"uniqueIndex:idx_reminder_sample"`
	ReadAt       int64   `json:"read_at" gorm:"uniqueIndex:idx_reminder_sample"`
	Name         string  `json:"name"`
	Amount       float64 `json:"amount"`
	Threshold    float64 `json:"threshold"`
	Unit         string  `json:"unit" gorm:"size:32"`
	State        string  `json:"state" gorm:"size:20"`
}

func ReadAccountNotificationSettings(ctx context.Context) (AccountNotificationSettings, error) {
	var settings AccountNotificationSettings
	err := DB.WithContext(ctx).Where("id = ?", 1).Limit(1).Find(&settings).Error
	return settings, err
}

func CaptureAccountReminders(ctx context.Context) error {
	wallets, err := accountWalletReadings(ctx)
	if err != nil {
		return err
	}
	return captureWalletReminders(ctx, wallets, "pending")
}

type accountWalletReading struct {
	row       UpstreamMonitorAccount
	threshold float64
}

func accountWalletReadings(ctx context.Context) (map[string]accountWalletReading, error) {
	rows, err := GetUpstreamMonitorAccounts(ctx)
	if err != nil {
		return nil, err
	}
	rules, _, err := GetUpstreamAlertRules(ctx)
	if err != nil {
		return nil, err
	}
	byID := make(map[int]UpstreamAlertRule)
	for _, rule := range rules {
		if rule.Enabled {
			byID[rule.ChannelID] = rule
		}
	}
	wallets := make(map[string]accountWalletReading)
	p := operation_setting.GetDispatchPolicy()
	for _, row := range rows {
		rule, ok := byID[row.ID]
		if !ok || row.Status != "ok" || row.Unlimited || row.Amount == nil || row.Unit != rule.Unit {
			continue
		}
		id := strconv.Itoa(row.ID)
		name := "channel:" + id
		pool := p.Channels[id].Pool
		if pool != "" && (p.AutoPools[pool] || p.Pools[pool].SharedWallet) {
			name = "pool:" + pool
		}
		wallet := hex.EncodeToString(common.Sha256Raw([]byte(name + "\x00" + row.Unit)))
		r, found := wallets[wallet]
		if !found || r.row.ReadAt < row.ReadAt {
			r.row = row
		}
		r.threshold = max(r.threshold, rule.Threshold)
		wallets[wallet] = r
	}
	return wallets, nil
}

func captureWalletReminders(ctx context.Context, wallets map[string]accountWalletReading, state string) error {
	return DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		for wallet, reading := range wallets {
			row := reading.row
			if *row.Amount > reading.threshold {
				if err := tx.Model(&AccountReminder{}).Where("active_wallet = ? AND read_at <= ?", wallet, row.ReadAt).Update("active_wallet", nil).Error; err != nil {
					return err
				}
				continue
			}
			event := AccountReminder{ChannelID: row.ID, Name: row.Name, ReadAt: row.ReadAt, Amount: *row.Amount, Threshold: reading.threshold, Unit: row.Unit, State: state, ActiveWallet: &wallet}
			result := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&event)
			if result.Error != nil {
				return result.Error
			}
		}
		return nil
	})
}
