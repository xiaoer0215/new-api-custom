package controller

import (
	"math"
	"net/http"
	"strconv"

	"github.com/QuantumNous/new-api/model"
	perfmetrics "github.com/QuantumNous/new-api/pkg/perf_metrics"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/ratio_setting"

	"github.com/gin-gonic/gin"
	"github.com/samber/lo"
)

func GetPerfMetricsSummary(c *gin.Context) {
	hours := 24
	if rawHours := c.Query("hours"); rawHours != "" {
		if parsed, err := strconv.Atoi(rawHours); err == nil {
			hours = parsed
		}
	}

	activeGroups := append(service.GetSelectableGroups(""), "auto")
	if group := c.Query("group"); group != "" {
		if !lo.Contains(activeGroups, group) {
			c.JSON(http.StatusBadRequest, gin.H{
				"success": false,
				"message": "invalid group",
			})
			return
		}
		activeGroups = []string{group}
	}
	result, err := perfmetrics.QuerySummaryAll(hours, activeGroups)
	if err == nil && c.Query("include_last_active_hour") == "true" {
		var rows []model.PerfMetricSummaryBucket
		rows, err = model.GetIdleModelLastHours(c.Request.Context(), result.WindowStart, activeGroups)
		result.LastActiveHour = make(map[string]perfmetrics.SuccessRatePoint, len(rows))
		for _, row := range rows {
			result.LastActiveHour[row.ModelName] = perfmetrics.SuccessRatePoint{
				Ts: row.BucketTs, SuccessRate: math.Round(float64(row.SuccessCount)*10000/float64(row.RequestCount)) / 100,
			}
		}
	}
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"success": false,
			"message": err.Error(),
		})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"data":    result,
	})
}

func GetUserPerfMetricsSummary(c *gin.Context) {
	id := c.GetInt("id")
	if id <= 0 {
		c.JSON(http.StatusUnauthorized, gin.H{"success": false, "message": "Unauthorized"})
		return
	}
	result, err := perfmetrics.QueryUserSummary(id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "message": "Failed to load performance metrics"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "data": result})
}

func GetPerfMetrics(c *gin.Context) {
	modelName := c.Query("model")
	if modelName == "" {
		c.JSON(http.StatusBadRequest, gin.H{
			"success": false,
			"message": "model is required",
		})
		return
	}

	hours := 24
	if rawHours := c.Query("hours"); rawHours != "" {
		if parsed, err := strconv.Atoi(rawHours); err == nil {
			hours = parsed
		}
	}

	result, err := perfmetrics.Query(perfmetrics.QueryParams{
		Model:         modelName,
		Group:         c.Query("group"),
		Hours:         hours,
		AllowedGroups: append(lo.Keys(ratio_setting.GetGroupRatioCopy()), "auto"),
	})
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"success": false,
			"message": err.Error(),
		})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"data":    result,
	})
}

func filterActiveGroups(groups []perfmetrics.GroupResult) []perfmetrics.GroupResult {
	return lo.Filter(groups, func(g perfmetrics.GroupResult, _ int) bool {
		return service.IsUserSelectableGroup("", g.Group) || g.Group == "auto"
	})
}
