package model

import (
	"context"
	"errors"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// Independent sites have no relay channel. Negative IDs keep their sessions
// and announcement feeds separate from positive channel IDs.
type UpstreamSite struct {
	ID      int    `gorm:"primaryKey" json:"id"`
	OwnerID int    `gorm:"uniqueIndex:idx_upstream_owner_site" json:"-"`
	Kind    string `gorm:"size:16;uniqueIndex:idx_upstream_owner_site" json:"kind"`
	Origin  string `gorm:"size:280;uniqueIndex:idx_upstream_owner_site" json:"origin"`
	Name    string `gorm:"size:128;uniqueIndex:idx_upstream_owner_site" json:"name"`
}

var ErrDuplicateUpstream = errors.New("upstream already exists")

// Use the same signed site/channel ID as the encrypted session. The binding
// prevents a reconfigured channel from inheriting the old site's preferences.
type UpstreamSitePreferences struct {
	OwnerID           int    `gorm:"primaryKey;autoIncrement:false" json:"-"`
	ChannelID         int    `gorm:"primaryKey;autoIncrement:false" json:"id"`
	Binding           string `gorm:"type:text" json:"binding"`
	Turnstile         bool   `json:"turnstile"`
	SyncAnnouncements bool   `json:"sync_announcements"`
	Tags              string `gorm:"type:text" json:"tags" binding:"max=256"`
	Notes             string `gorm:"type:text" json:"notes" binding:"max=1024"`
}

func saveUpstreamSiteData(tx *gorm.DB, owner, id int, binding string, prefs *UpstreamSitePreferences, session any) error {
	if prefs != nil {
		prefs.OwnerID, prefs.ChannelID, prefs.Binding = owner, id, binding
		if err := tx.Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "owner_id"}, {Name: "channel_id"}},
			DoUpdates: clause.AssignmentColumns([]string{"binding", "turnstile", "sync_announcements", "tags", "notes"}),
		}).Create(prefs).Error; err != nil {
			return err
		}
	}
	if session == nil {
		return nil
	}
	return saveUpstreamLogin(tx, owner, id, binding, session)
}

func SaveUpstreamSiteData(ctx context.Context, owner, id int, binding string, prefs *UpstreamSitePreferences, session any) error {
	return DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if id < 0 {
			var site UpstreamSite
			if err := lockForUpdate(tx).Where("owner_id = ? AND id = ?", owner, -id).First(&site).Error; err != nil {
				return err
			}
		}
		return saveUpstreamSiteData(tx, owner, id, binding, prefs, session)
	})
}

func CreateUpstreamSite(ctx context.Context, site *UpstreamSite, prefs *UpstreamSitePreferences, session any) error {
	return DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		result := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(site)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 || site.ID == 0 {
			return ErrDuplicateUpstream
		}
		return saveUpstreamSiteData(tx, site.OwnerID, -site.ID, site.Kind+" "+site.Origin, prefs, session)
	})
}

func DeleteUpstreamSite(ctx context.Context, owner, id int) error {
	return DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		result := tx.Where("owner_id = ? AND id = ?", owner, id).Delete(&UpstreamSite{})
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 {
			return gorm.ErrRecordNotFound
		}
		if err := tx.Where("owner_id = ? AND channel_id = ?", owner, -id).Delete(&UpstreamLogin{}).Error; err != nil {
			return err
		}
		if err := tx.Where("owner_id = ? AND channel_id = ?", owner, -id).Delete(&UpstreamSitePreferences{}).Error; err != nil {
			return err
		}
		return tx.Where("owner_id = ? AND channel_id = ?", owner, -id).Delete(&UpstreamNews{}).Error
	})
}
