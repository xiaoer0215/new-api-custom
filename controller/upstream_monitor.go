package controller

import (
	"errors"
	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"time"
)

func GetUpstreamMonitor(c *gin.Context) {
	rows, err := model.GetUpstreamMonitorAccounts(c.Request.Context())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	history, err := model.GetUpstreamMonitorHistory(c.Request.Context())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	rules, acks, err := model.GetUpstreamAlertRules(c.Request.Context())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	var rates []model.ObservedUpstreamRate
	if err := model.DB.WithContext(c.Request.Context()).Where("sampled_at >= ?", time.Now().AddDate(0, 0, -31).Unix()).Order("sampled_at,id").Find(&rates).Error; err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"accounts": rows, "samples": history, "observed_rates": rates, "rules": rules, "acks": acks})
}

func UpdateUpstreamAlert(c *gin.Context) {
	var req struct {
		ID        int     `json:"channel_id" binding:"required,gt=0"`
		Threshold float64 `json:"threshold" binding:"min=0,max=1000000000"`
		Unit      string  `json:"unit" binding:"max=32"`
		Enabled   bool    `json:"enabled"`
		ReadAt    int64   `json:"read_at"`
	}
	if c.ShouldBindJSON(&req) != nil {
		common.ApiErrorStatus(c, 400, errors.New("invalid alert"))
		return
	}
	ch, err := model.GetChannelById(req.ID, false)
	if err != nil {
		common.ApiErrorStatus(c, 404, errors.New("channel not found"))
		return
	}
	if c.Param("action") == "ack" {
		if req.ReadAt <= 0 || req.ReadAt > time.Now().Unix() {
			common.ApiErrorStatus(c, 400, errors.New("invalid alert timestamp"))
			return
		}
		err = model.AckUpstreamAlert(c.Request.Context(), ch.Id, req.ReadAt)
	} else if c.Param("action") == "rule" && req.Unit != "" {
		err = model.SaveUpstreamAlertRule(c.Request.Context(), model.UpstreamAlertRule{ChannelID: ch.Id, Threshold: req.Threshold, Unit: req.Unit, Enabled: req.Enabled})
	} else {
		common.ApiErrorStatus(c, 400, errors.New("invalid alert action"))
		return
	}
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, nil)
}

func SampleUpstreamMonitor(c *gin.Context) {
	if err := model.SampleUpstreamBalances(c.Request.Context(), time.Now()); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, nil)
}
