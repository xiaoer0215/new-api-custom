package controller

import (
	"strconv"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
)

// GetCostMargin returns the admin-only cost and margin ledger.
func GetCostMargin(c *gin.Context) {
	start, err := strconv.ParseInt(c.Query("start"), 10, 64)
	if err != nil || start < 0 {
		common.ApiErrorMsg(c, "invalid start timestamp")
		return
	}
	end, err := strconv.ParseInt(c.Query("end"), 10, 64)
	if err != nil || end <= start {
		common.ApiErrorMsg(c, "invalid end timestamp")
		return
	}
	before := 0
	if raw := c.Query("before_id"); raw != "" {
		before, err = strconv.Atoi(raw)
		if err != nil || before <= 0 {
			common.ApiErrorMsg(c, "invalid cursor")
			return
		}
	}
	page, err := model.GetCostMargin(c.Request.Context(), start, end, before)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, page)
}
