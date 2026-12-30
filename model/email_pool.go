package model

import (
	"sync"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

var emailPoolUpdateMu sync.Mutex

// SaveEmailPool resolves blank secrets against the locked database row. A
// stale browser must not silently overwrite a newer pool or restore a deleted
// credential, even when the administrators are on different instances.
func SaveEmailPool(cfg common.EmailPoolConfig) error {
	emailPoolUpdateMu.Lock()
	defer emailPoolUpdateMu.Unlock()
	var stored string
	err := DB.Transaction(func(tx *gorm.DB) error {
		row := Option{Key: common.EmailPoolOptionKey}
		if err := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&row).Error; err != nil {
			return err
		}
		if err := lockForUpdate(tx).First(&row, &Option{Key: row.Key}).Error; err != nil {
			return err
		}
		previous, err := common.ParseEmailPool(row.Value)
		if err != nil {
			return err
		}
		if err := cfg.Prepare(previous); err != nil {
			return err
		}
		cfg.Revision++
		data, err := common.Marshal(cfg)
		if err != nil {
			return err
		}
		stored = string(data)
		return tx.Model(&row).Update("value", stored).Error
	})
	if err != nil {
		return err
	}
	if err := updateOptionMap(common.EmailPoolOptionKey, stored); err != nil {
		return err
	}
	BumpSyncTopic(SyncTopicOptions)
	return nil
}
