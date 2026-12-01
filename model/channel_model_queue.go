package model

import (
	"context"
	"sort"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type ChannelModelIssueReview struct {
	ID        string `gorm:"primaryKey;size:64" json:"id"`
	Status    string `gorm:"size:16" json:"status"`
	Note      string `gorm:"type:text" json:"note"`
	ActorID   int    `json:"actor_id"`
	UpdatedAt int64  `json:"updated_at"`
}

type ChannelModelQueueItem struct {
	ChannelModelIssue
	ID       string                  `json:"id"`
	Severity string                  `json:"severity"`
	Review   ChannelModelIssueReview `json:"review"`
}

type ChannelModelQueue struct {
	Items     []ChannelModelQueueItem `json:"items"`
	Pending   int                     `json:"pending"`
	Ignored   int                     `json:"ignored"`
	CheckedAt int64                   `json:"checked_at"`
}

func getChannelModelQueue(tx *gorm.DB) (ChannelModelQueue, error) {
	result := ChannelModelQueue{Items: []ChannelModelQueueItem{}, CheckedAt: common.GetTimestamp()}
	overview, err := getChannelModelOverview(tx)
	if err != nil {
		return result, err
	}
	var reviews []ChannelModelIssueReview
	if err := tx.Find(&reviews).Error; err != nil {
		return result, err
	}
	byID := map[string]ChannelModelIssueReview{}
	for _, review := range reviews {
		byID[review.ID] = review
	}
	for _, issue := range overview.Issues {
		raw, err := common.Marshal(issue)
		if err != nil {
			return result, err
		}
		id := channelModelBlockID(string(raw))
		review, exists := byID[id]
		if !exists {
			review = ChannelModelIssueReview{ID: id, Status: "pending"}
		}
		severity := "warning"
		switch issue.Kind {
		case "no_route", "invalid_mapping", "mapping_cycle", "missing_pricing":
			severity = "high"
		}
		result.Items = append(result.Items, ChannelModelQueueItem{ChannelModelIssue: issue, ID: id, Severity: severity, Review: review})
		if review.Status == "ignored" {
			result.Ignored++
		} else {
			result.Pending++
		}
	}
	sort.SliceStable(result.Items, func(i, j int) bool { return result.Items[i].Severity == "high" && result.Items[j].Severity != "high" })
	return result, nil
}

func GetChannelModelQueue(ctx context.Context) (ChannelModelQueue, error) {
	return getChannelModelQueue(DB.WithContext(ctx))
}

func ReviewChannelModelIssues(ctx context.Context, ids []string, status, note string, actorID int) (int, error) {
	if len(ids) == 0 || len(ids) > 1000 || (status != "pending" && status != "ignored") || len([]rune(note)) > 500 {
		return 0, ErrChannelModelSelectionInvalid
	}
	selected := map[string]bool{}
	for _, id := range ids {
		if len(id) != 64 {
			return 0, ErrChannelModelSelectionInvalid
		}
		selected[id] = true
	}
	err := DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := lockChannelModelMaintenance(tx); err != nil {
			return err
		}
		queue, err := getChannelModelQueue(tx)
		if err != nil {
			return err
		}
		current := map[string]bool{}
		for _, item := range queue.Items {
			current[item.ID] = true
		}
		for id := range selected {
			if !current[id] {
				return ErrChannelModelInventoryChanged
			}
		}
		for id := range selected {
			review := ChannelModelIssueReview{ID: id, Status: status, Note: strings.TrimSpace(note), ActorID: actorID, UpdatedAt: common.GetTimestamp()}
			if err := tx.Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "id"}}, DoUpdates: clause.AssignmentColumns([]string{"status", "note", "actor_id", "updated_at"})}).Create(&review).Error; err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return len(selected), nil
}
