package model

import (
	"context"
	"sort"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/setting/billing_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"gorm.io/gorm"
)

type ChannelModelIssueChannel struct {
	ID   int    `json:"id"`
	Name string `json:"name"`
	Type int    `json:"type"`
}

type ChannelModelIssue struct {
	Kind     string                     `json:"kind"`
	Model    string                     `json:"model"`
	Group    string                     `json:"group"`
	Channels []ChannelModelIssueChannel `json:"channels"`
}

type ChannelModelOverview struct {
	Channels  int                 `json:"channels"`
	Models    int                 `json:"models"`
	Blocked   int64               `json:"blocked"`
	CheckedAt int64               `json:"checked_at"`
	Issues    []ChannelModelIssue `json:"issues"`
}

// This is a configuration inspection, not an upstream health probe. In
// particular, free pricing is valid and upstream-only mapping tails are valid.
func GetChannelModelOverview(ctx context.Context) (ChannelModelOverview, error) {
	return getChannelModelOverview(DB.WithContext(ctx))
}

func getChannelModelOverview(tx *gorm.DB) (ChannelModelOverview, error) {
	result := ChannelModelOverview{CheckedAt: common.GetTimestamp(), Issues: []ChannelModelIssue{}}
	var channels []Channel
	if err := tx.Select([]string{"id", "name", "type", "status", "models", "group", "priority", "model_mapping", "settings"}).Order("id ASC").Find(&channels).Error; err != nil {
		return result, err
	}
	var abilities []Ability
	if err := tx.Where("enabled = ?", true).Find(&abilities).Error; err != nil {
		return result, err
	}
	if err := tx.Model(&ChannelModelBlock{}).Count(&result.Blocked).Error; err != nil {
		return result, err
	}
	result.Channels = len(channels)
	byID := make(map[int]Channel, len(channels))
	type routeKey struct{ Model, Group string }
	available := make(map[routeKey]bool)
	expected := make(map[routeKey][]ChannelModelIssueChannel)
	byModel := make(map[string][]ChannelModelIssueChannel)
	for _, channel := range channels {
		byID[channel.Id] = channel
	}
	for _, ability := range abilities {
		channel, ok := byID[ability.ChannelId]
		if !ok || channel.Status != common.ChannelStatusEnabled || channel.GetPriority() < 0 || ability.Priority == nil || *ability.Priority < 0 {
			continue
		}
		available[routeKey{ability.Model, ability.Group}] = true
	}
	for _, channel := range channels {
		ref := ChannelModelIssueChannel{ID: channel.Id, Name: channel.Name, Type: channel.Type}
		names := make(map[string]bool)
		for _, raw := range channel.GetModels() {
			if name := strings.TrimSpace(raw); name != "" {
				names[name] = true
			}
		}
		if len(names) == 0 {
			result.Issues = append(result.Issues, ChannelModelIssue{Kind: "empty_channel", Channels: []ChannelModelIssueChannel{ref}})
		}
		groups := []string{}
		settings := channel.GetOtherSettings()
		if settings.UpstreamModelUpdateCheckEnabled && settings.UpstreamModelUpdateLastCheckTime > 0 {
			for _, name := range channelModelNames(strings.Join(settings.UpstreamModelUpdateLastRemovedModels, ",")) {
				if names[name] {
					result.Issues = append(result.Issues, ChannelModelIssue{Kind: "upstream_missing", Model: name, Channels: []ChannelModelIssueChannel{ref}})
				}
			}
		}
		seenGroups := map[string]bool{}
		for _, group := range channel.GetGroups() {
			if group != "" && !seenGroups[group] {
				groups = append(groups, group)
				seenGroups[group] = true
			}
		}
		if len(names) > 0 && len(groups) == 0 {
			result.Issues = append(result.Issues, ChannelModelIssue{Kind: "missing_group", Channels: []ChannelModelIssueChannel{ref}})
		}
		for name := range names {
			byModel[name] = append(byModel[name], ref)
			for _, group := range groups {
				key := routeKey{name, group}
				expected[key] = append(expected[key], ref)
			}
		}
		if channel.ModelMapping == nil || strings.TrimSpace(*channel.ModelMapping) == "" {
			continue
		}
		mapping := map[string]string{}
		if err := common.UnmarshalJsonStr(*channel.ModelMapping, &mapping); err != nil {
			result.Issues = append(result.Issues, ChannelModelIssue{Kind: "invalid_mapping", Channels: []ChannelModelIssueChannel{ref}})
			continue
		}
		for source, target := range mapping {
			kind := ""
			if strings.TrimSpace(source) == "" || strings.TrimSpace(target) == "" {
				kind = "empty_mapping_target"
			} else {
				visited := map[string]bool{source: true}
				current := source
				for {
					next, ok := mapping[current]
					// Self-mapping terminates normally in the relay.
					if !ok || next == "" || next == current {
						break
					}
					if visited[next] {
						kind = "mapping_cycle"
						break
					}
					visited[next] = true
					current = next
				}
			}
			if kind != "" {
				result.Issues = append(result.Issues, ChannelModelIssue{Kind: kind, Model: source, Channels: []ChannelModelIssueChannel{ref}})
			}
		}
	}
	result.Models = len(byModel)
	for key, refs := range expected {
		if !available[key] {
			result.Issues = append(result.Issues, ChannelModelIssue{Kind: "no_route", Model: key.Model, Group: key.Group, Channels: refs})
		}
	}
	for name, refs := range byModel {
		_, hasPrice := ratio_setting.GetModelPrice(name, false)
		_, hasRatio, _ := ratio_setting.GetModelRatio(name)
		mode := billing_setting.GetBillingMode(name)
		expr, hasExpr := billing_setting.GetBillingExpr(name)
		if (mode == billing_setting.BillingModeTieredExpr && hasExpr && strings.TrimSpace(expr) != "") || (mode != billing_setting.BillingModeTieredExpr && (hasPrice || hasRatio)) {
			continue
		}
		kind := "missing_pricing"
		for _, ref := range refs {
			if ref.Type == constant.ChannelTypeTaskPlugin {
				kind = "plugin_pricing_review"
				break
			}
		}
		result.Issues = append(result.Issues, ChannelModelIssue{Kind: kind, Model: name, Channels: refs})
	}
	sort.Slice(result.Issues, func(i, j int) bool {
		a, b := result.Issues[i], result.Issues[j]
		if a.Kind != b.Kind {
			return a.Kind < b.Kind
		}
		if a.Model != b.Model {
			return a.Model < b.Model
		}
		if a.Group != b.Group {
			return a.Group < b.Group
		}
		return a.Channels[0].ID < b.Channels[0].ID
	})
	return result, nil
}
