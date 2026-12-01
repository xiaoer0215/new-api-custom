package model

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"sort"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type channelModelState struct {
	Channels  []Channel
	Abilities []Ability
	Blocks    []ChannelModelBlock
}

type ChannelModelChange struct {
	ChannelID      int               `json:"channel_id"`
	Name           string            `json:"name"`
	Type           int               `json:"type"`
	Status         int               `json:"status"`
	Groups         []string          `json:"groups"`
	BeforeCount    int               `json:"before_count"`
	AfterCount     int               `json:"after_count"`
	Added          []string          `json:"added"`
	Removed        []string          `json:"removed"`
	ClearTestModel bool              `json:"clear_test_model"`
	MappingAdds    map[string]string `json:"mapping_adds"`
	RoutingAdded   int               `json:"routing_added"`
}

type ChannelModelRouteImpact struct {
	Model  string `json:"model"`
	Group  string `json:"group"`
	Before int    `json:"before"`
	After  int    `json:"after"`
}

type ChannelModelAliasImpact struct {
	ChannelID   int    `json:"channel_id"`
	ChannelName string `json:"channel_name"`
	Alias       string `json:"alias"`
	Target      string `json:"target"`
}

type ChannelModelOfflinePreview struct {
	Revision               string                    `json:"revision"`
	Models                 []string                  `json:"models"`
	Changes                []ChannelModelChange      `json:"changes"`
	Routes                 []ChannelModelRouteImpact `json:"routes"`
	RetainedAliases        []ChannelModelAliasImpact `json:"retained_aliases"`
	InvalidMappingChannels []int                     `json:"invalid_mapping_channels"`
	EnabledChannels        int                       `json:"enabled_channels"`
	DisabledChannels       int                       `json:"disabled_channels"`
	EmptyChannels          int                       `json:"empty_channels"`
	ClearedTestModels      int                       `json:"cleared_test_models"`
	StaleRoutingRows       int                       `json:"stale_routing_rows"`
}

func normalizeChannelModelSelection(names []string) ([]string, error) {
	if len(names) == 0 || len(names) > 1000 {
		return nil, ErrChannelModelSelectionInvalid
	}
	unique := map[string]bool{}
	for _, name := range names {
		if name == "" || len(name) > 1024 || strings.TrimSpace(name) != name || strings.ContainsAny(name, ",\r\n\x00") {
			return nil, ErrChannelModelSelectionInvalid
		}
		unique[name] = true
	}
	result := make([]string, 0, len(unique))
	for name := range unique {
		result = append(result, name)
	}
	sort.Strings(result)
	return result, nil
}

func channelModelNames(raw string) []string {
	result := []string{}
	seen := map[string]bool{}
	for _, rawName := range strings.Split(raw, ",") {
		name := strings.TrimSpace(rawName)
		if name != "" && !seen[name] {
			result = append(result, name)
			seen[name] = true
		}
	}
	return result
}

func readChannelModelState(tx *gorm.DB, lock bool) (channelModelState, error) {
	state := channelModelState{Channels: []Channel{}, Abilities: []Ability{}, Blocks: []ChannelModelBlock{}}
	query := tx.Model(&Channel{}).Select([]string{"id", "name", "type", "status", "models", "group", "priority", "weight", "tag", "test_model", "model_mapping", "created_time"}).Order("id ASC")
	if lock {
		query = lockForUpdate(query)
	}
	if err := query.Find(&state.Channels).Error; err != nil {
		return state, err
	}
	abilityQuery := tx.Order("channel_id ASC, model ASC").Order(clause.OrderByColumn{Column: clause.Column{Name: "group"}})
	blockQuery := tx.Order("id ASC")
	if lock {
		abilityQuery = lockForUpdate(abilityQuery)
		blockQuery = lockForUpdate(blockQuery)
	}
	if err := abilityQuery.Find(&state.Abilities).Error; err != nil {
		return state, err
	}
	if err := blockQuery.Find(&state.Blocks).Error; err != nil {
		return state, err
	}
	return state, nil
}

func channelModelRevision(state channelModelState, selection any) (string, error) {
	raw, err := common.Marshal(struct {
		State     channelModelState
		Selection any
	}{state, selection})
	if err != nil {
		return "", err
	}
	hash := sha256.Sum256(raw)
	return hex.EncodeToString(hash[:]), nil
}

func buildChannelModelOfflinePreview(state channelModelState, names []string) (ChannelModelOfflinePreview, error) {
	result := ChannelModelOfflinePreview{Models: names, Changes: []ChannelModelChange{}, Routes: []ChannelModelRouteImpact{}, RetainedAliases: []ChannelModelAliasImpact{}, InvalidMappingChannels: []int{}}
	selected := map[string]bool{}
	for _, name := range names {
		selected[name] = true
	}
	found := map[string]bool{}
	channels := map[int]Channel{}
	type routeKey struct{ model, group string }
	routes := map[routeKey]*ChannelModelRouteImpact{}
	published := map[int]map[string]bool{}
	for _, channel := range state.Channels {
		channels[channel.Id] = channel
		published[channel.Id] = map[string]bool{}
		models := channelModelNames(channel.Models)
		removed := []string{}
		for _, name := range models {
			published[channel.Id][name] = true
			if selected[name] {
				removed = append(removed, name)
				found[name] = true
			}
		}
		if len(removed) > 0 {
			change := ChannelModelChange{ChannelID: channel.Id, Name: channel.Name, Type: channel.Type, Status: channel.Status, Groups: channelModelNames(channel.Group), BeforeCount: len(models), AfterCount: len(models) - len(removed), Added: []string{}, Removed: removed, MappingAdds: map[string]string{}}
			change.ClearTestModel = channel.TestModel != nil && selected[strings.TrimSpace(*channel.TestModel)]
			if change.ClearTestModel {
				result.ClearedTestModels++
			}
			if change.AfterCount == 0 {
				result.EmptyChannels++
			}
			if channel.Status == common.ChannelStatusEnabled {
				result.EnabledChannels++
			} else {
				result.DisabledChannels++
			}
			result.Changes = append(result.Changes, change)
			for _, name := range removed {
				for _, group := range change.Groups {
					key := routeKey{name, group}
					if routes[key] == nil {
						routes[key] = &ChannelModelRouteImpact{Model: name, Group: group}
					}
				}
			}
		}
		if channel.ModelMapping == nil || strings.TrimSpace(*channel.ModelMapping) == "" {
			continue
		}
		mapping := map[string]string{}
		if common.UnmarshalJsonStr(*channel.ModelMapping, &mapping) != nil {
			result.InvalidMappingChannels = append(result.InvalidMappingChannels, channel.Id)
			continue
		}
		for _, alias := range models {
			if selected[alias] {
				continue
			}
			current := alias
			visited := map[string]bool{}
			for !visited[current] {
				visited[current] = true
				next, ok := mapping[current]
				if !ok || next == "" || next == current {
					break
				}
				if selected[next] {
					result.RetainedAliases = append(result.RetainedAliases, ChannelModelAliasImpact{ChannelID: channel.Id, ChannelName: channel.Name, Alias: alias, Target: next})
					break
				}
				current = next
			}
		}
	}
	if len(found) != len(selected) {
		return result, ErrChannelModelSelectionInvalid
	}
	for _, ability := range state.Abilities {
		if !selected[strings.TrimSpace(ability.Model)] {
			continue
		}
		if !published[ability.ChannelId][strings.TrimSpace(ability.Model)] {
			result.StaleRoutingRows++
		}
		channel, exists := channels[ability.ChannelId]
		if !exists || channel.Status != common.ChannelStatusEnabled || channel.GetPriority() < 0 || !ability.Enabled || (ability.Priority != nil && *ability.Priority < 0) {
			continue
		}
		key := routeKey{strings.TrimSpace(ability.Model), ability.Group}
		if routes[key] == nil {
			routes[key] = &ChannelModelRouteImpact{Model: key.model, Group: key.group}
		}
		routes[key].Before++
	}
	for _, route := range routes {
		result.Routes = append(result.Routes, *route)
	}
	sort.Slice(result.Routes, func(i, j int) bool {
		a, b := result.Routes[i], result.Routes[j]
		if a.Model != b.Model {
			return a.Model < b.Model
		}
		return a.Group < b.Group
	})
	revision, err := channelModelRevision(state, names)
	result.Revision = revision
	return result, err
}

func PreviewChannelModelOffline(ctx context.Context, names []string) (ChannelModelOfflinePreview, error) {
	selected, err := normalizeChannelModelSelection(names)
	if err != nil {
		return ChannelModelOfflinePreview{}, err
	}
	state, err := readChannelModelState(DB.WithContext(ctx), false)
	if err != nil {
		return ChannelModelOfflinePreview{}, err
	}
	return buildChannelModelOfflinePreview(state, selected)
}

// Composite predicates preserve exact rows even when a database collation
// matches model names case-insensitively. Batches bound SQLite parameter use.
func deleteChannelModelAbilities(tx *gorm.DB, abilities []Ability) error {
	for start := 0; start < len(abilities); start += 100 {
		predicates := make([]clause.Expression, 0, 100)
		for _, ability := range abilities[start:min(start+100, len(abilities))] {
			predicates = append(predicates, clause.And(clause.Eq{Column: clause.Column{Name: "channel_id"}, Value: ability.ChannelId}, clause.Eq{Column: clause.Column{Name: "model"}, Value: ability.Model}, clause.Eq{Column: clause.Column{Name: "group"}, Value: ability.Group}))
		}
		if err := tx.Where(clause.Or(predicates...)).Delete(&Ability{}).Error; err != nil {
			return err
		}
	}
	return nil
}
