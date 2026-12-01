package model

import (
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// Kept independently of audit logs so log retention/deletion cannot resend mail.
type SecurityAuditNotification struct {
	DedupKey   string `gorm:"type:varchar(64);primaryKey"`
	LeaseOwner string `gorm:"type:varchar(64)"`
	LeaseUntil int64
	SentAt     int64
	EventID    int64
	CreatedAt  int64
}

func ClaimSecurityAuditNotifications(keys []string, owner string) ([]string, error) {
	now := time.Now().Unix()
	var claimed []string
	err := DB.Transaction(func(tx *gorm.DB) error {
		for _, key := range keys {
			row := SecurityAuditNotification{DedupKey: key, CreatedAt: now}
			if err := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&row).Error; err != nil {
				return err
			}
			result := tx.Model(&SecurityAuditNotification{}).
				Where("dedup_key = ? AND sent_at = ? AND lease_until <= ?", key, 0, now).
				Updates(map[string]any{"lease_owner": owner, "lease_until": now + 300})
			if result.Error != nil {
				return result.Error
			}
			if result.RowsAffected == 1 {
				claimed = append(claimed, key)
			}
		}
		return nil
	})
	return claimed, err
}

func FinishSecurityAuditNotifications(keys []string, owner string, eventID int64, sent bool) error {
	return DB.Transaction(func(tx *gorm.DB) error {
		values := map[string]any{"lease_owner": "", "lease_until": 0}
		if sent {
			values["sent_at"], values["event_id"] = time.Now().Unix(), eventID
		}
		if err := tx.Model(&SecurityAuditNotification{}).
			Where("dedup_key IN ? AND lease_owner = ?", keys, owner).Updates(values).Error; err != nil {
			return err
		}
		if sent {
			return tx.Model(&SecurityAuditEvent{}).Where("id = ?", eventID).Update("email_sent", true).Error
		}
		return nil
	})
}
