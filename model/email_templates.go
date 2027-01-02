package model

import (
	"sync"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

var emailTemplateUpdateMu sync.Mutex

func SaveEmailTemplates(config common.EmailTemplateConfig) error {
	emailTemplateUpdateMu.Lock()
	defer emailTemplateUpdateMu.Unlock()
	var stored string
	err := DB.Transaction(func(tx *gorm.DB) error {
		row := Option{Key: common.EmailTemplateOptionKey}
		if err := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&row).Error; err != nil {
			return err
		}
		if err := lockForUpdate(tx).First(&row, &Option{Key: row.Key}).Error; err != nil {
			return err
		}
		previous := common.EmailTemplateConfig{}
		if row.Value != "" {
			if err := common.UnmarshalJsonStr(row.Value, &previous); err != nil || previous.Templates == nil {
				return common.NewMessage("Email template settings are invalid")
			}
		}
		config.PreserveWalletTemplates(previous)
		if err := common.PrepareEmailTemplateConfig(&config, previous.Revision); err != nil {
			return err
		}
		data, err := common.Marshal(config)
		if err != nil {
			return err
		}
		stored = string(data)
		return tx.Model(&row).Update("value", stored).Error
	})
	if err != nil {
		return err
	}
	if err := updateOptionMap(common.EmailTemplateOptionKey, stored); err != nil {
		return err
	}
	BumpSyncTopic(SyncTopicOptions)
	return nil
}
