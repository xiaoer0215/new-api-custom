package service

import (
	"context"
	"html"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
)

func deliverOpsAlertEmails(ctx context.Context, recipient string) error {
	var pending []model.OpsAlert
	db := model.DB.WithContext(ctx)
	if err := db.Where("email_state = ? OR recovery_email = ?", "pending", "pending").Order("id").Limit(50).Find(&pending).Error; err != nil {
		return err
	}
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
		message := event.Notification(0, time.Now().Unix())
		state := "sent"
		if err := common.SendEmail(message.TitleZh, recipient, html.EscapeString(message.ContentZh)); err != nil {
			state = "failed"
			common.SysError(common.LogText("ops alert #%d delivery failed: %v", event.ID, err))
		}
		if err := model.DB.Model(&event).Update(field, state).Error; err != nil {
			return err
		}
	}
	return nil
}
