package model

import (
	"github.com/QuantumNous/new-api/common"
	"github.com/shopspring/decimal"
	"gorm.io/gorm"
)

type CompensationReceipt struct {
	ID        int    `json:"id"`
	BatchID   string `json:"batch_id" gorm:"type:varchar(64);uniqueIndex:idx_compensation_receipt,priority:1"`
	UserID    int    `json:"user_id" gorm:"uniqueIndex:idx_compensation_receipt,priority:2"`
	Quota     int    `json:"quota"`
	CreatedAt int64  `json:"created_at" gorm:"index"`
}

func GrantCompensationCredits(userID, role, quota int, batchID string) error {
	if quota <= 0 || quota > common.MaxWalletQuota {
		return ErrInvalidUserQuotaAdjustment
	}
	err := DB.Transaction(func(tx *gorm.DB) error {
		var user User
		if err := lockForUpdate(tx).First(&user, userID).Error; err != nil {
			return err
		}
		if role < common.RoleAdminUser || (role != common.RoleRootUser && role <= user.Role) {
			return ErrUserQuotaPermission
		}
		if user.Status != common.UserStatusEnabled {
			return ErrInvalidUserQuotaAdjustment
		}
		var existing CompensationReceipt
		err := tx.Where("batch_id = ? AND user_id = ?", batchID, userID).First(&existing).Error
		if err == nil {
			return ErrInvalidUserQuotaAdjustment
		}
		if err != gorm.ErrRecordNotFound {
			return err
		}
		after, err := common.WalletQuotaFromDecimalStrict(decimal.NewFromInt(int64(user.Quota)).Add(decimal.NewFromInt(int64(quota))))
		if err != nil {
			return err
		}
		if err = tx.Model(&user).Update("quota", after).Error; err != nil {
			return err
		}
		return tx.Create(&CompensationReceipt{BatchID: batchID, UserID: userID, Quota: quota, CreatedAt: common.GetTimestamp()}).Error
	})
	if err != nil {
		return err
	}
	if err = cacheIncrUserQuota(userID, int64(quota)); err != nil {
		common.SysError("compensation cache sync: " + err.Error())
	}
	common.NotifyConsoleUser(userID, common.ConsoleCompensation, common.ConsoleBalance)
	return nil
}

func RecentCompensationReceipts(userID int) ([]CompensationReceipt, error) {
	rows := []CompensationReceipt{}
	err := DB.Where("user_id = ? AND created_at >= ?", userID, common.GetTimestamp()-7*86400).Order("id DESC").Limit(20).Find(&rows).Error
	return rows, err
}
