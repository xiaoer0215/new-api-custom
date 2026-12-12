package model

import (
	"context"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm/clause"
)

// Each administrator keeps the latest successfully synchronized feed per channel.
type UpstreamNews struct {
	OwnerID   int    `gorm:"primaryKey;autoIncrement:false"`
	ChannelID int    `gorm:"primaryKey;autoIncrement:false"`
	Scope     string `gorm:"size:64"`
	Items     string `gorm:"type:text"`
}

func LoadUpstreamNews(ctx context.Context, owner, channel int, scope string, dest any) error {
	var record UpstreamNews
	result := DB.WithContext(ctx).Where("owner_id = ? AND channel_id = ? AND scope = ?", owner, channel, scope).Limit(1).Find(&record)
	if result.Error != nil || result.RowsAffected == 0 {
		return result.Error
	}
	return common.UnmarshalJsonStr(record.Items, dest)
}

func StoreUpstreamNews(ctx context.Context, owner, channel int, scope string, items any) error {
	body, err := common.Marshal(items)
	if err != nil {
		return err
	}
	row := UpstreamNews{OwnerID: owner, ChannelID: channel, Scope: scope, Items: string(body)}
	return DB.WithContext(ctx).Clauses(clause.OnConflict{
		Columns:   []clause.Column{{Name: "owner_id"}, {Name: "channel_id"}},
		DoUpdates: clause.AssignmentColumns([]string{"scope", "items"}),
	}).Create(&row).Error
}
