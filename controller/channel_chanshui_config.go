package controller

import (
	"errors"
	"net/http"
	"slices"
	"strconv"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

func ChanshuiConfiguration(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil || id <= 0 {
		c.AbortWithStatus(400)
		return
	}
	db := model.DB.WithContext(c.Request.Context())
	var config struct {
		Model  string         `json:"model" binding:"required,max=256"`
		Policy chanshuiPolicy `json:"policy"`
	}
	if c.Request.Method == http.MethodGet {
		var stored model.ChannelChanshuiConfig
		err := db.First(&stored, "channel_id = ?", id).Error
		if errors.Is(err, gorm.ErrRecordNotFound) {
			common.ApiSuccess(c, nil)
			return
		}
		if err != nil || common.UnmarshalJsonStr(stored.Policy, &config.Policy) != nil {
			c.AbortWithStatus(500)
			return
		}
		config.Model = stored.Model
		common.ApiSuccess(c, config)
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 4096)
	if c.ShouldBindJSON(&config) != nil {
		c.AbortWithStatus(400)
		return
	}
	ch, err := model.GetChannelById(id, false)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		c.AbortWithStatus(404)
		return
	}
	if err != nil {
		c.AbortWithStatus(500)
		return
	}
	if !slices.Contains(ch.GetModels(), config.Model) {
		c.AbortWithStatus(400)
		return
	}
	target := config.Model
	if mapping := ch.GetModelMapping(); mapping != "" {
		var aliases map[string]string
		if common.UnmarshalJsonStr(mapping, &aliases) != nil {
			c.AbortWithStatus(400)
			return
		}
		if mapped := aliases[target]; mapped != "" {
			target = mapped
		}
	}
	if err := config.Policy.Normalize(target); err != nil {
		common.ApiErrorStatus(c, 400, err)
		return
	}
	raw, err := common.Marshal(config.Policy)
	if err != nil {
		c.AbortWithStatus(500)
		return
	}
	row := model.ChannelChanshuiConfig{ChannelID: id, Model: config.Model, Policy: string(raw)}
	if err := db.Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "channel_id"}}, DoUpdates: clause.AssignmentColumns([]string{"model", "policy"})}).Create(&row).Error; err != nil {
		c.AbortWithStatus(500)
		return
	}
	common.ApiSuccess(c, config)
}
