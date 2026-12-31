package model

import (
	"context"
	"sort"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
)

type PricingRoute struct {
	Model      string  `json:"model"`
	Group      string  `json:"group"`
	ChannelID  int     `json:"channel_id"`
	Mapped     string  `json:"mapped"`
	Conflict   bool    `json:"conflict"`
	Published  bool    `json:"published"`
	GroupRatio float64 `json:"group_ratio"`
}

type PricingReview struct {
	Routes []PricingRoute           `json:"routes"`
	Prices map[string]PricingValues `json:"prices"`
	Unit   float64                  `json:"quota_per_unit"`
}

// Inspect the saved public name and the actual enabled channel mappings.
// The upstream target is diagnostic only. It must not replace the billed name.
func GetPricingReview(ctx context.Context) (*PricingReview, error) {
	var abilities []Ability
	if err := DB.WithContext(ctx).Where("enabled = ?", true).Find(&abilities).Error; err != nil {
		return nil, err
	}
	var channels []Channel
	if err := DB.WithContext(ctx).Select("id", "model_mapping").
		Where("status = ?", common.ChannelStatusEnabled).Find(&channels).Error; err != nil {
		return nil, err
	}
	mappings := make(map[int]map[string]string)
	for _, channel := range channels {
		mapping := make(map[string]string)
		if raw := channel.GetModelMapping(); raw != "" {
			if err := common.UnmarshalJsonStr(raw, &mapping); err != nil {
				mapping = nil
			}
		}
		mappings[channel.Id] = mapping
	}
	type pair struct{ name, group string }
	public := make(map[pair]bool)
	for _, row := range GetPricing() {
		for _, group := range row.EnableGroup {
			public[pair{row.ModelName, group}] = true
		}
	}
	values, _, _, err := readModelPricingMaps(DB.WithContext(ctx))
	if err != nil {
		return nil, err
	}
	result := &PricingReview{Routes: []PricingRoute{}, Prices: map[string]PricingValues{}, Unit: common.QuotaPerUnit}
	for _, row := range abilities {
		mapping, ok := mappings[row.ChannelId]
		if !ok {
			continue
		}
		target, cycle := followChannelModelMapping(mapping, row.Model)
		result.Routes = append(result.Routes, PricingRoute{
			Model: row.Model, Group: row.Group, ChannelID: row.ChannelId, Mapped: target,
			Conflict: cycle || mapping == nil, Published: public[pair{row.Model, row.Group}],
			GroupRatio: ratio_setting.GetGroupRatio(row.Group),
		})
		if _, exists := result.Prices[row.Model]; !exists {
			result.Prices[row.Model] = effectiveModelPricing(values, row.Model)
		}
	}
	sort.Slice(result.Routes, func(i, j int) bool {
		a, b := result.Routes[i], result.Routes[j]
		if a.Group != b.Group {
			return a.Group < b.Group
		}
		if a.Model != b.Model {
			return a.Model < b.Model
		}
		return a.ChannelID < b.ChannelID
	})
	return result, nil
}
