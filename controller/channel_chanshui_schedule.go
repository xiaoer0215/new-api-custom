package controller

import (
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const chanshuiStartInterval = 70 * time.Second

var errChanshuiBusy = errors.New("audit start slot unavailable")

func reserveChanshuiStart(tx *gorm.DB, now time.Time) error {
	clock := model.ChannelChanshuiClock{ID: 1}
	if err := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&clock).Error; err != nil {
		return err
	}
	write := tx.Model(&clock).Where("next_start <= ?", now.UnixMilli()).Update("next_start", now.Add(chanshuiStartInterval).UnixMilli())
	if write.Error != nil {
		return write.Error
	}
	if write.RowsAffected != 1 {
		return errChanshuiBusy
	}
	return nil
}

func ChanshuiHistory(c *gin.Context) {
	if c.Query("overview") == "1" {
		rows, err := model.ChanshuiOverview(c.Request.Context())
		if err != nil {
			c.AbortWithStatus(500)
			return
		}
		common.ApiSuccess(c, rows)
		return
	}
	page, err := strconv.Atoi(c.DefaultQuery("page", "1"))
	if err != nil || page < 1 || page > 10000000 {
		c.AbortWithStatus(400)
		return
	}
	db := model.DB.WithContext(c.Request.Context())
	countQuery := db.Model(&model.ChannelChanshuiAudit{})
	historyQuery := db.Table("channel_chanshui_audits AS a")
	if raw, ok := c.GetQuery("channel_id"); ok {
		id, err := strconv.Atoi(raw)
		if err != nil || id <= 0 {
			c.AbortWithStatus(400)
			return
		}
		countQuery = countQuery.Where("channel_id = ?", id)
		historyQuery = historyQuery.Where("a.channel_id = ?", id)
	}
	var counts []struct {
		Status string
		Count  int64
	}
	rows := []struct {
		model.ChannelChanshuiAudit
		Name       string `json:"name"`
		GroupNames string `json:"group_names"`
	}{}
	if err := countQuery.Select("status,count(*) as count").Group("status").Scan(&counts).Error; err != nil {
		c.AbortWithStatus(500)
		return
	}
	totals := map[string]int64{"total": 0, "passed": 0, "degraded": 0, "unknown": 0}
	for _, row := range counts {
		totals["total"] += row.Count
		switch row.Status {
		case "passed", "degraded":
			totals[row.Status] += row.Count
		case "running", "submitting":
			totals["running"] += row.Count
		default:
			totals["unknown"] += row.Count
		}
	}
	groupCol := db.Statement.Quote(clause.Column{Table: "channels", Name: "group"})
	if err := historyQuery.Select("a.*, channels.name, " + groupCol + " AS group_names").Joins("LEFT JOIN channels ON channels.id = a.channel_id").Order("a.created_at DESC, a.id DESC").Offset((page - 1) * 20).Limit(20).Scan(&rows).Error; err != nil {
		c.AbortWithStatus(500)
		return
	}
	common.ApiSuccess(c, gin.H{"rows": rows, "counts": totals})
}

func ChanshuiPlans(c *gin.Context) {
	rows := []struct {
		ChannelID     int    `json:"channel_id"`
		Name          string `json:"name"`
		GroupNames    string `json:"group_names"`
		Model         string `json:"model"`
		Enabled       bool   `json:"enabled"`
		IntervalHours int    `json:"interval_hours"`
		NextDue       int64  `json:"next_due"`
	}{}
	db := model.DB.WithContext(c.Request.Context())
	groupCol := db.Statement.Quote(clause.Column{Table: "channels", Name: "group"})
	err := db.Table("channel_chanshui_configs AS cfg").Select("cfg.channel_id, channels.name, " + groupCol + " AS group_names, cfg.model, cfg.enabled, cfg.interval_hours, cfg.next_due").Joins("JOIN channels ON channels.id = cfg.channel_id").Order("cfg.channel_id").Scan(&rows).Error
	if err != nil {
		c.AbortWithStatus(500)
		return
	}
	var clock model.ChannelChanshuiClock
	if err := model.DB.WithContext(c.Request.Context()).Where("id = ?", 1).Limit(1).Find(&clock).Error; err != nil {
		c.AbortWithStatus(500)
		return
	}
	if clock.IntervalHours < 1 {
		clock.IntervalHours = 24
	}
	common.ApiSuccess(c, gin.H{"plans": rows, "enabled": clock.Enabled, "interval_hours": clock.IntervalHours})
}

func SetChanshuiSchedule(c *gin.Context) {

	var input struct {
		Enabled       *bool `json:"enabled" binding:"required"`
		IntervalHours int   `json:"interval_hours" binding:"required,min=1,max=8760"`
		Confirmed     bool  `json:"confirmed"`
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 4096)
	if c.ShouldBindJSON(&input) != nil || (*input.Enabled && !input.Confirmed) {
		c.AbortWithStatus(400)
		return
	}
	row := model.ChannelChanshuiClock{ID: 1, Enabled: *input.Enabled, IntervalHours: input.IntervalHours}
	err := model.DB.WithContext(c.Request.Context()).Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "id"}}, DoUpdates: clause.AssignmentColumns([]string{"enabled", "interval_hours"})}).Create(&row).Error
	if err != nil {
		c.AbortWithStatus(500)
		return
	}
	recordManageAudit(c, "channel.chanshui.schedule", map[string]any{"enabled": *input.Enabled, "interval_hours": input.IntervalHours})
	common.ApiSuccess(c, nil)
}

func claimChanshuiPlan(db *gorm.DB, now time.Time) (*model.ChannelChanshuiConfig, error) {
	var plan model.ChannelChanshuiConfig
	var clock model.ChannelChanshuiClock
	lookup := db.Where("id = ? AND enabled = ? AND interval_hours > 0 AND next_start <= ?", 1, true, now.UnixMilli()).Limit(1).Find(&clock)
	if lookup.Error != nil || lookup.RowsAffected == 0 {
		return nil, lookup.Error
	}
	due := db.Model(&model.ChannelChanshuiConfig{}).Where("(COALESCE(retry_at,0) = 0 AND COALESCE(last_scheduled_at, 0) <= ?) OR (retry_at > 0 AND retry_at <= ?)", now.Unix()-int64(clock.IntervalHours)*3600, now.Unix()).
		Where("channel_id IN (?)", db.Model(&model.Channel{}).Select("id").Where("status = ?", 1)).
		Where("NOT EXISTS (?)", db.Model(&model.ChannelChanshuiAudit{}).Select("1").Where("active_channel = channel_chanshui_configs.channel_id")).
		Where("NOT EXISTS (?)", db.Model(&model.ChannelChanshuiClock{}).Select("1").Where("id = ? AND next_start > ?", 1, now.UnixMilli())).
		Order("COALESCE(last_scheduled_at, 0), channel_id").Limit(1).Find(&plan)
	if due.Error != nil || due.RowsAffected == 0 {
		return nil, due.Error
	}
	err := db.Transaction(func(tx *gorm.DB) error {
		if err := reserveChanshuiStart(tx, now); err != nil {
			return err
		}
		var current model.ChannelChanshuiClock
		if err := tx.First(&current, 1).Error; err != nil {
			return err
		}
		if !current.Enabled || current.IntervalHours != clock.IntervalHours {
			return errChanshuiBusy
		}
		write := tx.Model(&plan).Where("COALESCE(last_scheduled_at, 0) = ? AND model = ? AND policy = ?", plan.LastScheduledAt, plan.Model, plan.Policy).Updates(map[string]any{"last_scheduled_at": now.Unix(), "retry_at": 0})
		if write.Error != nil {
			return write.Error
		}
		if write.RowsAffected != 1 {
			return errChanshuiBusy
		}
		return nil
	})
	if errors.Is(err, errChanshuiBusy) {
		return nil, nil
	}
	return &plan, err
}

func runChanshuiSchedule() {
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()
	for range ticker.C {
		plan, err := claimChanshuiPlan(model.DB, time.Now())
		if err != nil {
			common.SysError("chanshui: could not claim scheduled audit")
			continue
		}
		if plan == nil {
			continue
		}
		input := chanshuiSubmission{Model: plan.Model, RequestID: uuid.NewString()}
		status := 400
		if common.UnmarshalJsonStr(plan.Policy, &input.Policy) == nil {
			var audit *model.ChannelChanshuiAudit
			audit, status, _ = submitChanshuiAudit(plan.ChannelID, input, true)
			if audit != nil && audit.Reason == "http_429" && plan.RetryAt == 0 {
				err := model.DB.Model(plan).Where("model = ? AND policy = ?", plan.Model, plan.Policy).Update("retry_at", time.Now().Add(80*time.Second).Unix()).Error
				if err != nil {
					common.SysError("chanshui: could not schedule rate-limit retry")
				}
			}
		}
		if status != 200 && status != 409 {
			row := model.ChannelChanshuiAudit{ChannelID: plan.ChannelID, Model: plan.Model, RequestID: input.RequestID, Status: "unknown", Reason: "http_" + strconv.Itoa(status), CreatedAt: time.Now().Unix()}
			if err := model.DB.Clauses(clause.OnConflict{DoNothing: true}).Create(&row).Error; err != nil {
				common.SysError("chanshui: could not record scheduled failure")
			}
		}
	}
}
