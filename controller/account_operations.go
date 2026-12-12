package controller

import (
	"errors"
	"net/mail"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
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

func AccountAutomation(c *gin.Context) {
	template, err := model.GetAccountOAuthTemplate(c.Request.Context())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, template)
}

func SaveAccountAutomation(c *gin.Context) {
	var template model.AccountOAuthTemplate
	if c.ShouldBindJSON(&template) != nil || template.Priority < 0 || template.Priority > 10000 || template.Weight > 10000 || len(template.Groups) > 64 {
		common.ApiErrorStatus(c, 400, errors.New("invalid OAuth defaults"))
		return
	}
	groups := strings.Split(template.Groups, ",")
	for i, g := range groups {
		groups[i] = strings.TrimSpace(g)
		if groups[i] == "" || strings.ContainsAny(g, "\r\n\x00") {
			common.ApiErrorStatus(c, 400, errors.New("invalid group"))
			return
		}
	}
	template.Groups = strings.Join(groups, ",")
	template.ID = 1
	if err := model.DB.WithContext(c.Request.Context()).Save(&template).Error; err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, template)
}

func GetCredentialInspections(c *gin.Context) {
	var rows []model.CredentialInspection
	if err := model.DB.WithContext(c.Request.Context()).Order("channel_id").Find(&rows).Error; err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, rows)
}

func SaveCredentialInspection(c *gin.Context) {
	var input struct {
		ChannelID int  `json:"channel_id" binding:"required,gt=0"`
		Enabled   bool `json:"enabled"`
		Interval  int  `json:"interval_seconds" binding:"min=60,max=86400"`
	}
	if c.ShouldBindJSON(&input) != nil {
		common.ApiErrorStatus(c, 400, errors.New("invalid inspection settings"))
		return
	}
	ch, err := model.GetChannelById(input.ChannelID, false)
	if err != nil || ch.Type != constant.ChannelTypeCodex || ch.ChannelInfo.IsMultiKey {
		common.ApiErrorStatus(c, 400, errors.New("select a single-account Codex channel"))
		return
	}
	err = model.SaveCredentialInspection(c.Request.Context(), model.CredentialInspection{ChannelID: input.ChannelID, Enabled: input.Enabled, IntervalSeconds: input.Interval, State: "pending"})
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, nil)
}

func ProbeAccountCredential(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil || id < 1 {
		common.ApiErrorStatus(c, 400, errors.New("invalid channel ID"))
		return
	}
	if err := service.InspectAccountCredential(c.Request.Context(), id, true); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, nil)
}

func GetExcelGrantSettings(c *gin.Context) {
	var rows []model.ExcelGrantSettings
	if err := model.DB.WithContext(c.Request.Context()).Order("channel_id").Find(&rows).Error; err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, rows)
}

func SaveExcelGrantSettings(c *gin.Context) {
	var row model.ExcelGrantSettings
	if c.ShouldBindJSON(&row) != nil || row.ChannelID < 1 || len(row.Models) > 100 {
		common.ApiErrorStatus(c, 400, errors.New("invalid grant settings"))
		return
	}
	ch, err := model.GetChannelById(row.ChannelID, false)
	if err != nil || ch.Type != constant.ChannelTypeCodex || ch.ChannelInfo.IsMultiKey {
		common.ApiErrorStatus(c, 400, errors.New("select a single-account Codex channel"))
		return
	}
	seen := map[string]bool{}
	models := make([]string, 0, len(row.Models))
	for _, name := range row.Models {
		name = strings.TrimSpace(name)
		if len(name) == 0 || len(name) > 200 || strings.ContainsAny(name, "*\x00\r\n") {
			common.ApiErrorStatus(c, 400, errors.New("use exact model names"))
			return
		}
		if !seen[name] {
			models = append(models, name)
			seen[name] = true
		}
	}
	row.Models = models
	if err = model.DB.WithContext(c.Request.Context()).Save(&row).Error; err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, row)
}
