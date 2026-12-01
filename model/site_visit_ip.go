package model

import (
	"context"
	"net"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// Each UTC day has at most one counter per account and source address.
type SiteVisitIP struct {
	UserID int    `gorm:"primaryKey;autoIncrement:false"`
	IP     string `gorm:"column:ip;primaryKey;type:varchar(45)"`
	Day    int64  `gorm:"primaryKey;autoIncrement:false"`
	Visits int64
}

func RecordSiteVisit(ctx context.Context, userID int, ip net.IP, now int64) error {
	day := now / 86400
	return DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("user_id = ? AND day <= ?", userID, day-30).Delete(&SiteVisitIP{}).Error; err != nil {
			return err
		}
		return tx.Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "user_id"}, {Name: "ip"}, {Name: "day"}},
			DoUpdates: clause.Assignments(map[string]any{"visits": gorm.Expr("? + 1", clause.Column{Table: clause.CurrentTable, Name: "visits"})}),
		}).Create(&SiteVisitIP{UserID: userID, IP: ip.String(), Day: day, Visits: 1}).Error
	})
}
