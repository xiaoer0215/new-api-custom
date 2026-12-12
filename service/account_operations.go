package service

import (
	"context"
	"errors"
	"fmt"
	"html"
	"net/http"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
)

func InspectAccountCredential(ctx context.Context, id int, manual bool) error {
	row, err := model.ClaimCredentialInspection(ctx, id, manual)
	if err != nil {
		return err
	}
	channel, err := model.GetChannelById(id, true)
	state := "unavailable"
	if err == nil && channel.Type == constant.ChannelTypeCodex && !channel.ChannelInfo.IsMultiKey {
		state = "disabled"
		if channel.Status == common.ChannelStatusEnabled {
			state = "invalid"
			key, err := parseCodexOAuthKey(channel.Key)
			if err == nil && key.AccessToken != "" && key.AccountID != "" {
				cfg := channel.GetSetting()
				client, clientErr := GetHttpClientWithProxySettings(cfg.Proxy, cfg)
				state = "unavailable"
				if clientErr == nil {
					probeCtx, cancel := context.WithTimeout(ctx, 15*time.Second)
					status, _, probeErr := FetchCodexWhamUsage(probeCtx, client, channel.GetBaseURL(), key.AccessToken, key.AccountID)
					cancel()
					if probeErr == nil {
						switch {
						case status >= 200 && status < 300:
							state = "healthy"
						case status == http.StatusUnauthorized:
							state = "invalid"
						case status == http.StatusForbidden:
							state = "blocked"
						}
					}
				}
			}
		}
	}
	now := time.Now().Unix()
	return model.DB.WithContext(ctx).Model(&row).Where("channel_id = ? AND next_check = ? AND state = ?", id, row.NextCheck, "checking").Updates(map[string]any{"state": state, "last_checked": now, "next_check": now + int64(row.IntervalSeconds)}).Error
}

func processAccountReminders(ctx context.Context) error {
	settings, err := model.ReadAccountNotificationSettings(ctx)
	if err != nil || !settings.Enabled {
		return err
	}
	if settings.Recipient == "" {
		return errors.New("missing account notification recipient")
	}
	err = model.CaptureAccountReminders(ctx)
	if err != nil {
		return err
	}
	var pending []model.AccountReminder
	if err = model.DB.WithContext(ctx).Where("state = ?", "pending").Order("id").Limit(50).Find(&pending).Error; err != nil {
		return err
	}
	for _, entry := range pending {
		claim := model.DB.WithContext(ctx).Model(&entry).Where("state = ?", "pending").Update("state", "sending")
		if claim.Error != nil {
			return claim.Error
		}
		if claim.RowsAffected == 0 {
			continue
		}
		state := "sent"
		body := fmt.Sprintf("%s (#%d): %.4f %s ≤ %.4f %s", html.EscapeString(entry.Name), entry.ChannelID, entry.Amount, html.EscapeString(entry.Unit), entry.Threshold, html.EscapeString(entry.Unit))
		if common.SendEmail("Upstream balance alert", settings.Recipient, body) != nil {
			state = "failed"
		}
		if err := model.DB.Model(&entry).Update("state", state).Error; err != nil {
			return err
		}
	}
	return nil
}

func StartAccountOperations() {
	if !common.IsMasterNode {
		return
	}
	go func() {
		ticker := time.NewTicker(time.Minute)
		defer ticker.Stop()
		for range ticker.C {
			ctx := context.Background()
			if err := processAccountReminders(ctx); err != nil {
				common.SysError(common.LogText("account notifications: %v", err))
			}
			var due []model.CredentialInspection
			if err := model.DB.Where("enabled = ? AND next_check <= ?", true, time.Now().Unix()).Order("next_check").Limit(32).Find(&due).Error; err != nil {
				common.SysError(common.LogText("credential inspection: %v", err))
				continue
			}
			for _, row := range due {
				_ = InspectAccountCredential(ctx, row.ChannelID, false)
			}
		}
	}()
}
