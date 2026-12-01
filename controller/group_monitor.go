package controller

import (
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	perfmetrics "github.com/QuantumNous/new-api/pkg/perf_metrics"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/console_setting"
	operation_setting "github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/gin-gonic/gin"
)

// validWindow validates and normalises the window query parameter.
func validWindow(raw string) string {
	switch raw {
	case "1h", "3h", "6h", "12h", "24h", "30d", "90d":
		return raw
	default:
		return "24h"
	}
}

func groupMonitorWindowHours(window string) int {
	switch window {
	case "1h":
		return 1
	case "3h":
		return 3
	case "6h":
		return 6
	case "12h":
		return 12
	case "30d":
		return 24 * 30
	case "90d":
		return 24 * 90
	default:
		return 24
	}
}

// groupMonitorCacheComplete prevents a fresh timestamp from hiding groups
// that were added to the configuration after the last refresh.
func groupMonitorCacheComplete(stats []*model.GroupMonitorStats, groups []string) bool {
	if len(groups) == 0 {
		return true
	}
	return len(stats) >= len(groups)
}

func applyGroupMonitorPerformance(
	stats []*model.GroupMonitorStats,
	current map[string]perfmetrics.GroupSummary,
	previous map[string]perfmetrics.GroupSummary,
) {
	for _, stat := range stats {
		metric := current[stat.Group]
		if metric.RequestCount > 0 {
			stat.AvgUseTime = float64(metric.TotalLatencyMs) / float64(metric.RequestCount) / 1000
			if metric.GenerationMs > 0 && metric.OutputTokens > 0 {
				stat.AvgOutputRate = float64(metric.OutputTokens) / (float64(metric.GenerationMs) / 1000)
			}
			continue
		}

		if stat.TotalCount != 0 {
			continue
		}
		metric = previous[stat.Group]
		if metric.RequestCount > 0 {
			stat.AvgUseTime = float64(metric.TotalLatencyMs) / float64(metric.RequestCount) / 1000
		}
	}
}

// GetGroupMonitorStatus returns cached group stats.
// Requires UserAuth; non-admin users only see results when public_visible is true.
// If the cache is older than the configured refresh interval, it triggers a
// synchronous refresh so the caller always gets up-to-date data.
func GetGroupMonitorStatus(c *gin.Context) {
	setting := operation_setting.GetGroupMonitorSetting()
	enabledGroups := service.FilterSelectableGroups("", setting.EnabledGroups)

	role := c.GetInt("role")
	if role < common.RoleAdminUser && !setting.PublicVisible {
		c.JSON(http.StatusOK, gin.H{
			"success": false,
			"message": "暂无权限查看分组监控",
		})
		return
	}

	window := validWindow(c.DefaultQuery("window", "24h"))

	maxAge := int64(setting.RefreshInterval)
	if maxAge < 10 {
		maxAge = 10
	}

	// Refresh group-level cache on-demand if stale
	if len(enabledGroups) > 0 {
		cachedStats := model.GetGroupMonitorStats(enabledGroups, window)
		if model.GetGroupMonitorCacheAge(window) >= maxAge || !groupMonitorCacheComplete(cachedStats, enabledGroups) {
			_ = model.RefreshGroupMonitorStats(enabledGroups, window)
		}
	}

	stats := model.GetGroupMonitorStats(enabledGroups, window)
	windowSeconds := int64(groupMonitorWindowHours(window)) * 3600
	now := time.Now().Unix()
	currentPerformance, err := perfmetrics.QueryGroupSummaryRange(
		now-windowSeconds,
		now,
		enabledGroups,
	)
	if err == nil {
		previousPerformance := map[string]perfmetrics.GroupSummary{}
		needsPrevious := false
		for _, stat := range stats {
			if stat.TotalCount == 0 && currentPerformance[stat.Group].RequestCount == 0 {
				needsPrevious = true
				break
			}
		}
		if needsPrevious {
			previousPerformance, _ = perfmetrics.QueryPreviousGroupSummary(
				groupMonitorWindowHours(window),
				enabledGroups,
				now,
			)
		}
		applyGroupMonitorPerformance(stats, currentPerformance, previousPerformance)
	}

	// Model detail: admin always allowed; non-admin only when model_detail_visible is on
	wantModelDetail := c.DefaultQuery("model_detail", "false") == "true"
	canSeeModelDetail := role >= common.RoleAdminUser || setting.ModelDetailVisible
	var modelDetail map[string][]*model.ModelBucketStats
	if wantModelDetail && canSeeModelDetail && len(enabledGroups) > 0 {
		if model.GetModelDetailCacheAge(window) >= maxAge {
			_ = model.RefreshModelDetailStats(enabledGroups, window)
		}
		modelDetail = model.GetModelDetailStats(enabledGroups, window)
	}

	// The statistics cache also stores the ratio for convenience, but group
	// pricing can change independently of the monitoring refresh interval.
	// Always attach the current ratio to avoid showing stale values on the
	// public status board.
	for _, stat := range stats {
		stat.GroupRatio = ratio_setting.GetGroupRatio(stat.Group)
	}

	c.JSON(http.StatusOK, gin.H{
		"success":              true,
		"message":              "",
		"data":                 stats,
		"enabled_groups":       enabledGroups,
		"model_detail":         modelDetail,
		"model_detail_visible": canSeeModelDetail,
		"default_window":       setting.DefaultWindow,
	})
}

// GetStatusBoardStatus exposes the isolated public status board data.
func GetStatusBoardStatus(c *gin.Context) {
	window := validWindow(c.DefaultQuery("window", "6h"))
	endAt := int64(0)
	if rawDate := strings.TrimSpace(c.Query("date")); rawDate != "" {
		parsed, err := time.ParseInLocation("2006-01-02", rawDate, time.Local)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"success": false, "message": "invalid date"})
			return
		}
		cutoff := time.Now().In(time.Local)
		cutoff = time.Date(cutoff.Year(), cutoff.Month(), cutoff.Day(), 0, 0, 0, 0, time.Local).AddDate(0, 0, -29)
		if parsed.Before(cutoff) || parsed.After(time.Now().In(time.Local)) {
			c.JSON(http.StatusBadRequest, gin.H{"success": false, "message": "date is outside the 30-day history window"})
			return
		}
		endAt = parsed.AddDate(0, 0, 1).Unix()
	}
	groupSetting := operation_setting.GetGroupMonitorSetting()
	displayNames := setting.GetUserGroupDisplayNamesCopy()
	themes := console_setting.GetStatusBoardGroups()
	configured := make([]string, 0, len(groupSetting.EnabledGroups))
	seen := make(map[string]struct{})
	for _, theme := range themes {
		rawGroups, ok := theme["groups"].([]interface{})
		if !ok {
			continue
		}
		for _, raw := range rawGroups {
			group, ok := raw.(string)
			group = strings.TrimSpace(group)
			if ok && group != "" {
				if _, exists := seen[group]; exists {
					continue
				}
				seen[group] = struct{}{}
				configured = append(configured, group)
			}
		}
	}
	// Selectors such as /keys need the same status-board buckets for every
	// selectable group, including groups that are not assigned to a public
	// theme. Keep the public page scoped to its configured themes by default.
	if c.Query("all_groups") == "true" {
		configured = service.GetSelectableGroups("")
	}
	maxAge := int64(groupSetting.RefreshInterval)
	if maxAge < 10 {
		maxAge = 10
	}
	if len(configured) > 0 {
		cachedStats := model.GetGroupMonitorStats(configured, window, endAt)
		if model.GetGroupMonitorCacheAge(window, endAt) >= maxAge || !groupMonitorCacheComplete(cachedStats, configured) {
			_ = model.RefreshGroupMonitorStats(configured, window, endAt)
		}
		if model.GetModelDetailCacheAge(window) >= maxAge {
			_ = model.RefreshModelDetailStats(configured, window)
		}
	}

	stats := model.GetGroupMonitorStats(configured, window, endAt)
	for _, stat := range stats {
		stat.GroupRatio = ratio_setting.GetGroupRatio(stat.Group)
	}

	c.JSON(http.StatusOK, gin.H{
		"success":                   true,
		"message":                   "",
		"data":                      stats,
		"model_detail":              model.GetModelDetailStats(configured, window),
		"themes":                    themes,
		"group_display_names":       displayNames,
		"default_window":            window,
		"show_overall_success_rate": console_setting.GetConsoleSetting().StatusBoardShowOverallSuccessRate,
	})
}

// AdminGetGroupMonitorConfig returns the current group monitor setting.
func AdminGetGroupMonitorConfig(c *gin.Context) {
	setting := *operation_setting.GetGroupMonitorSetting()
	setting.EnabledGroups = service.FilterSelectableGroups("", setting.EnabledGroups)
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    setting,
	})
}

type groupMonitorConfigRequest struct {
	EnabledGroups      []string `json:"enabled_groups"`
	RefreshInterval    int      `json:"refresh_interval"`
	PublicVisible      bool     `json:"public_visible"`
	ModelDetailVisible bool     `json:"model_detail_visible"`
	DefaultWindow      string   `json:"default_window"`
}

// AdminUpdateGroupMonitorConfig saves a new group monitor setting.
func AdminUpdateGroupMonitorConfig(c *gin.Context) {
	var req groupMonitorConfigRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "message": err.Error()})
		return
	}
	if req.RefreshInterval < 10 {
		req.RefreshInterval = 10
	}
	req.DefaultWindow = validWindow(req.DefaultWindow)
	req.EnabledGroups = service.FilterSelectableGroups("", req.EnabledGroups)

	newSetting := operation_setting.GroupMonitorSetting{
		EnabledGroups:      req.EnabledGroups,
		RefreshInterval:    req.RefreshInterval,
		PublicVisible:      req.PublicVisible,
		ModelDetailVisible: req.ModelDetailVisible,
		DefaultWindow:      req.DefaultWindow,
	}
	operation_setting.UpdateGroupMonitorSetting(newSetting)

	// Persist individual keys so we don't overwrite unrelated config
	enabledJSON, _ := common.Marshal(req.EnabledGroups)
	if err := model.UpdateOption("group_monitor_setting.enabled_groups", string(enabledJSON)); err != nil {
		c.JSON(http.StatusOK, gin.H{"success": false, "message": err.Error()})
		return
	}
	if err := model.UpdateOption("group_monitor_setting.refresh_interval", strconv.Itoa(req.RefreshInterval)); err != nil {
		c.JSON(http.StatusOK, gin.H{"success": false, "message": err.Error()})
		return
	}
	if err := model.UpdateOption("group_monitor_setting.public_visible", strconv.FormatBool(req.PublicVisible)); err != nil {
		c.JSON(http.StatusOK, gin.H{"success": false, "message": err.Error()})
		return
	}
	if err := model.UpdateOption("group_monitor_setting.model_detail_visible", strconv.FormatBool(req.ModelDetailVisible)); err != nil {
		c.JSON(http.StatusOK, gin.H{"success": false, "message": err.Error()})
		return
	}
	if err := model.UpdateOption("group_monitor_setting.default_window", req.DefaultWindow); err != nil {
		c.JSON(http.StatusOK, gin.H{"success": false, "message": err.Error()})
		return
	}

	// Refresh stats immediately so the caller sees data right away
	if len(req.EnabledGroups) > 0 {
		_ = model.RefreshGroupMonitorStats(req.EnabledGroups, "24h")
	}

	c.JSON(http.StatusOK, gin.H{"success": true, "message": "配置已保存"})
}
