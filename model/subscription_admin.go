package model

import (
	"errors"
	"strconv"
	"strings"

	"gorm.io/gorm"
)

var ErrSubscriptionPlanInUse = errors.New("This plan has active subscriptions and cannot be deleted")
var ErrSubscriptionPlanPendingOrders = errors.New("This plan has pending payments and cannot be deleted")

func AdminDeleteSubscriptionPlan(id int) error {
	if id <= 0 {
		return errors.New("invalid plan id")
	}
	err := DB.Transaction(func(tx *gorm.DB) error {
		var plan SubscriptionPlan
		if err := lockForUpdate(tx).First(&plan, id).Error; err != nil {
			return err
		}
		var count int64
		if err := tx.Model(&UserSubscription{}).Where("plan_id = ? AND status = ? AND end_time > ?", id, "active", getDBTimestampTx(tx)).Count(&count).Error; err != nil {
			return err
		}
		if count > 0 {
			return ErrSubscriptionPlanInUse
		}
		if err := tx.Model(&SubscriptionOrder{}).Where("plan_id = ? AND status = ?", id, "pending").Count(&count).Error; err != nil {
			return err
		}
		if count > 0 {
			return ErrSubscriptionPlanPendingOrders
		}
		if err := tx.Model(&plan).Update("enabled", false).Error; err != nil {
			return err
		}
		// Archive rather than remove metadata used by historical billing records.
		return tx.Delete(&plan).Error
	})
	if err == nil {
		InvalidateSubscriptionPlanCache(id)
	}
	return err
}

type AdminSubscriptionRecord struct {
	UserSubscription
	Username        string `json:"username"`
	DisplayName     string `json:"display_name"`
	PlanTitle       string `json:"plan_title"`
	EffectiveStatus string `json:"effective_status"`
}

func ListAdminSubscriptions(keyword, status string, planID, offset, limit int) ([]AdminSubscriptionRecord, int64, error) {
	query := DB.Table("user_subscriptions AS s").
		Joins("LEFT JOIN users AS u ON u.id = s.user_id").
		Joins("LEFT JOIN subscription_plans AS p ON p.id = s.plan_id")
	keyword = strings.TrimSpace(keyword)
	if keyword != "" {
		pattern := "%" + keyword + "%"
		userID, _ := strconv.Atoi(keyword)
		query = query.Where("(u.username LIKE ? OR u.display_name LIKE ? OR p.title LIKE ? OR s.user_id = ?)", pattern, pattern, pattern, userID)
	}
	if planID > 0 {
		query = query.Where("s.plan_id = ?", planID)
	}
	now := GetDBTimestamp()
	switch status {
	case "active":
		query = query.Where("s.status = ? AND s.end_time > ?", "active", now)
	case "expired":
		query = query.Where("(s.status = ? OR (s.status = ? AND s.end_time <= ?))", "expired", "active", now)
	case "cancelled":
		query = query.Where("s.status = ?", "cancelled")
	}
	var total int64
	if err := query.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	rows := make([]AdminSubscriptionRecord, 0)
	err := query.Select("s.*, COALESCE(u.username, '') AS username, COALESCE(u.display_name, '') AS display_name, COALESCE(p.title, '') AS plan_title").
		Order("s.id DESC").Offset(offset).Limit(limit).Scan(&rows).Error
	for i := range rows {
		rows[i].EffectiveStatus = rows[i].Status
		if rows[i].Status == "active" && rows[i].EndTime <= now {
			rows[i].EffectiveStatus = "expired"
		}
	}
	return rows, total, err
}
