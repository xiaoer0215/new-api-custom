package controller

import (
	"strconv"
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
	filter := model.DispatchHistoryFilter{
		RequestID: requestID, Group: strings.TrimSpace(c.Query("group")),
		Reason: strings.TrimSpace(c.Query("reason")), RejectionsOnly: c.Query("action") == "reject",
	}
	days, err := strconv.Atoi(c.DefaultQuery("days", "30"))
	if err != nil || (days != 1 && days != 7 && days != 30) || len(filter.Group) > 128 || len(filter.Reason) > 48 ||
		strings.IndexFunc(filter.Group, unicode.IsControl) >= 0 || strings.IndexFunc(filter.Reason, unicode.IsControl) >= 0 ||
		(c.Query("action") != "" && !filter.RejectionsOnly) {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	filter.Days = days
	history, err := model.QueryDispatchHistory(c.Request.Context(), filter)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, history)
}
