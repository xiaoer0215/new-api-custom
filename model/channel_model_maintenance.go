package model

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"gorm.io/gorm/schema"
)

var ErrChannelModelOperationRestored = errors.New("channel model operation already restored")
var ErrChannelModelRestoreBlocked = errors.New("models blocked by a later operation")

type ChannelModelMaintenanceLock struct {
	ID      int `gorm:"primaryKey;autoIncrement:false"`
	Version int64
}

type ChannelModelBlock struct {
	ID          string `gorm:"primaryKey;size:64" json:"id"`
	Model       string `gorm:"type:text" json:"model"`
	OperationID int    `gorm:"index" json:"operation_id"`
	ActorID     int    `json:"actor_id"`
	CreatedAt   int64  `json:"created_at"`
}

type ChannelModelOperation struct {
	ID         int                  `json:"id"`
	ActorID    int                  `json:"actor_id"`
	CreatedAt  int64                `gorm:"index" json:"created_at"`
	BlockSync  bool                 `json:"block_sync"`
	Payload    ChannelModelSnapshot `json:"-"`
	RestoredAt int64                `json:"restored_at"`
	RestoredBy int                  `json:"restored_by"`
}

// Large removals can exceed MySQL TEXT's 64 KiB limit. Other supported
// databases use their unbounded TEXT representation.
type ChannelModelSnapshot string

func (ChannelModelSnapshot) GormDataType() string { return "string" }
func (ChannelModelSnapshot) GormDBDataType(db *gorm.DB, _ *schema.Field) string {
	if db.Dialector.Name() == "mysql" {
		return "LONGTEXT"
	}
	return "TEXT"
}

type ChannelModelRemovedState struct {
	ChannelID   int       `json:"channel_id"`
	Name        string    `json:"name"`
	CreatedTime int64     `json:"created_time"`
	Status      int       `json:"status"`
	Removed     []string  `json:"removed"`
	AfterModels string    `json:"after_models"`
	TestModel   *string   `json:"test_model,omitempty"`
	Abilities   []Ability `json:"abilities"`
}

type ChannelModelOperationPayload struct {
	Models   []string                   `json:"models"`
	Channels []ChannelModelRemovedState `json:"channels"`
}

type ChannelModelOperationView struct {
	ChannelModelOperation
	Models   []string                     `json:"models"`
	Channels []ChannelModelHistoryChannel `json:"channels"`
}

type ChannelModelHistoryChannel struct {
	ChannelID int      `json:"channel_id"`
	Name      string   `json:"name"`
	Removed   []string `json:"removed"`
}

type ChannelModelHistoryPage struct {
	Items []ChannelModelOperationView `json:"items"`
	Total int64                       `json:"total"`
}

type ChannelModelRestoreResult struct {
	RestoredModels    int   `json:"restored_models"`
	ChannelIDs        []int `json:"channel_ids"`
	SkippedChannelIDs []int `json:"skipped_channel_ids"`
}

// All offlining, undo and sync writes take the same database guard. The update
// obtains a write lock on SQLite too, where SELECT FOR UPDATE is unsupported.
func lockChannelModelMaintenance(tx *gorm.DB) error {
	if err := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&ChannelModelMaintenanceLock{ID: 1}).Error; err != nil {
		return err
	}
	return tx.Model(&ChannelModelMaintenanceLock{}).Where("id = ?", 1).UpdateColumn("version", gorm.Expr("version + ?", 1)).Error
}

func channelModelBlockID(name string) string {
	hash := sha256.Sum256([]byte(name))
	return hex.EncodeToString(hash[:])
}

func GetChannelModelBlocks(ctx context.Context) ([]ChannelModelBlock, error) {
	items := []ChannelModelBlock{}
	err := DB.WithContext(ctx).Order("created_at DESC, id ASC").Find(&items).Error
	return items, err
}

func filterBlockedChannelModels(tx *gorm.DB, names []string) ([]string, error) {
	var blocks []ChannelModelBlock
	if err := tx.Find(&blocks).Error; err != nil {
		return nil, err
	}
	blocked := make(map[string]bool, len(blocks))
	for _, item := range blocks {
		blocked[item.Model] = true
	}
	result := make([]string, 0, len(names))
	for _, name := range names {
		if !blocked[strings.TrimSpace(name)] {
			result = append(result, name)
		}
	}
	return result, nil
}

func FilterSyncChannelModels(ctx context.Context, names []string) ([]string, error) {
	return filterBlockedChannelModels(DB.WithContext(ctx), names)
}

// Persist sync results and routing together; never rebuild routing later from
// the stale channel object. Concurrent administrative edits cause a retryable
// conflict rather than getting overwritten.
func PersistChannelModelSync(channel *Channel, expectedModels string, settings *string) (bool, error) {
	changed := false
	actual := ""
	actualSettings := channel.OtherSettings
	err := DB.Transaction(func(tx *gorm.DB) error {
		if err := lockChannelModelMaintenance(tx); err != nil {
			return err
		}
		var current Channel
		if err := lockForUpdate(tx).Omit("key").First(&current, channel.Id).Error; err != nil {
			return err
		}
		if current.Models != expectedModels {
			return ErrChannelModelInventoryChanged
		}
		allowed, err := filterBlockedChannelModels(tx, channel.GetModels())
		if err != nil {
			return err
		}
		allowed, err = filterReviewedChannelModels(tx, current.Id, allowed, true)
		if err != nil {
			return err
		}
		// The list blocks additions by sync. Models explicitly re-added by an
		// administrator must not disappear during an unrelated sync/check.
		accepted := make(map[string]bool, len(allowed))
		for _, name := range allowed {
			accepted[strings.TrimSpace(name)] = true
		}
		for _, name := range current.GetModels() {
			accepted[strings.TrimSpace(name)] = true
		}
		next := []string{}
		for _, name := range channel.GetModels() {
			if accepted[strings.TrimSpace(name)] {
				next = append(next, name)
			}
		}
		actual = strings.Join(next, ",")
		changed = current.Models != actual
		updates := map[string]any{}
		if changed {
			updates["models"] = actual
		}
		if settings != nil {
			var incoming dto.ChannelOtherSettings
			if err := common.UnmarshalJsonStr(*settings, &incoming); err != nil {
				return err
			}
			merged := current.GetOtherSettings()
			merged.UpstreamModelUpdateLastCheckTime = incoming.UpstreamModelUpdateLastCheckTime
			merged.UpstreamModelUpdateLastRemovedModels = incoming.UpstreamModelUpdateLastRemovedModels
			merged.UpstreamModelUpdateIgnoredModels = incoming.UpstreamModelUpdateIgnoredModels
			merged.UpstreamModelUpdateLastDetectedModels, err = filterBlockedChannelModels(tx, incoming.UpstreamModelUpdateLastDetectedModels)
			if err != nil {
				return err
			}
			encoded, err := common.Marshal(merged)
			if err != nil {
				return err
			}
			updates["settings"] = string(encoded)
			actualSettings = string(encoded)
		}
		if len(updates) > 0 {
			if err := tx.Model(&Channel{}).Where("id = ?", channel.Id).Updates(updates).Error; err != nil {
				return err
			}
		}
		if changed {
			var disabled []Ability
			if err := tx.Where("channel_id = ? AND enabled = ?", current.Id, false).Find(&disabled).Error; err != nil {
				return err
			}
			current.Models = actual
			if err := current.UpdateAbilities(tx); err != nil {
				return err
			}
			for _, previous := range disabled {
				if err := tx.Model(&Ability{}).Where(Ability{ChannelId: current.Id, Model: previous.Model, Group: previous.Group}).Update("enabled", false).Error; err != nil {
					return err
				}
			}
		}
		return nil
	})
	if err == nil {
		if changed || channel.OtherSettings != actualSettings {
			BumpSyncTopic(SyncTopicChannels)
		}
		channel.Models = actual
		channel.OtherSettings = actualSettings
	}
	return changed, err
}

func GetChannelModelHistory(ctx context.Context, page, limit int) (ChannelModelHistoryPage, error) {
	result := ChannelModelHistoryPage{Items: []ChannelModelOperationView{}}
	if page < 1 || limit < 1 || limit > 50 {
		return result, ErrChannelModelSelectionInvalid
	}
	query := DB.WithContext(ctx).Model(&ChannelModelOperation{})
	if err := query.Count(&result.Total).Error; err != nil {
		return result, err
	}
	var operations []ChannelModelOperation
	if err := query.Order("id DESC").Offset((page - 1) * limit).Limit(limit).Find(&operations).Error; err != nil {
		return result, err
	}
	for _, operation := range operations {
		var payload ChannelModelOperationPayload
		if err := common.UnmarshalJsonStr(string(operation.Payload), &payload); err != nil {
			return result, err
		}
		channels := make([]ChannelModelHistoryChannel, 0, len(payload.Channels))
		for _, channel := range payload.Channels {
			channels = append(channels, ChannelModelHistoryChannel{ChannelID: channel.ChannelID, Name: channel.Name, Removed: channel.Removed})
		}
		result.Items = append(result.Items, ChannelModelOperationView{ChannelModelOperation: operation, Models: payload.Models, Channels: channels})
	}
	return result, nil
}

func PermanentlyBlockChannelModelOperation(ctx context.Context, operationID, actorID int) error {
	if operationID <= 0 || actorID <= 0 {
		return ErrChannelModelSelectionInvalid
	}
	return DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := lockChannelModelMaintenance(tx); err != nil {
			return err
		}
		var operation ChannelModelOperation
		if err := lockForUpdate(tx).First(&operation, operationID).Error; err != nil {
			return err
		}
		if operation.RestoredAt > 0 {
			return ErrChannelModelOperationRestored
		}
		var payload ChannelModelOperationPayload
		if err := common.UnmarshalJsonStr(string(operation.Payload), &payload); err != nil {
			return err
		}
		if len(payload.Models) == 0 {
			return ErrChannelModelSelectionInvalid
		}
		createdAt := common.GetTimestamp()
		for _, name := range payload.Models {
			block := ChannelModelBlock{ID: channelModelBlockID(name), Model: name, OperationID: operation.ID, ActorID: actorID, CreatedAt: createdAt}
			if err := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&block).Error; err != nil {
				return err
			}
		}
		return tx.Model(&ChannelModelOperation{}).Where("id = ?", operation.ID).Update("block_sync", true).Error
	})
}

func ReleaseChannelModelBlock(ctx context.Context, id string, operationID int) error {
	if len(id) != 64 || operationID <= 0 {
		return ErrChannelModelSelectionInvalid
	}
	return DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := lockChannelModelMaintenance(tx); err != nil {
			return err
		}
		result := tx.Where("id = ? AND operation_id = ?", id, operationID).Delete(&ChannelModelBlock{})
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected != 1 {
			return ErrChannelModelInventoryChanged
		}
		return nil
	})
}

// Undo is additive: only this operation's removed models are restored. Current
// groups, channel settings and routing for models added later are preserved.
func RestoreChannelModelOperation(ctx context.Context, id, actorID int) (ChannelModelRestoreResult, error) {
	result := ChannelModelRestoreResult{ChannelIDs: []int{}, SkippedChannelIDs: []int{}}
	if id <= 0 {
		return result, ErrChannelModelSelectionInvalid
	}
	err := DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := lockChannelModelMaintenance(tx); err != nil {
			return err
		}
		var operation ChannelModelOperation
		if err := lockForUpdate(tx).First(&operation, id).Error; err != nil {
			return err
		}
		if operation.RestoredAt > 0 {
			return ErrChannelModelOperationRestored
		}
		var payload ChannelModelOperationPayload
		if err := common.UnmarshalJsonStr(string(operation.Payload), &payload); err != nil {
			return err
		}
		var blocks []ChannelModelBlock
		if err := tx.Find(&blocks).Error; err != nil {
			return err
		}
		selected := make(map[string]bool, len(payload.Models))
		for _, name := range payload.Models {
			selected[name] = true
		}
		for _, block := range blocks {
			if selected[block.Model] && block.OperationID != operation.ID {
				return ErrChannelModelRestoreBlocked
			}
		}
		for _, snapshot := range payload.Channels {
			var channel Channel
			err := lockForUpdate(tx).Omit("key").First(&channel, snapshot.ChannelID).Error
			if errors.Is(err, gorm.ErrRecordNotFound) || (err == nil && channel.CreatedTime != snapshot.CreatedTime) {
				result.SkippedChannelIDs = append(result.SkippedChannelIDs, snapshot.ChannelID)
				continue
			}
			if err != nil {
				return err
			}
			present := make(map[string]bool)
			next := []string{}
			for _, name := range channel.GetModels() {
				if strings.TrimSpace(name) != "" {
					present[strings.TrimSpace(name)] = true
					next = append(next, name)
				}
			}
			added := []string{}
			for _, name := range snapshot.Removed {
				if !present[name] {
					next = append(next, name)
					added = append(added, name)
					present[name] = true
				}
			}
			if len(added) == 0 {
				continue
			}
			channel.Models = strings.Join(next, ",")
			if err := rejectUnverifiedDeletedModels(tx, &channel); err != nil {
				return err
			}
			updates := map[string]any{"models": channel.Models}
			if snapshot.TestModel != nil && channel.Models == snapshot.AfterModels && (channel.TestModel == nil || *channel.TestModel == "") {
				updates["test_model"] = *snapshot.TestModel
			}
			if err := tx.Model(&Channel{}).Where("id = ?", channel.Id).Updates(updates).Error; err != nil {
				return err
			}
			if err := acceptVerifiedChannelModelAdditions(tx, &channel); err != nil {
				return err
			}
			for _, name := range added {
				for _, group := range channel.GetGroups() {
					if group == "" {
						continue
					}
					enabled := channel.Status == common.ChannelStatusEnabled
					for _, previous := range snapshot.Abilities {
						if previous.Model == name && previous.Group == group && snapshot.Status == common.ChannelStatusEnabled && !previous.Enabled {
							enabled = false
						}
					}
					ability := Ability{ChannelId: channel.Id, Model: name, Group: group, Enabled: enabled, Priority: channel.Priority, Weight: uint(channel.GetWeight()), Tag: channel.Tag}
					if err := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&ability).Error; err != nil {
						return err
					}
				}
			}
			if err := applyChannelModelReviewAbilities(tx, channel.Id); err != nil {
				return err
			}
			result.RestoredModels += len(added)
			result.ChannelIDs = append(result.ChannelIDs, channel.Id)
		}
		if err := tx.Where("operation_id = ?", id).Delete(&ChannelModelBlock{}).Error; err != nil {
			return err
		}
		return tx.Model(&ChannelModelOperation{}).Where("id = ?", id).Updates(map[string]any{"restored_at": common.GetTimestamp(), "restored_by": actorID}).Error
	})
	if err != nil {
		return ChannelModelRestoreResult{}, err
	}
	return result, nil
}
