package model

import (
	"errors"
	"strconv"
	"time"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
)

type AffiliateDailyCommission struct {
	Date  string `json:"date"`
	Quota int64  `json:"quota"`
}

// UTC boundaries match the stored Unix timestamps and avoid dialect-specific
// date functions. Aggregates include all records, independent of pagination.
func fillAffiliateActivity(summary *AffiliateSummary, userID int) error {
	now := time.Now().UTC()
	monthStart := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC)
	if err := DB.Model(&AffiliateCommissionRecord{}).Where("inviter_id = ? AND created_at >= ?", userID, monthStart.Unix()).
		Select("COALESCE(SUM(commission_quota - reversed_quota), 0)").Scan(&summary.MonthCommissionQuota).Error; err != nil {
		return err
	}
	if err := DB.Model(&User{}).Where("inviter_id = ?", userID).
		Where(`(affiliate_unbound_at > 0 AND affiliate_paid_count_at_unbind > 0)
			OR (affiliate_unbound_at = 0 AND EXISTS (
				SELECT 1 FROM top_ups WHERE top_ups.user_id = users.id AND top_ups.status = ?
				AND top_ups.money > 0 AND top_ups.payment_method <> ?
			))`, common.TopUpStatusSuccess, PaymentMethodBalance).
		Count(&summary.PaidInvitees).Error; err != nil {
		return err
	}
	start := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC).AddDate(0, 0, -29)
	var rows []struct {
		CreatedAt       int64
		CommissionQuota int64
	}
	if err := DB.Model(&AffiliateCommissionRecord{}).Select("created_at, commission_quota - reversed_quota AS commission_quota").
		Where("inviter_id = ? AND created_at >= ? AND created_at < ?", userID, start.Unix(), start.AddDate(0, 0, 30).Unix()).Find(&rows).Error; err != nil {
		return err
	}
	totals := make(map[string]int64)
	for _, row := range rows {
		totals[time.Unix(row.CreatedAt, 0).UTC().Format("2006-01-02")] += row.CommissionQuota
	}
	summary.DailyCommissions = make([]AffiliateDailyCommission, 30)
	for i := range summary.DailyCommissions {
		key := start.AddDate(0, 0, i).Format("2006-01-02")
		summary.DailyCommissions[i] = AffiliateDailyCommission{Date: key, Quota: totals[key]}
	}
	return nil
}

type AffiliateRecordFilter struct {
	Month string
	Kind  string
}

func (filter AffiliateRecordFilter) Apply(tx *gorm.DB) (*gorm.DB, error) {
	if filter.Month != "" {
		start, err := time.Parse("2006-01", filter.Month)
		if err != nil {
			return nil, errors.New("invalid commission month")
		}
		tx = tx.Where("created_at >= ? AND created_at < ?", start.Unix(), start.AddDate(0, 1, 0).Unix())
	}
	switch filter.Kind {
	case "":
	case "first", "repeat":
		tx = tx.Where("commission_kind = ?", filter.Kind)
	case "legacy":
		tx = tx.Where("commission_kind IS NULL OR commission_kind = ''")
	default:
		return nil, errors.New("invalid commission kind")
	}
	return tx, nil
}

func affiliateInviteeSearch(tx *gorm.DB, keyword string) *gorm.DB {
	if keyword == "" {
		return tx
	}
	// Usernames are searched server-side; the response still uses the existing
	// masking policy. IDs are exact to avoid database-specific integer casts.
	if id, err := strconv.Atoi(keyword); err == nil {
		return tx.Where("invitee.id = ?", id)
	}
	pattern := "%" + keyword + "%"
	return tx.Where("invitee.username LIKE ? OR invitee.display_name LIKE ?", pattern, pattern)
}
