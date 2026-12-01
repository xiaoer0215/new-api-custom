package model

import (
	"context"
	"crypto/sha256"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// Per-channel state survives channel edits, routing repairs and upstream sync.
type ChannelModelReview struct {
	ID          string `json:"-" gorm:"type:varchar(64);primaryKey"`
	ChannelID   int    `json:"channel_id" gorm:"index"`
	Model       string `json:"model" gorm:"type:varchar(255)"`
	State       string `json:"state" gorm:"type:varchar(16)"`
	ActorID     int    `json:"actor_id"`
	UpdatedAt   int64  `json:"updated_at" gorm:"autoUpdateTime:false"`
	FetchedAt   int64  `json:"-"`
	VerifiedAt  int64  `json:"-"`
	Fingerprint string `json:"-" gorm:"type:varchar(64)"`
}

type ChannelModelReviewPair struct {
	ChannelID int    `json:"channel_id"`
	Model     string `json:"model"`
}

type ChannelModelReviewTarget struct {
	ChannelModelReviewPair
	ChannelName string `json:"channel_name"`
}

func channelModelReviewID(channelID int, name string) string {
	return fmt.Sprintf("%x", sha256.Sum256([]byte(fmt.Sprintf("%d:%s", channelID, name))))
}

func channelModelReviewFingerprint(channel *Channel) string {
	// Bind upstream verification to the actual routing configuration, never expose keys.
	data, _ := common.Marshal([]any{channel.Type, channel.Key, channel.BaseURL, channel.ModelMapping, channel.Setting, channel.OtherSettings, channel.ParamOverride, channel.HeaderOverride})
	return fmt.Sprintf("%x", sha256.Sum256(data))
}

func GetChannelModelReviews(ctx context.Context, channelID int) ([]ChannelModelReview, error) {
	items := []ChannelModelReview{}
	err := DB.WithContext(ctx).Where("channel_id = ?", channelID).Find(&items).Error
	return items, err
}

func filterReviewedChannelModels(tx *gorm.DB, channelID int, names []string, deletedOnly bool) ([]string, error) {
	if !tx.Migrator().HasTable(&ChannelModelReview{}) {
		return names, nil
	}
	var items []ChannelModelReview
	query := tx.Where("channel_id = ?", channelID)
	if deletedOnly {
		query = query.Where("state = ?", "deleted")
	}
	if err := query.Find(&items).Error; err != nil {
		return nil, err
	}
	blocked := map[string]bool{}
	for _, item := range items {
		blocked[item.Model] = true
	}
	allowed := make([]string, 0, len(names))
	for _, name := range names {
		if !blocked[strings.TrimSpace(name)] {
			allowed = append(allowed, name)
		}
	}
	return allowed, nil
}

// A successful fetch alone never unlocks a deleted model. A later successful
// probe against the same configuration grants a short-lived re-add receipt.
func RecordChannelModelReviewFetch(ctx context.Context, channel *Channel, names []string, started int64) error {
	if len(names) == 0 {
		return nil
	}
	return DB.WithContext(ctx).Model(&ChannelModelReview{}).
		Where("channel_id = ? AND state = ? AND model IN ? AND updated_at < ?", channel.Id, "deleted", names, started).
		Updates(map[string]any{"fetched_at": time.Now().UnixMilli(), "verified_at": 0, "fingerprint": channelModelReviewFingerprint(channel)}).Error
}

func RecordChannelModelReviewProbe(ctx context.Context, channel *Channel, name string, started int64, success bool) error {
	verified := int64(0)
	if success {
		verified = time.Now().UnixMilli()
	}
	return DB.WithContext(ctx).Model(&ChannelModelReview{}).
		Where("channel_id = ? AND model = ? AND state = ? AND fingerprint = ? AND fetched_at > ? AND fetched_at <= ? AND updated_at < ?", channel.Id, name, "deleted", channelModelReviewFingerprint(channel), time.Now().Add(-30*time.Minute).UnixMilli(), started, started).
		Update("verified_at", verified).Error
}

func acceptVerifiedChannelModelAdditions(tx *gorm.DB, channel *Channel) error {
	if !tx.Migrator().HasTable(&ChannelModelReview{}) {
		return nil
	}
	var items []ChannelModelReview
	if err := lockForUpdate(tx).Where("channel_id = ? AND state = ?", channel.Id, "deleted").Find(&items).Error; err != nil {
		return err
	}
	for _, item := range items {
		if !slices.Contains(channel.GetModels(), item.Model) {
			continue
		}
		if item.VerifiedAt <= item.FetchedAt || item.VerifiedAt < time.Now().Add(-30*time.Minute).UnixMilli() || item.Fingerprint != channelModelReviewFingerprint(channel) {
			return fmt.Errorf("Deleted models must be fetched from upstream and pass a test before being added again: %s", item.Model)
		}
		if err := tx.Delete(&item).Error; err != nil {
			return err
		}
	}
	return nil
}

func rejectUnverifiedDeletedModels(tx *gorm.DB, channel *Channel) error {
	if !tx.Migrator().HasTable(&ChannelModelReview{}) {
		return nil
	}
	var items []ChannelModelReview
	if err := tx.Where("channel_id = ? AND state = ?", channel.Id, "deleted").Find(&items).Error; err != nil {
		return err
	}
	for _, item := range items {
		if slices.Contains(channel.GetModels(), item.Model) && (item.VerifiedAt <= item.FetchedAt || item.VerifiedAt < time.Now().Add(-30*time.Minute).UnixMilli() || item.Fingerprint != channelModelReviewFingerprint(channel)) {
			return fmt.Errorf("Deleted models must be fetched from upstream and pass a test before being added again: %s", item.Model)
		}
	}
	return nil
}

func applyChannelModelReviewAbilities(tx *gorm.DB, channelID int) error {
	if !tx.Migrator().HasTable(&ChannelModelReview{}) {
		return nil
	}
	var items []ChannelModelReview
	if err := tx.Where("channel_id = ? AND state IN ?", channelID, []string{"offline", "deleted"}).Find(&items).Error; err != nil {
		return err
	}
	for _, item := range items {
		if err := tx.Model(&Ability{}).Where("channel_id = ? AND model = ?", channelID, item.Model).Update("enabled", false).Error; err != nil {
			return err
		}
	}
	return nil
}

func ApplyChannelModelReview(ctx context.Context, pairs []ChannelModelReviewPair, action string, actorID int) error {
	if len(pairs) == 0 || len(pairs) > 2000 || (action != "offline" && action != "delete" && action != "restore") {
		return ErrChannelModelSelectionInvalid
	}
	return DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := lockChannelModelMaintenance(tx); err != nil {
			return err
		}
		// Lock channels in a stable order, and validate the whole operation first.
		slices.SortFunc(pairs, func(a, b ChannelModelReviewPair) int {
			if a.ChannelID < b.ChannelID {
				return -1
			}
			if a.ChannelID > b.ChannelID {
				return 1
			}
			return strings.Compare(a.Model, b.Model)
		})
		channels := map[int]*Channel{}
		batchChannelID := 0
		for _, pair := range pairs {
			if pair.ChannelID <= 0 || pair.Model == "" || len(pair.Model) > 255 || strings.ContainsAny(pair.Model, ",\r\n\x00") {
				return ErrChannelModelSelectionInvalid
			}
			if batchChannelID == 0 {
				batchChannelID = pair.ChannelID
			} else if batchChannelID != pair.ChannelID {
				return fmt.Errorf("model review batches must target one channel")
			}
			channel := channels[pair.ChannelID]
			if channel == nil {
				channel = &Channel{}
				if err := lockForUpdate(tx).First(channel, pair.ChannelID).Error; err != nil {
					return err
				}
				channels[pair.ChannelID] = channel
			}
			if !slices.Contains(channel.GetModels(), pair.Model) {
				return ErrChannelModelInventoryChanged
			}
		}
		for _, pair := range pairs {
			id := channelModelReviewID(pair.ChannelID, pair.Model)
			if action == "restore" {
				if err := tx.Where("id = ? AND state = ?", id, "offline").Delete(&ChannelModelReview{}).Error; err != nil {
					return err
				}
				continue
			}
			state := "offline"
			if action == "delete" {
				state = "deleted"
			}
			item := ChannelModelReview{ID: id, ChannelID: pair.ChannelID, Model: pair.Model, State: state, ActorID: actorID, UpdatedAt: time.Now().UnixMilli()}
			if err := tx.Clauses(clause.OnConflict{UpdateAll: true}).Create(&item).Error; err != nil {
				return err
			}
			if action == "delete" {
				channel := channels[pair.ChannelID]
				names := channel.GetModels()
				names = slices.DeleteFunc(names, func(name string) bool { return name == pair.Model })
				channel.Models = strings.Join(names, ",")
				updates := map[string]any{"models": channel.Models}
				if channel.TestModel != nil && *channel.TestModel == pair.Model {
					updates["test_model"] = ""
					channel.TestModel = common.GetPointer("")
				}
				if err := tx.Model(channel).Updates(updates).Error; err != nil {
					return err
				}
			}
		}
		for _, channel := range channels {
			// Preserve unrelated disabled abilities when rebuilding routing.
			var disabled []Ability
			if err := tx.Where("channel_id = ? AND enabled = ?", channel.Id, false).Find(&disabled).Error; err != nil {
				return err
			}
			if err := channel.UpdateAbilities(tx); err != nil {
				return err
			}
			for _, ability := range disabled {
				if action == "restore" && slices.ContainsFunc(pairs, func(pair ChannelModelReviewPair) bool {
					return pair.ChannelID == channel.Id && pair.Model == ability.Model
				}) {
					continue
				}
				if err := tx.Model(&Ability{}).Where(Ability{ChannelId: channel.Id, Model: ability.Model, Group: ability.Group}).Update("enabled", false).Error; err != nil {
					return err
				}
			}
		}
		return nil
	})
}

func ChannelModelReviewTestEligible(channel *Channel, stat ChannelDynamicPriorityStat, name string) bool {
	return channel != nil && canJoinMainFlowScope(channel.Status, channel.GetPriority(), stat.EffectivePriority, stat.DispatchMode) &&
		!IsChannelMonitorChannelFused(channel.Id) && !IsChannelMonitorBalanceBlocked(channel.Id) && !IsChannelMonitorModelCircuitOpen(channel.Id, name)
}

func IsChannelModelReviewTestEligible(channel *Channel, name string) bool {
	if channel == nil || channel.Status != common.ChannelStatusEnabled || channel.GetPriority() < 0 || IsChannelMonitorChannelFused(channel.Id) || IsChannelMonitorBalanceBlocked(channel.Id) || IsChannelMonitorModelCircuitOpen(channel.Id, name) {
		return false
	}
	for _, stat := range GetChannelDynamicPriorityStatsForRequest("", name) {
		if stat.ChannelId == channel.Id {
			return ChannelModelReviewTestEligible(channel, stat, name)
		}
	}
	return false
}

func GetChannelModelReviewTargets(ctx context.Context) ([]ChannelModelReviewTarget, int, error) {
	stats := GetChannelDynamicPriorityStats()
	byID := map[int]ChannelDynamicPriorityStat{}
	for _, stat := range stats {
		byID[stat.ChannelId] = stat
	}
	var channels []Channel
	if err := DB.WithContext(ctx).Select("id", "name", "status", "priority", "models").Order("id").Find(&channels).Error; err != nil {
		return nil, 0, err
	}
	targets := []ChannelModelReviewTarget{}
	skipped := 0
	for _, channel := range channels {
		stat, ok := byID[channel.Id]
		if !ok || !ChannelModelReviewTestEligible(&channel, stat, "") {
			skipped++
			continue
		}
		names, err := filterReviewedChannelModels(DB.WithContext(ctx), channel.Id, channel.GetModels(), false)
		if err != nil {
			return nil, 0, err
		}
		for _, name := range names {
			if name != "" && ChannelModelReviewTestEligible(&channel, stat, name) {
				targets = append(targets, ChannelModelReviewTarget{ChannelModelReviewPair: ChannelModelReviewPair{ChannelID: channel.Id, Model: name}, ChannelName: channel.Name})
			}
		}
	}
	return targets, skipped, nil
}

func GetChannelModelPublishEligibleChannelIDs(ctx context.Context) ([]int, error) {
	stats := GetChannelDynamicPriorityStats()
	byID := make(map[int]ChannelDynamicPriorityStat, len(stats))
	for _, stat := range stats {
		byID[stat.ChannelId] = stat
	}
	var channels []Channel
	if err := DB.WithContext(ctx).Select("id", "status", "priority").Order("id").Find(&channels).Error; err != nil {
		return nil, err
	}
	ids := make([]int, 0, len(channels))
	for i := range channels {
		stat, ok := byID[channels[i].Id]
		if ok && ChannelModelReviewTestEligible(&channels[i], stat, "") {
			ids = append(ids, channels[i].Id)
		}
	}
	return ids, nil
}
