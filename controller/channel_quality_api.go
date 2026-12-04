package controller

import (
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
	common.ApiSuccess(c, gin.H{"config": cfg, "default_prompt": qualityPrompt, "abilities": abilities})
}

func SaveChannelQualitySettings(c *gin.Context) {
	var cfg model.ChannelQualityConfig
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 96<<10)
	if c.ShouldBindJSON(&cfg) != nil || cfg.Hours < 0.0166666666 || cfg.Hours > 8760 || len(cfg.Groups) > 100 || len(cfg.Models) > 100 || len(cfg.Prompt) > 32000 || len(cfg.GroupName) > 64 || len(cfg.JudgeModel) > 255 {
		c.JSON(400, gin.H{"success": false, "message": "Invalid quality test settings"})
		return
	}
	cfg.Groups = cfg.TargetGroups()
	cfg.JudgeModel = strings.TrimSpace(cfg.JudgeModel)
	if cfg.JudgeModel == "" {
		cfg.JudgeChannel = 0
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
			if strings.EqualFold(name, cfg.JudgeModel) || !available {
				c.JSON(400, gin.H{"success": false, "message": "No eligible independent review route"})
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
	recordManageAudit(c, "channel.quality.settings", map[string]any{"enabled": cfg.Enabled, "groups": cfg.Groups, "judge": cfg.JudgeChannel})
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
	common.ApiSuccess(c, gin.H{"tasks": tasks, "counts": counts})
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
	c.Header("Cache-Control", "no-store")
	common.ApiSuccess(c, run)
}
func TestChannelQuality(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil || id <= 0 {
		c.AbortWithStatus(400)
		return
	}
	if err = model.QueueQualityChannel(id); err != nil {
		c.JSON(409, gin.H{"success": false, "message": "No eligible quality test"})
		return
	}
	WakeQualityWorker()
	recordManageAudit(c, "channel.quality.test", map[string]any{"channel": id})
	common.ApiSuccess(c, true)
}
