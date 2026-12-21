package model

import (
	"errors"
	"slices"
	"time"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
)

var ErrInvalidQualityGroup = errors.New("invalid quality display group")

func SetPublishedQualityGroups(groups []string) error {
	err := DB.Transaction(func(tx *gorm.DB) error {
		var cfg ChannelQualityConfig
		if err := lockForUpdate(tx).Select("id", "group_name", "groups").Where("id = ?", 1).Find(&cfg).Error; err != nil {
			return err
		}
		if cfg.ID == 0 {
			return ErrInvalidQualityGroup
		}
		targets := cfg.TargetGroups()
		for i, group := range groups {
			if group == "" || !slices.Contains(targets, group) || slices.Contains(groups[:i], group) {
				return ErrInvalidQualityGroup
			}
		}
		cfg.PublishedGroups = groups
		return tx.Select("published_groups").Updates(&cfg).Error
	})
	if err == nil {
		common.NotifyGroupQuality()
	}
	return err
}

// Read the active plan on every request, including existing sample links.
func PublishedQualityGroups() ([]string, error) {
	var cfg ChannelQualityConfig
	err := DB.Select("enabled", "group_name", "groups", "published_groups").Where("id = ?", 1).Find(&cfg).Error
	if err != nil || !cfg.Enabled {
		return nil, err
	}
	groups := cfg.TargetGroups()
	if cfg.PublishedGroups != nil {
		groups = slices.DeleteFunc(groups, func(group string) bool {
			return !slices.Contains(cfg.PublishedGroups, group)
		})
	}
	return groups, nil
}

type GroupQualityRun struct {
	ChannelQualityRun
	AssignedGroup string
	AssignedModel string
	HasSVG        bool
}

// Each ability is unique on group, channel and model. A run may belong to
// multiple groups but is returned only once per group. Never read SVGs for
// the timeline; the detail query must repeat the same authorization checks.
func RecentGroupQuality(groups []string, now int64, runID int, includeSVG bool) ([]GroupQualityRun, error) {
	if len(groups) == 0 {
		return nil, nil
	}
	columns := "r.id, r.status, r.model, a.model AS assigned_model, a." + commonGroupCol + " AS assigned_group"
	if includeSVG {
		if runID <= 0 || len(groups) != 1 {
			return nil, nil
		}
		columns += ", r.svg"
	} else if runID == 0 {
		columns += ", r.channel_id, r.recorded, r.criteria, r.candy, CASE WHEN r.svg IS NOT NULL AND r.svg <> '' THEN 1 ELSE 0 END AS has_svg"
	}
	query := DB.Table("channel_quality_runs AS r").Select(columns).
		Joins("JOIN abilities AS a ON a.channel_id = r.channel_id AND a.model = r.model").
		Joins("JOIN channels AS c ON c.id = r.channel_id").
		Where("a.enabled = ? AND c.status = ?", true, common.ChannelStatusEnabled).
		Where("r.status IN ?", []string{"pass", "degraded"}).
		Where("a."+commonGroupCol+" IN ?", groups).
		Where("r.recorded > ? AND r.recorded <= ?", now-int64(48*time.Hour/time.Second), now)
	if runID != 0 {
		query = query.Where("r.id = ?", runID)
	}
	var rows []GroupQualityRun
	if err := query.Order("r.recorded DESC, r.id DESC").Find(&rows).Error; err != nil {
		return nil, err
	}
	// MySQL collations can match case variants. Permissions and model
	// membership are exact identifiers even under such a collation.
	return slices.DeleteFunc(rows, func(row GroupQualityRun) bool {
		return (row.Status != "pass" && row.Status != "degraded") ||
			row.Model != row.AssignedModel || !slices.Contains(groups, row.AssignedGroup)
	}), nil
}

func notifyPublishedQualityRun(run *ChannelQualityRun) {
	if run.Status != "pass" && run.Status != "degraded" {
		return
	}
	groups, err := PublishedQualityGroups()
	if err == nil && len(groups) > 0 {
		var rows []GroupQualityRun
		rows, err = RecentGroupQuality(groups, run.Recorded, run.ID, false)
		if err == nil && len(rows) > 0 {
			common.NotifyGroupQuality()
		}
	}
	if err != nil {
		// The probe has already committed. Never retry it because notification failed.
		common.SysError("quality publication check failed: " + err.Error())
	}
}
