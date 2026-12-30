package controller

import (
	"strings"
	"unicode"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
)

func GetDispatchHistory(c *gin.Context) {
	requestID := strings.TrimSpace(c.Query("request_id"))
	if len(requestID) > 128 || strings.IndexFunc(requestID, unicode.IsControl) >= 0 {
		common.ApiErrorMsg(c, "Invalid request ID")
		return
	}
	rejections, traces, err := model.ReadDispatchHistory(c.Request.Context(), requestID)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"rejections": rejections, "traces": traces})
}
