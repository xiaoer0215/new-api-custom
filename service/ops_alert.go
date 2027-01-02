package service

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
)

// The email recipient is configured separately from the site-message owner.
func operationsEmailLanguage(recipient string) string {
	user, err := model.GetUniqueUserByEmail(recipient)
	if err == nil {
		if language := strings.TrimSpace(user.GetSetting().Language); language != "" {
			return common.ResolveEmailTemplateLanguage(language)
		}
	} else if !errors.Is(err, model.ErrEmailNotFound) && !errors.Is(err, model.ErrEmailAmbiguous) {
		common.SysError(common.LogText("unable to read operations email language, using site default"))
	}
	return common.ResolveEmailTemplateLanguage(common.DefaultLanguage)
}

type operationsEmailSender func(subject, recipient, content string) error

func (send operationsEmailSender) deliver(recipient, language, title, body string) error {
	// Keep both values plain. The HTML template owns contextual escaping.
	subject, content := RenderSiteEmailTemplateWithResolvedLanguage(common.EmailTemplateOpsAlert, language, common.SystemName, common.Logo, "", map[string]any{
		"Title": title, "Content": body,
	})
	if subject == "" || content == "" {
		return errors.New("empty operations email")
	}
	return send(subject, recipient, content)
}

func opsAlertEmailText(event model.OpsAlert, language string) (string, string) {
	state := common.EmailText(language, "Warning", "预警", "預警")
	if event.Critical {
		state = common.EmailText(language, "Critical alert", "严重告警", "嚴重警示")
	}
	if event.RecoveredAt > 0 {
		state = common.EmailText(language, "Alert resolved", "告警已恢复", "警示已解除")
	}
	kind := common.EmailText(language, "Service health", "服务健康", "服務健康狀態")
	target := event.Target
	switch event.Kind {
	case "channel":
		kind = common.EmailText(language, "Channel health", "渠道状态", "通道狀態")
	case "price":
		kind = common.EmailText(language, "Price protection", "价格保护", "價格保護")
	case "balance":
		kind = common.EmailText(language, "Upstream balance", "上游余额", "上游餘額")
	case "system":
		kind = common.EmailText(language, "System load", "系统负载", "系統負載")
		switch target {
		case "Memory":
			target = common.EmailText(language, "Memory", "内存", "記憶體")
		case "Disk":
			target = common.EmailText(language, "Disk", "磁盘", "磁碟")
		}
	case "load":
		kind = common.EmailText(language, "Capacity usage", "渠道负载", "通道負載")
	case "cache":
		kind = common.EmailText(language, "Cache hit rate", "缓存命中率", "快取命中率")
	case "automation":
		kind = common.EmailText(language, "Automation", "自动化运维", "自動化維運")
	}
	if event.ChannelID > 0 {
		target = fmt.Sprintf("%s (#%d)", target, event.ChannelID)
	}
	if event.Unit != "" {
		target += fmt.Sprintf(common.EmailText(language,
			"\nCurrent reading: %.4g %s\nThreshold: %.4g %s",
			"\n当前值：%.4g %s\n告警阈值：%.4g %s",
			"\n目前數值：%.4g %s\n警示門檻：%.4g %s"),
			event.Reading, event.Unit, event.Threshold, event.Unit)
	}
	return state + " · " + kind, target
}

func deliverOpsAlertEmails(ctx context.Context, recipient string, send operationsEmailSender) error {
	var pending []model.OpsAlert
	db := model.DB.WithContext(ctx)
	if err := db.Where("email_state = ? OR recovery_email = ?", "pending", "pending").Order("id").Limit(50).Find(&pending).Error; err != nil {
		return err
	}
	if len(pending) == 0 {
		return nil
	}
	language := operationsEmailLanguage(recipient)
	for _, event := range pending {
		field := "email_state"
		if event.RecoveredAt != 0 {
			field = "recovery_email"
		}
		claim := db.Model(&event).Where(field+" = ?", "pending").Update(field, "sending")
		if claim.Error != nil {
			return claim.Error
		}
		if claim.RowsAffected == 0 {
			continue
		}
		state := "sent"
		title, body := opsAlertEmailText(event, language)
		if err := send.deliver(recipient, language, title, body); err != nil {
			state = "failed"
			common.SysError(common.LogText("ops alert #%d delivery failed", event.ID))
		}
		if err := model.DB.Model(&event).Update(field, state).Error; err != nil {
			return err
		}
	}
	return nil
}
