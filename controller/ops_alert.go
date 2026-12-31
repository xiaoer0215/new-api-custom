package controller

import (
	"net/http"
	"strconv"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
)

func GetOpsAlerts(c *gin.Context) {
	ctx := c.Request.Context()
	settings, err := model.ReadOpsAlertSettings(ctx)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	var records []model.OpsAlert
	if err := model.DB.WithContext(ctx).Order("CASE WHEN recovered_at = 0 THEN 0 ELSE 1 END, id DESC").Limit(200).Find(&records).Error; err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"settings": settings, "records": records, "overflow_percent": operation_setting.GetDispatchPolicy().OverflowPercent, "server_time": time.Now().Unix()})
}

func SaveOpsAlerts(c *gin.Context) {
	var req struct {
		model.OpsAlertSettings
		MuteMinutes *int `json:"mute_minutes"`
	}
	now := time.Now().Unix()
	if err := common.DecodeJson(http.MaxBytesReader(c.Writer, c.Request.Body, 4096), &req); err != nil || !req.Valid(now) ||
		(req.MuteMinutes != nil && (*req.MuteMinutes < 0 || *req.MuteMinutes > 43200)) {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	settings := req.OpsAlertSettings
	if req.MuteMinutes != nil {
		settings.SilentUntil = now + int64(*req.MuteMinutes)*60
	}
	settings.ID = 1
	settings.RecipientID = 0
	if settings.SiteMessage {
		settings.RecipientID = c.GetInt("id")
	}
	if settings.SilentUntil <= now {
		settings.SilentUntil = 0
	}
	if err := model.DB.WithContext(c.Request.Context()).Save(&settings).Error; err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, settings)
}

func AcknowledgeOpsAlert(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil || id < 1 {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	if err := model.AcknowledgeOpsAlert(c.Request.Context(), id, c.GetInt("id"), time.Now().Unix()); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, nil)
}
