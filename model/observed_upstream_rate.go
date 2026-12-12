package model

import (
	"context"
	"gorm.io/gorm"
	"time"
)

type ObservedUpstreamRate struct {
	ID          int     `json:"-" gorm:"primaryKey"`
	ChannelID   int     `json:"channel_id" gorm:"index"`
	SampledAt   int64   `json:"sampled_at" gorm:"index"`
	Rate        float64 `json:"rate"`
	GroupName   string  `json:"group_name,omitempty" gorm:"type:text"`
	ChannelName string  `json:"channel_name,omitempty" gorm:"type:text"`
	Origin      string  `json:"origin,omitempty" gorm:"type:text"`
}

func RecordObservedUpstreamRate(ctx context.Context, observation ObservedUpstreamRate) error {
	id := observation.ChannelID
	return DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var channel Channel
		if err := lockForUpdate(tx).Select("id").First(&channel, id).Error; err != nil {
			return err
		}
		var prior ObservedUpstreamRate
		read := tx.Where("channel_id = ?", id).Order("id DESC").Limit(1).Find(&prior)
		if read.Error != nil {
			return read.Error
		}
		now := time.Now().Unix()
		if read.RowsAffected > 0 && prior.Rate == observation.Rate && prior.GroupName == observation.GroupName && prior.ChannelName == observation.ChannelName && prior.Origin == observation.Origin && now-prior.SampledAt < 86400 {
			return nil
		}
		observation.SampledAt = now
		if err := tx.Create(&observation).Error; err != nil {
			return err
		}
		return tx.Where("channel_id = ? AND sampled_at < ?", id, now-32*86400).Delete(&ObservedUpstreamRate{}).Error
	})
}
