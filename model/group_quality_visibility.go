package model

import (
	"errors"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// Group quality is private until an administrator explicitly enables it.
func GroupQualityVisibility() (visible, consoleEnabled bool) {
	common.OptionMapRWMutex.RLock()
	raw := common.OptionMap["SidebarModulesAdmin"]
	common.OptionMapRWMutex.RUnlock()
	if strings.TrimSpace(raw) == "" {
		return false, true
	}
	var sidebar struct {
		Console struct {
			Enabled *bool `json:"enabled"`
			Quality bool  `json:"group_quality"`
		} `json:"console"`
	}
	if common.UnmarshalJsonStr(raw, &sidebar) != nil {
		return false, false
	}
	return sidebar.Console.Quality,
		sidebar.Console.Enabled == nil || *sidebar.Console.Enabled
}

// A channel operator can change this single flag only. Keep unrelated sidebar
// preferences and the probe schedule intact, including any outstanding leases.
func SetGroupQualityVisibility(visible bool) error {
	const key = "SidebarModulesAdmin"
	var raw string
	err := DB.Transaction(func(tx *gorm.DB) error {
		row := Option{Key: key}
		if err := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&row).Error; err != nil {
			return err
		}
		if err := lockForUpdate(tx).First(&row, &Option{Key: key}).Error; err != nil {
			return err
		}
		sidebar := make(map[string]any)
		if strings.TrimSpace(row.Value) != "" {
			if err := common.UnmarshalJsonStr(row.Value, &sidebar); err != nil {
				return err
			}
			if sidebar == nil {
				return errors.New("invalid sidebar settings")
			}
		}
		console, ok := sidebar["console"].(map[string]any)
		if !ok {
			if _, exists := sidebar["console"]; exists {
				return errors.New("invalid console settings")
			}
			console = make(map[string]any)
			sidebar["console"] = console
		}
		console["group_quality"] = visible
		encoded, err := common.Marshal(sidebar)
		if err != nil {
			return err
		}
		raw = string(encoded)
		return tx.Model(&row).Update("value", raw).Error
	})
	if err != nil {
		return err
	}
	BumpSyncTopic(SyncTopicOptions)
	return updateOptionMap(key, raw)
}
