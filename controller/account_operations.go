package controller

import (
	"errors"
	"net/mail"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
)

func GetAccountNotifications(c *gin.Context) {
	ctx := c.Request.Context()
	settings, err := model.ReadAccountNotificationSettings(ctx)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	var records []model.AccountReminder
	if err := model.DB.WithContext(ctx).Order("id DESC").Limit(200).Find(&records).Error; err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"settings": settings, "records": records})
}

func SaveAccountNotifications(c *gin.Context) {
	var settings model.AccountNotificationSettings
	if c.ShouldBindJSON(&settings) != nil {
		common.ApiErrorStatus(c, 400, errors.New("invalid notification settings"))
		return
	}
	settings.Recipient = strings.TrimSpace(settings.Recipient)
	if settings.Enabled || settings.Recipient != "" {
		address, err := mail.ParseAddress(settings.Recipient)
		if err != nil || address.Address != settings.Recipient || len(settings.Recipient) > 254 {
			common.ApiErrorStatus(c, 400, errors.New("invalid notification email"))
			return
		}
	}
	settings.ID = 1
	if err := model.DB.WithContext(c.Request.Context()).Save(&settings).Error; err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, settings)
}
