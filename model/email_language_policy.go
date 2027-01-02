package model

import (
	"sync"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

var emailLanguagePolicyUpdateMu sync.Mutex

func SaveEmailLanguagePolicy(policy common.EmailLanguagePolicy) error {
	emailLanguagePolicyUpdateMu.Lock()
	defer emailLanguagePolicyUpdateMu.Unlock()
	var stored string
	err := DB.Transaction(func(tx *gorm.DB) error {
		row := Option{Key: common.EmailLanguagePolicyOptionKey}
		if err := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&row).Error; err != nil {
			return err
		}
		if err := lockForUpdate(tx).First(&row, &Option{Key: row.Key}).Error; err != nil {
			return err
		}
		previous := common.DefaultEmailLanguagePolicy()
		if row.Value != "" {
			if err := common.UnmarshalJsonStr(row.Value, &previous); err != nil {
				return common.NewMessage("Email language policy settings are invalid")
			}
			if err := common.ValidateEmailLanguagePolicy(previous); err != nil {
				return err
			}
		}
		if policy.Revision != previous.Revision {
			return common.NewMessage("Email language policy changed. Reload and try again.")
		}
		if err := common.ValidateEmailLanguagePolicy(policy); err != nil {
			return err
		}
		policy.Revision++
		data, err := common.Marshal(policy)
		if err != nil {
			return err
		}
		stored = string(data)
		return tx.Model(&row).Update("value", stored).Error
	})
	if err != nil {
		return err
	}
	if err := updateOptionMap(common.EmailLanguagePolicyOptionKey, stored); err != nil {
		return err
	}
	BumpSyncTopic(SyncTopicOptions)
	return nil
}
