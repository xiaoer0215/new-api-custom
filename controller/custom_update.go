package controller

import (
	"net/http"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
)

func GetCustomUpdateStatus(c *gin.Context) {
	common.ApiSuccess(c, service.CustomUpdateStatusSnapshot(c.Request.Context(), false))
}
func CheckCustomUpdate(c *gin.Context) {
	common.ApiSuccess(c, service.CustomUpdateStatusSnapshot(c.Request.Context(), true))
}
func CustomUpdateAction(action string) gin.HandlerFunc {
	return func(c *gin.Context) {
		var request struct {
			Version string `json:"version" binding:"required,max=128"`
		}
		if c.ShouldBindJSON(&request) != nil {
			common.ApiErrorStatus(c, 400, common.NewMessage("Invalid request"))
			return
		}
		if err := service.QueueCustomUpdate(c.Request.Context(), action, request.Version); err != nil {
			common.ApiErrorStatus(c, http.StatusConflict, common.NewMessage("Custom update failed"))
			return
		}
		common.SysLog("custom update queued: " + action + " by " + c.GetString("username"))
		c.JSON(http.StatusAccepted, gin.H{"success": true})
	}
}
