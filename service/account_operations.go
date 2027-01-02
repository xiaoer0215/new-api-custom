package service

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
)

func processAccountReminders(ctx context.Context, send operationsEmailSender) error {
	settings, err := model.ReadAccountNotificationSettings(ctx)
	if err != nil {
		return err
	}
	alerts, err := model.ReadOpsAlertSettings(ctx)
	if err != nil {
		return err
	}
	if alerts.Enabled {
		now := time.Now()
		alerts.Email = alerts.Email && settings.Enabled && settings.Recipient != ""
		captureErr := model.CaptureOpsAlerts(ctx, alerts, now)
		if !alerts.Email || now.Unix() < alerts.SilentUntil {
			return captureErr
		}
		return errors.Join(captureErr, deliverOpsAlertEmails(ctx, settings.Recipient, send))
	}
	if !settings.Enabled {
		return nil
	}
	if settings.Recipient == "" {
		return errors.New("missing account notification recipient")
	}
	err = model.CaptureAccountReminders(ctx)
	if err != nil {
		return err
	}
	var pending []model.AccountReminder
	if err = model.DB.WithContext(ctx).Where("state = ? AND active_wallet IS NOT NULL", "pending").Order("id").Limit(50).Find(&pending).Error; err != nil {
		return err
	}
	if len(pending) == 0 {
		return nil
	}
	language := operationsEmailLanguage(settings.Recipient)
	title := common.EmailText(language, "Upstream balance alert", "上游余额预警", "上游餘額預警")
	for _, entry := range pending {
		claim := model.DB.WithContext(ctx).Model(&entry).Where("state = ?", "pending").Update("state", "sending")
		if claim.Error != nil {
			return claim.Error
		}
		if claim.RowsAffected == 0 {
			continue
		}
		state := "sent"
		body := fmt.Sprintf(common.EmailText(language,
			"%s (#%d)\nCurrent balance: %.4f %s\nThreshold: %.4f %s",
			"%s (#%d)\n当前余额：%.4f %s\n告警阈值：%.4f %s",
			"%s (#%d)\n目前餘額：%.4f %s\n警示門檻：%.4f %s"),
			entry.Name, entry.ChannelID, entry.Amount, entry.Unit, entry.Threshold, entry.Unit)
		if err := send.deliver(settings.Recipient, language, title, body); err != nil {
			state = "failed"
			common.SysError(common.LogText("account reminder #%d delivery failed", entry.ID))
		}
		if err := model.DB.Model(&entry).Update("state", state).Error; err != nil {
			return err
		}
	}
	return nil
}

func StartAccountOperations() {
	if err := model.RefreshAutomationControls(context.Background()); err != nil {
		common.SysError(common.LogText("load automation controls: %v", err))
	}
	go func() {
		ticker := time.NewTicker(time.Minute)
		defer ticker.Stop()
		for now := range ticker.C {
			ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
			if common.IsMasterNode {
				if err := model.EvaluateAutomation(ctx, now); err != nil {
					common.SysError(common.LogText("evaluate automation: %v", err))
				}
			}
			cancel()
			if err := model.RefreshAutomationControls(context.Background()); err != nil {
				common.SysError(common.LogText("refresh automation controls: %v", err))
			}
		}
	}()
	if !common.IsMasterNode {
		return
	}
	go func() {
		ticker := time.NewTicker(time.Minute)
		defer ticker.Stop()
		for range ticker.C {
			ctx := context.Background()
			if err := processAccountReminders(ctx, common.SendEmail); err != nil {
				common.SysError(common.LogText("account notifications: %v", err))
			}
		}
	}()
}
