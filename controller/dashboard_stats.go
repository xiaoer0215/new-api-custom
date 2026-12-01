package controller

import (
	"net/http"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
)

func dayRange(offset int) (int64, int64) {
	now := time.Now()
	year, month, day := now.Date()
	loc := now.Location()
	start := time.Date(year, month, day, 0, 0, 0, 0, loc).AddDate(0, 0, offset)
	end := start.AddDate(0, 0, 1)
	return start.Unix(), end.Unix()
}

func AdminUserStats(c *gin.Context) {
	todayStart, todayEnd := dayRange(0)
	yesterdayStart, yesterdayEnd := dayRange(-1)

	var total int64
	var todayNew int64
	var yesterdayNew int64

	if err := model.DB.Unscoped().Model(&model.User{}).Count(&total).Error; err != nil {
		common.ApiError(c, err)
		return
	}
	if err := model.DB.Unscoped().Model(&model.User{}).Where("created_at >= ? AND created_at < ?", todayStart, todayEnd).Count(&todayNew).Error; err != nil {
		common.ApiError(c, err)
		return
	}
	if err := model.DB.Unscoped().Model(&model.User{}).Where("created_at >= ? AND created_at < ?", yesterdayStart, yesterdayEnd).Count(&yesterdayNew).Error; err != nil {
		common.ApiError(c, err)
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data": gin.H{
			"total":         total,
			"today_new":     todayNew,
			"yesterday_new": yesterdayNew,
		},
	})
}

func AdminTopUpStats(c *gin.Context) {
	todayStart, todayEnd := dayRange(0)
	yesterdayStart, yesterdayEnd := dayRange(-1)

	type sumResult struct {
		Total float64
	}
	var todayIncome sumResult
	var yesterdayIncome sumResult
	var unpaidCount int64

	if err := model.DB.Model(&model.TopUp{}).
		Select("COALESCE(SUM(money), 0) AS total").
		Where("status = ?", common.TopUpStatusSuccess).
		Where("(complete_time >= ? AND complete_time < ?) OR ((complete_time IS NULL OR complete_time <= 0) AND create_time >= ? AND create_time < ?)", todayStart, todayEnd, todayStart, todayEnd).
		Scan(&todayIncome).Error; err != nil {
		common.ApiError(c, err)
		return
	}
	if err := model.DB.Model(&model.TopUp{}).
		Select("COALESCE(SUM(money), 0) AS total").
		Where("status = ?", common.TopUpStatusSuccess).
		Where("(complete_time >= ? AND complete_time < ?) OR ((complete_time IS NULL OR complete_time <= 0) AND create_time >= ? AND create_time < ?)", yesterdayStart, yesterdayEnd, yesterdayStart, yesterdayEnd).
		Scan(&yesterdayIncome).Error; err != nil {
		common.ApiError(c, err)
		return
	}
	// Match the legacy billing history semantics: every order that has not
	// reached success is included in the unpaid/unsuccessful total.
	if err := model.DB.Model(&model.TopUp{}).Where("status <> ?", common.TopUpStatusSuccess).Count(&unpaidCount).Error; err != nil {
		common.ApiError(c, err)
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data": gin.H{
			"today_income":     todayIncome.Total,
			"yesterday_income": yesterdayIncome.Total,
			"unpaid_count":     unpaidCount,
		},
	})
}

func AdminClearOldPendingTopUps(c *gin.Context) {
	before := time.Now().AddDate(0, 0, -30).Unix()
	deleted, err := model.DeleteOldPendingTopUps(0, before)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data": gin.H{
			"deleted": deleted,
		},
	})
}
