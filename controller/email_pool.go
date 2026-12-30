package controller

import (
	"errors"
	"net/http"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
)

func TestEmailPoolChannel(c *gin.Context) {
	var req struct {
		ID       string  `json:"id"`
		Revision *uint64 `json:"revision"`
		Email    string  `json:"email"`
	}
	if err := common.DecodeJsonBody(http.MaxBytesReader(c.Writer, c.Request.Body, 2048), &req); err != nil || req.Revision == nil || req.ID == "" || len(req.Email) > 254 || common.Validate.Var(req.Email, "required,email") != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	if err := common.SendEmailPoolTest(req.ID, *req.Revision, req.Email, i18n.T(c, "email.channel_test.subject"), i18n.T(c, "email.channel_test.body")); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, nil)
}

func GetEmailPool(c *gin.Context) {
	snapshot, err := common.GetEmailPoolSnapshot()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, snapshot)
}

func UpdateEmailPool(c *gin.Context) {
	var cfg common.EmailPoolConfig
	if err := common.DecodeJsonBody(http.MaxBytesReader(c.Writer, c.Request.Body, 128<<10), &cfg); err != nil || cfg.Channels == nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	if err := model.SaveEmailPool(cfg); err != nil {
		if msg, ok := errors.AsType[*common.Message](err); ok {
			common.ApiError(c, msg)
		} else {
			common.ApiErrorT(c, "Failed to save settings")
		}
		return
	}
	GetEmailPool(c)
}
