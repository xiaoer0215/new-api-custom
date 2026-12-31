package controller

import (
	"net/http"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
)

// Separate all-user and self routes keep their normal access-token scopes.
// In particular, a self-scoped token must never retrieve an all-user file.
func LogExportTasks(all bool) gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Header("Cache-Control", "no-store")
		owner, role := c.GetInt("id"), c.GetInt("role")
		settings := operation_setting.GetLogSetting()
		if owner <= 0 || all && role < common.RoleAdminUser || role < common.RoleAdminUser && !settings.UserExportEnabled {
			c.AbortWithStatus(http.StatusNotFound)
			return
		}
		id := c.Param("task_id")
		switch c.Request.Method {
		case http.MethodPost:
			filter := logFilterFromQuery(c, all)
			now := common.GetTimestamp()
			if filter.EndTimestamp == 0 || filter.EndTimestamp > now {
				filter.EndTimestamp = now
			}
			if filter.StartTimestamp < 0 || filter.EndTimestamp <= 0 || filter.StartTimestamp > filter.EndTimestamp {
				common.ApiErrorT(c, "End time must be after start time")
				return
			}
			start, err := limitLogTimeRange(filter.StartTimestamp, filter.EndTimestamp)
			if err != nil {
				common.ApiError(c, err)
				return
			}
			filter.StartTimestamp = max(start, 1)
			job, err := service.StartLogExport(owner, role, all, filter)
			if err != nil {
				common.ApiError(c, err)
				return
			}
			common.ApiSuccess(c, job)
		case http.MethodDelete:
			if !service.CancelLogExport(owner, role, all, id) {
				c.AbortWithStatus(http.StatusNotFound)
				return
			}
			common.ApiSuccess(c, nil)
		case http.MethodGet:
			if id == "" {
				common.ApiSuccess(c, service.ListLogExports(owner, role, all))
				return
			}
			file, err := service.OpenLogExport(owner, role, all, id, settings.MaxRangeSeconds())
			if err != nil {
				c.AbortWithStatus(http.StatusNotFound)
				return
			}
			defer file.Close()
			c.Header("Content-Type", "application/x-ndjson; charset=utf-8")
			c.Header("Content-Disposition", "attachment; filename=usage-logs.ndjson")
			c.Header("X-Content-Type-Options", "nosniff")
			http.ServeContent(c.Writer, c.Request, "usage-logs.ndjson", time.Time{}, file)
		}
	}
}
