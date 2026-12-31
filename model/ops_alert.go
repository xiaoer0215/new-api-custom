package model

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
)

type OpsAlertSettings struct {
	ID           int   `json:"-" gorm:"primaryKey;autoIncrement:false"`
	Enabled      bool  `json:"enabled"`
	Email        bool  `json:"email"`
	SiteMessage  bool  `json:"site_message"`
	RecipientID  int   `json:"recipient_id"`
	LoadPercent  int   `json:"load_percent"`
	CachePercent int   `json:"cache_percent"`
	DelayMinutes int   `json:"delay_minutes"`
	SilentUntil  int64 `json:"silent_until"`
}

func ReadOpsAlertSettings(ctx context.Context) (OpsAlertSettings, error) {
	var settings OpsAlertSettings
	result := DB.WithContext(ctx).Where("id = ?", 1).Limit(1).Find(&settings)
	if result.RowsAffected == 0 {
		settings = OpsAlertSettings{ID: 1, LoadPercent: 80, CachePercent: 20}
	}
	return settings, result.Error
}

func (s OpsAlertSettings) Valid(now int64) bool {
	return s.LoadPercent >= 1 && s.LoadPercent <= 100 && s.CachePercent >= 0 && s.CachePercent <= 100 &&
		s.DelayMinutes >= 0 && s.DelayMinutes <= 1440 && s.SilentUntil >= 0 && s.SilentUntil <= now+30*86400
}

// Only the open episode owns ActiveKey. Clearing it on recovery preserves
// history and allows the same resource to trigger a fresh, independent event.
type OpsAlert struct {
	ID                int     `json:"id"`
	ActiveKey         *string `json:"-" gorm:"size:96;uniqueIndex"`
	Kind              string  `json:"kind" gorm:"size:16"`
	Target            string  `json:"target" gorm:"type:text"`
	ChannelID         int     `json:"channel_id"`
	Critical          bool    `json:"critical"`
	Reading           float64 `json:"reading"`
	Threshold         float64 `json:"threshold"`
	Unit              string  `json:"unit" gorm:"size:32"`
	StartedAt         int64   `json:"started_at"`
	LastAt            int64   `json:"last_at"`
	RaisedAt          int64   `json:"raised_at"`
	NotifiedAt        int64   `json:"notified_at"`
	SiteRecipientID   int     `json:"-"`
	SilencedAt        int64   `json:"silenced_at"`
	AcknowledgedAt    int64   `json:"acknowledged_at"`
	AcknowledgedBy    int     `json:"acknowledged_by"`
	RecoveredAt       int64   `json:"recovered_at" gorm:"index"`
	EmailState        string  `json:"email_state" gorm:"size:16;index"`
	RecoveryEmail     string  `json:"recovery_email" gorm:"size:16;index"`
}

func AcknowledgeOpsAlert(ctx context.Context, id, actor int, now int64) error {
	if id <= 0 || actor <= 0 {
		return common.NewMessage("Invalid parameters")
	}
	result := DB.WithContext(ctx).Model(&OpsAlert{}).
		Where("id = ? AND active_key IS NOT NULL AND acknowledged_at = 0", id).
		Updates(map[string]any{"acknowledged_at": now, "acknowledged_by": actor})
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return common.NewMessage("Alert already handled")
	}
	return nil
}

func CaptureOpsAlerts(ctx context.Context, settings OpsAlertSettings, now time.Time) error {
	if !settings.Enabled {
		return nil
	}
	signals, err := collectOpsSignals(ctx, settings, now)
	// A wallet read failure must not discard other independent health signals.
	return errors.Join(err, applyOpsSignals(ctx, settings, signals, now.Unix()))
}

// Automation rules have already checked their own observation window. Their
// events stay visible even when external alert delivery is disabled.
func RecordAutomationAlert(ctx context.Context, ruleID, channelID int, name string, active bool, now int64) error {
	if ruleID <= 0 || channelID <= 0 || now <= 0 {
		return common.NewMessage("Invalid parameters")
	}
	settings, err := ReadOpsAlertSettings(ctx)
	if err != nil {
		return err
	}
	settings.DelayMinutes = 0
	settings.SiteMessage = settings.Enabled && settings.SiteMessage
	settings.Email = settings.Enabled && settings.Email
	signal := opsSignal{key: fmt.Sprintf("automation:%d:%d", ruleID, channelID), kind: "automation", target: name, channelID: channelID, active: active}
	return applyOpsSignals(ctx, settings, []opsSignal{signal}, now)
}

func applyOpsSignals(ctx context.Context, settings OpsAlertSettings, signals []opsSignal, now int64) error {
	hasMessage := false
	err := DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var open []OpsAlert
		if err := lockForUpdate(tx).Where("active_key IS NOT NULL").Find(&open).Error; err != nil {
			return err
		}
		active := make(map[string]*OpsAlert, len(open))
		for i := range open {
			active[*open[i].ActiveKey] = &open[i]
		}
		if settings.SiteMessage {
			var count int64
			if err := tx.Model(&User{}).Where("id = ? AND role >= ? AND status = ?", settings.RecipientID, common.RoleAdminUser, common.UserStatusEnabled).Count(&count).Error; err != nil {
				return err
			}
			settings.SiteMessage = count > 0
		}
		// Missing, stale or insufficient data cannot establish recovery.
		for _, signal := range signals {
			row := active[signal.key]
			if row == nil && !signal.active || row != nil && row.LastAt > now {
				continue
			}
			if row == nil {
				key := signal.key
				row = &OpsAlert{ActiveKey: &key, Kind: signal.kind, StartedAt: now}
				active[key] = row
			}
			if row.RaisedAt == 0 && row.LastAt > 0 && now-row.LastAt > 120 {
				row.StartedAt = now
			}
			row.Target, row.ChannelID, row.LastAt = signal.target, signal.channelID, now
			row.Reading, row.Threshold, row.Unit = signal.reading, signal.threshold, signal.unit
			notify := false
			if signal.active {
				row.Critical = signal.critical
				if row.RaisedAt == 0 && now-row.StartedAt >= int64(settings.DelayMinutes)*60 {
					row.RaisedAt = now
				}
				if row.RaisedAt != 0 && row.NotifiedAt == 0 && row.AcknowledgedAt == 0 && now < settings.SilentUntil && row.SilencedAt == 0 {
					row.SilencedAt = now
				}
				if row.RaisedAt != 0 && row.NotifiedAt == 0 && row.AcknowledgedAt == 0 && now >= settings.SilentUntil && (settings.Email || settings.SiteMessage) {
					notify = settings.SiteMessage
					row.NotifiedAt = now
					if settings.SiteMessage {
						row.SiteRecipientID = settings.RecipientID
					}
					if settings.Email {
						row.EmailState = "pending"
					}
				}
			} else {
				row.ActiveKey, row.RecoveredAt = nil, now
				delete(active, signal.key)
				notify = row.SiteRecipientID > 0 && row.SiteRecipientID == settings.RecipientID && now >= settings.SilentUntil
				if row.NotifiedAt > 0 && now < settings.SilentUntil {
					row.SilencedAt = now
				}
				if row.EmailState == "pending" {
					row.EmailState = "skipped"
				}
				if now >= settings.SilentUntil && settings.Email && row.EmailState == "sent" {
					row.RecoveryEmail = "pending"
				}
			}
			if err := tx.Save(row).Error; err != nil {
				return err
			}
			if notify && settings.SiteMessage {
				message := row.Notification(settings.RecipientID, now)
				if err := insertSiteMessage(tx, &message); err != nil {
					return err
				}
				hasMessage = true
			}
		}
		return nil
	})
	if err == nil && hasMessage {
		common.NotifyConsoleUser(settings.RecipientID, common.ConsoleMessages)
	}
	return err
}

func (row OpsAlert) Notification(userID int, now int64) SiteMessage {
	zh := map[string]string{"channel": "渠道异常", "price": "价格保护", "balance": "上游余额", "system": "系统过载", "load": "负载预警", "cache": "缓存命中率", "automation": "自动化运维"}
	en := map[string]string{"channel": "Channel health", "price": "Price protection", "balance": "Upstream balance", "system": "System overload", "load": "Capacity usage", "cache": "Cache hit rate", "automation": "Automation"}
	titleZh, titleEn := "运维预警", "Operations warning"
	if row.Critical {
		titleZh, titleEn = "严重告警", "Critical alert"
	}
	if row.RecoveredAt > 0 {
		titleZh, titleEn = "运维告警已恢复", "Alert resolved"
	}
	target := row.Target
	if row.ChannelID > 0 {
		target = fmt.Sprintf("%s (#%d)", target, row.ChannelID)
	}
	zhBody, enBody := fmt.Sprintf("%s · %s", zh[row.Kind], target), fmt.Sprintf("%s · %s", en[row.Kind], target)
	if row.Unit != "" {
		zhBody += fmt.Sprintf("，当前 %.4g %s，阈值 %.4g %s", row.Reading, row.Unit, row.Threshold, row.Unit)
		enBody += fmt.Sprintf(", current %.4g %s, threshold %.4g %s", row.Reading, row.Unit, row.Threshold, row.Unit)
	}
	return SiteMessage{UserId: userID, Source: "ops_alert", Category: "service", CreatedAt: now, TitleZh: titleZh, TitleEn: titleEn, ContentZh: zhBody, ContentEn: enBody}
}
