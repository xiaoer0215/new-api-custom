package controller

import (
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
)

func ChannelQualitySettings(c *gin.Context) {
	cfg, err := model.QualityConfig()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	abilities, err := model.QualityAbilities("")
	if err != nil {
		common.ApiError(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	visible, consoleEnabled := model.GroupQualityVisibility()
	common.ApiSuccess(c, gin.H{"config": cfg, "default_prompt": qualityPrompt, "abilities": abilities, "user_visible": visible, "console_enabled": consoleEnabled})
}

func SetGroupQualityVisibility(c *gin.Context) {
	var request struct {
		Visible *bool `json:"visible"`
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 1024)
	if c.ShouldBindJSON(&request) != nil || request.Visible == nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid request"))
		return
	}
	if err := model.SetGroupQualityVisibility(*request.Visible); err != nil {
		qualityUnavailable(c, err)
		return
	}
	recordManageAudit(c, "channel.quality.visibility", map[string]any{"visible": *request.Visible})
	common.ApiSuccess(c, true)
}

func GetQualityDisplayGroups(c *gin.Context) {
	cfg, err := model.QualityConfig()
	if err != nil {
		qualityUnavailable(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	common.ApiSuccess(c, gin.H{
		"groups":           qualityNames(c, cfg.Groups),
		"published_groups": cfg.PublishedGroups,
	})
}

func SetQualityDisplayGroups(c *gin.Context) {
	var request struct {
		PublishedGroups common.RawMessage `json:"published_groups"`
	}
	var groups []string
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 48<<10)
	// An omitted field must never switch a restricted list back to automatic.
	if common.DecodeJsonBody(c.Request.Body, &request) != nil || len(request.PublishedGroups) == 0 ||
		common.Unmarshal(request.PublishedGroups, &groups) != nil || len(groups) > 100 {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid request"))
		return
	}
	if err := model.SetPublishedQualityGroups(groups); err != nil {
		if errors.Is(err, model.ErrInvalidQualityGroup) {
			common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid request"))
			return
		}
		qualityUnavailable(c, err)
		return
	}
	recordManageAudit(c, "channel.quality.display_groups", map[string]any{"published_groups": groups})
	common.ApiSuccess(c, true)
}

func SaveChannelQualitySettings(c *gin.Context) {
	var cfg model.ChannelQualityConfig
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 96<<10)
	if c.ShouldBindJSON(&cfg) != nil || cfg.Hours < 0.0166666666 || cfg.Hours > 8760 || len(cfg.Groups) > 100 || len(cfg.Models) > 100 || len(cfg.Prompt) > 32000 || len(cfg.GroupName) > 64 {
		c.JSON(400, gin.H{"success": false, "message": "Invalid quality test settings"})
		return
	}
	cfg.Groups = cfg.TargetGroups()
	if len(cfg.BlockGroups) > len(cfg.Groups) {
		c.AbortWithStatus(400)
		return
	}
	for _, group := range cfg.BlockGroups {
		if !slices.Contains(cfg.Groups, group) {
			c.AbortWithStatus(400)
			return
		}
	}
	for _, g := range cfg.Groups {
		if strings.TrimSpace(g) == "" || len(g) > 64 {
			c.AbortWithStatus(400)
			return
		}
	}
	if cfg.Enabled {
		if len(cfg.Groups) == 0 || len(cfg.Models) == 0 {
			c.JSON(400, gin.H{"success": false, "message": "Quality setup incomplete"})
			return
		}
		abilities, err := model.QualityAbilities("")
		if err != nil {
			common.ApiError(c, err)
			return
		}
		for _, name := range cfg.Models {
			available := slices.ContainsFunc(abilities, func(a model.Ability) bool {
				return a.Model == name && slices.Contains(cfg.Groups, a.Group)
			})
			if !available {
				c.JSON(400, gin.H{"success": false, "message": "No eligible test channel for selected model"})
				return
			}
		}
	}
	if err := model.SaveQualityConfig(cfg); err != nil {
		common.ApiError(c, err)
		return
	}
	WakeQualityWorker()
	if err := model.RefreshQualityBlocks(); err != nil {
		common.ApiError(c, err)
		return
	}
	if err := model.RefreshQualityDispatchScores(); err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAudit(c, "channel.quality.settings", map[string]any{"enabled": cfg.Enabled, "groups": cfg.Groups, "block_groups": cfg.BlockGroups})
	common.ApiSuccess(c, true)
}

func ChannelQualityStatus(c *gin.Context) {
	var tasks []model.ChannelQualityTask
	if err := model.DB.Order("channel_id, model").Find(&tasks).Error; err != nil {
		common.ApiError(c, err)
		return
	}
	type aggregate struct {
		ChannelID int    `json:"channel_id"`
		Model     string `json:"model"`
		Status    string `json:"status"`
		Count     int    `json:"count"`
		Latest    int    `json:"latest"`
	}
	var counts []aggregate
	if err := model.DB.Model(&model.ChannelQualityRun{}).Select("channel_id, model, status, count(*) as count, max(id) as latest").Where("recorded > ?", time.Now().Add(-48*time.Hour).Unix()).Group("channel_id, model, status").Scan(&counts).Error; err != nil {
		common.ApiError(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	type taskStatus struct {
		model.ChannelQualityTask
		BlockedGroups    []string `json:"blocked_groups,omitempty"`
		AwaitingRecovery bool     `json:"awaiting_recovery"`
	}
	statuses := make([]taskStatus, 0, len(tasks))
	for _, task := range tasks {
		pending := task.Blocked
		var groups []string
		if pending {
			groups = model.QualityBlockedGroups(task.ChannelID)
		}
		task.Blocked = len(groups) > 0
		statuses = append(statuses, taskStatus{task, groups, pending})
	}
	common.ApiSuccess(c, gin.H{"tasks": statuses, "counts": counts})
}
func ChannelQualityDetail(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil || id <= 0 {
		c.AbortWithStatus(400)
		return
	}
	var run model.ChannelQualityRun
	r := model.DB.Where("id = ? AND recorded > ?", id, time.Now().Add(-48*time.Hour).Unix()).Find(&run)
	if r.Error != nil {
		common.ApiError(c, r.Error)
		return
	}
	if run.ID == 0 {
		c.AbortWithStatus(404)
		return
	}
	if run.Status == "self_review_error" && run.FailureReason == "" && run.SVG != "" {
		// Older runs kept the SVG but did not record why its review was rejected.
		_, _, err := readQualityReview(run.SVG)
		if err != nil {
			run.FailureReason = qualityFailureReason(err)
		}
	}
	c.Header("Cache-Control", "no-store")
	common.ApiSuccess(c, struct {
		model.ChannelQualityRun
		ReferenceLevel int `json:"reference_level,omitempty"`
	}{run, qualityReferenceLevel(run)})
}

// Only the four documented combinations have a reference level. Derive it
// from the final grades so existing runs can be compared without regrading.
func qualityReferenceLevel(run model.ChannelQualityRun) int {
	if len(run.Criteria) != 4 || (run.Status != "pass" && run.Status != "degraded" && run.Status != "candy_error") {
		return 0
	}
	c := run.Criteria
	switch [4]string{c["wheels"].Grade, c["pedals"].Grade, c["profile"].Grade, c["pouch"].Grade} {
	case [4]string{"pass", "pass", "pass", "pass"}:
		return 1
	case [4]string{"pass", "fail", "pass", "pass"}:
		return 2
	case [4]string{"pass", "fail", "fail", "marginal"}:
		return 3
	case [4]string{"fail", "fail", "fail", "marginal"}:
		return 4
	}
	return 0
}
func TestChannelQuality(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil || id <= 0 {
		c.AbortWithStatus(400)
		return
	}
	if err = model.QueueQualityChannel(id); err != nil {
		var message string
		switch {
		case errors.Is(err, model.ErrQualityRunning):
			message = "A channel test task is already running or queued. Cannot start this manual task"
		case errors.Is(err, model.ErrQualityDisabled):
			message = "Quality testing is turned off."
		case errors.Is(err, model.ErrQualityNoTask):
			message = "No quality test is configured for this channel and its models."
		case errors.Is(err, model.ErrQualityUnavailable):
			message = "The channel or its configured models are currently unavailable for testing."
		default:
			c.JSON(500, gin.H{"success": false, "message": "Request failed", "message_key": "Request failed"})
			return
		}
		c.JSON(409, gin.H{"success": false, "message": message, "message_key": message})
		return
	}
	WakeQualityWorker()
	recordManageAudit(c, "channel.quality.test", map[string]any{"channel": id})
	common.ApiSuccess(c, true)
}
