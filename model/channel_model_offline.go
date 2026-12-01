package model

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"sort"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

var ErrChannelModelInventoryChanged = errors.New("channel model inventory changed")
var ErrChannelModelSelectionInvalid = errors.New("invalid channel model selection")

// This projection deliberately excludes credentials and forwarding settings.
type ChannelModelInventoryChannel struct {
	Id          int     `json:"id"`
	Name        string  `json:"name"`
	Type        int     `json:"type"`
	Status      int     `json:"status"`
	Priority    int     `json:"priority"`
	Models      string  `json:"models"`
	Group       string  `json:"group"`
	Tag         *string `json:"tag"`
	TestModel   *string `json:"-" gorm:"column:test_model"`
	CreatedTime int64   `json:"-"`
}

type ChannelModelInventory struct {
	Revision string                         `json:"revision"`
	Channels []ChannelModelInventoryChannel `json:"channels"`
}

type ChannelModelOfflineResult struct {
	ChannelIDs    []int `json:"channel_ids"`
	RemovedCount  int   `json:"removed_count"`
	EmptyChannels int   `json:"empty_channels"`
	OperationID   int   `json:"operation_id"`
}

type ChannelModelOfflineOptions struct {
	BlockSync      bool
	ActorID        int
	ImpactRevision string
}

func readChannelModelInventory(tx *gorm.DB, lock bool) (ChannelModelInventory, error) {
	result := ChannelModelInventory{Channels: []ChannelModelInventoryChannel{}}
	query := tx.Model(&Channel{}).Select([]string{"id", "name", "type", "status", "priority", "models", "group", "tag", "test_model", "created_time"}).Order("id ASC")
	if lock {
		query = lockForUpdate(query)
	}
	if err := query.Find(&result.Channels).Error; err != nil {
		return result, err
	}
	raw, err := common.Marshal(result.Channels)
	if err != nil {
		return result, err
	}
	hash := sha256.Sum256(raw)
	result.Revision = hex.EncodeToString(hash[:])
	return result, nil
}

func GetChannelModelInventory(ctx context.Context) (ChannelModelInventory, error) {
	return readChannelModelInventory(DB.WithContext(ctx), false)
}

// Removing models and their routing abilities is one transaction. A stale
// preview must be refreshed instead of silently affecting unseen channels.
func OfflineChannelModels(ctx context.Context, names []string, revision string, options ...ChannelModelOfflineOptions) (ChannelModelOfflineResult, error) {
	result := ChannelModelOfflineResult{ChannelIDs: []int{}}
	policy := ChannelModelOfflineOptions{BlockSync: true}
	if len(options) > 0 {
		policy = options[0]
	}
	if len(names) == 0 || len(names) > 1000 || len(revision) != 64 {
		return result, ErrChannelModelSelectionInvalid
	}
	selected := make(map[string]struct{}, len(names))
	for _, name := range names {
		if name == "" || len(name) > 1024 || strings.TrimSpace(name) != name || strings.ContainsAny(name, ",\r\n\x00") {
			return result, ErrChannelModelSelectionInvalid
		}
		selected[name] = struct{}{}
	}
	err := DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := lockChannelModelMaintenance(tx); err != nil {
			return err
		}
		payload := ChannelModelOperationPayload{Models: []string{}, Channels: []ChannelModelRemovedState{}}
		for name := range selected {
			payload.Models = append(payload.Models, name)
		}
		sort.Strings(payload.Models)
		inventory, err := readChannelModelInventory(tx, true)
		if err != nil {
			return err
		}
		if inventory.Revision != revision {
			return ErrChannelModelInventoryChanged
		}
		if policy.ImpactRevision != "" {
			state, err := readChannelModelState(tx, true)
			if err != nil {
				return err
			}
			preview, err := buildChannelModelOfflinePreview(state, payload.Models)
			if err != nil {
				return err
			}
			if preview.Revision != policy.ImpactRevision {
				return ErrChannelModelInventoryChanged
			}
		}
		found := make(map[string]bool, len(selected))
		var abilities []Ability
		if err := lockForUpdate(tx).Find(&abilities).Error; err != nil {
			return err
		}
		removedAbilities := []Ability{}
		for _, ability := range abilities {
			if _, matches := selected[strings.TrimSpace(ability.Model)]; matches {
				removedAbilities = append(removedAbilities, ability)
			}
		}
		for _, channel := range inventory.Channels {
			remaining := make([]string, 0)
			removed := make(map[string]struct{})
			for _, raw := range strings.Split(channel.Models, ",") {
				name := strings.TrimSpace(raw)
				if name == "" {
					continue
				}
				if _, ok := selected[name]; ok {
					found[name] = true
					removed[raw] = struct{}{}
					removed[name] = struct{}{}
					continue
				}
				remaining = append(remaining, raw)
			}
			if len(removed) == 0 {
				continue
			}
			updates := map[string]any{"models": strings.Join(remaining, ",")}
			snapshot := ChannelModelRemovedState{ChannelID: channel.Id, Name: channel.Name, CreatedTime: channel.CreatedTime, Status: channel.Status, AfterModels: strings.Join(remaining, ","), Removed: []string{}, Abilities: []Ability{}}
			for name := range selected {
				if _, ok := removed[name]; ok {
					snapshot.Removed = append(snapshot.Removed, name)
				}
			}
			sort.Strings(snapshot.Removed)
			if channel.TestModel != nil {
				if _, ok := selected[strings.TrimSpace(*channel.TestModel)]; ok {
					updates["test_model"] = ""
					snapshot.TestModel = channel.TestModel
				}
			}
			update := tx.Model(&Channel{}).Where("id = ? AND models = ?", channel.Id, channel.Models).Updates(updates)
			if update.Error != nil {
				return update.Error
			}
			if update.RowsAffected != 1 {
				return ErrChannelModelInventoryChanged
			}
			for _, ability := range removedAbilities {
				if ability.ChannelId != channel.Id {
					continue
				}
				if _, matches := removed[strings.TrimSpace(ability.Model)]; matches {
					ability.Model = strings.TrimSpace(ability.Model)
					snapshot.Abilities = append(snapshot.Abilities, ability)
				}
			}
			result.ChannelIDs = append(result.ChannelIDs, channel.Id)
			payload.Channels = append(payload.Channels, snapshot)
			if len(remaining) == 0 {
				result.EmptyChannels++
			}
		}
		if len(found) != len(selected) {
			return ErrChannelModelSelectionInvalid
		}
		// Remove stale routing rows too, even if a channel's model list had
		// already been edited without synchronizing its abilities.
		if err := deleteChannelModelAbilities(tx, removedAbilities); err != nil {
			return err
		}
		result.RemovedCount = len(found)
		encoded, err := common.Marshal(payload)
		if err != nil {
			return err
		}
		operation := ChannelModelOperation{ActorID: policy.ActorID, CreatedAt: common.GetTimestamp(), BlockSync: policy.BlockSync, Payload: ChannelModelSnapshot(encoded)}
		if err := tx.Create(&operation).Error; err != nil {
			return err
		}
		result.OperationID = operation.ID
		if policy.BlockSync {
			for _, name := range payload.Models {
				block := ChannelModelBlock{ID: channelModelBlockID(name), Model: name, OperationID: operation.ID, ActorID: policy.ActorID, CreatedAt: operation.CreatedAt}
				if err := tx.Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "id"}}, DoUpdates: clause.AssignmentColumns([]string{"operation_id", "actor_id", "created_at"})}).Create(&block).Error; err != nil {
					return err
				}
			}
		}
		return nil
	})
	if err != nil {
		return ChannelModelOfflineResult{}, err
	}
	return result, nil
}
