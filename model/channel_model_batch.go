package model

import (
	"context"
	"errors"
	"slices"
	"sort"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

var ErrChannelModelBatchConflict = errors.New("channel model mapping conflicts")
var ErrChannelModelRouteLoss = errors.New("channel model move loses routing")
var ErrChannelModelBatchNoChange = errors.New("channel model batch has no changes")
var ErrChannelModelRoutingConflict = errors.New("channel model routing name conflicts with database collation")

type ChannelModelBatchRequest struct {
	Mode             string           `json:"mode"`
	Models           []string         `json:"models"`
	SourceChannelIDs []int            `json:"source_channel_ids"`
	TargetChannelIDs []int            `json:"target_channel_ids"`
	TargetGroups     map[int][]string `json:"target_groups,omitempty"`
	ReleaseBlocks    bool             `json:"release_blocks"`
	AllowRouteLoss   bool             `json:"allow_route_loss"`
	Revision         string           `json:"revision"`
}

type ChannelModelBatchConflict struct {
	ChannelID int    `json:"channel_id"`
	Model     string `json:"model"`
	Kind      string `json:"kind"`
}

type ChannelModelBatchPreview struct {
	Revision         string                      `json:"revision"`
	Mode             string                      `json:"mode"`
	Models           []string                    `json:"models"`
	SourceChannelIDs []int                       `json:"source_channel_ids"`
	TargetChannelIDs []int                       `json:"target_channel_ids"`
	ReleaseBlocks    bool                        `json:"release_blocks"`
	Changes          []ChannelModelChange        `json:"changes"`
	Routes           []ChannelModelRouteImpact   `json:"routes"`
	Conflicts        []ChannelModelBatchConflict `json:"conflicts"`
	BlockedModels    []string                    `json:"blocked_models"`
	AddedEntries     int                         `json:"added_entries"`
	RemovedEntries   int                         `json:"removed_entries"`
	RoutingAdded     int                         `json:"routing_added"`
}

func normalizeChannelModelBatch(request ChannelModelBatchRequest) (ChannelModelBatchRequest, error) {
	names, err := normalizeChannelModelSelection(request.Models)
	if err != nil {
		return request, err
	}
	if request.Mode != "add" && request.Mode != "move" {
		return request, ErrChannelModelSelectionInvalid
	}
	for _, name := range names {
		if len(name) > 255 {
			return request, ErrChannelModelSelectionInvalid
		}
	}
	request.Models = names
	if len(request.TargetChannelIDs) == 0 || len(request.TargetChannelIDs) > 1000 || len(request.SourceChannelIDs) > 1000 || len(names)*len(request.TargetChannelIDs) > 20000 {
		return request, ErrChannelModelSelectionInvalid
	}
	for _, ids := range [][]int{request.SourceChannelIDs, request.TargetChannelIDs} {
		for _, id := range ids {
			if id <= 0 {
				return request, ErrChannelModelSelectionInvalid
			}
		}
	}
	request.SourceChannelIDs = uniqueChannelModelIDs(request.SourceChannelIDs)
	request.TargetChannelIDs = uniqueChannelModelIDs(request.TargetChannelIDs)
	targetsByID := map[int]bool{}
	for _, id := range request.TargetChannelIDs {
		targetsByID[id] = true
	}
	for id, groups := range request.TargetGroups {
		if !targetsByID[id] || len(groups) == 0 {
			return request, ErrChannelModelSelectionInvalid
		}
		unique := map[string]bool{}
		for _, group := range groups {
			group = strings.TrimSpace(group)
			if group == "" || strings.ContainsAny(group, ",\r\n\x00") {
				return request, ErrChannelModelSelectionInvalid
			}
			unique[group] = true
		}
		request.TargetGroups[id] = make([]string, 0, len(unique))
		for group := range unique {
			request.TargetGroups[id] = append(request.TargetGroups[id], group)
		}
		sort.Strings(request.TargetGroups[id])
	}
	if request.Mode == "add" {
		request.SourceChannelIDs = []int{}
	} else {
		if len(request.SourceChannelIDs) == 0 {
			return request, ErrChannelModelSelectionInvalid
		}
		targets := map[int]bool{}
		for _, id := range request.TargetChannelIDs {
			targets[id] = true
		}
		for _, id := range request.SourceChannelIDs {
			if targets[id] {
				return request, ErrChannelModelSelectionInvalid
			}
		}
	}
	return request, nil
}

func uniqueChannelModelIDs(ids []int) []int {
	unique := map[int]bool{}
	for _, id := range ids {
		unique[id] = true
	}
	result := make([]int, 0, len(unique))
	for id := range unique {
		result = append(result, id)
	}
	sort.Ints(result)
	return result
}

// Mapping chains are copied only when absent. Existing target mappings are
// never overwritten; ambiguous source chains require explicit administrator repair.
func buildChannelModelBatch(state channelModelState, request ChannelModelBatchRequest) (ChannelModelBatchPreview, error) {
	result := ChannelModelBatchPreview{Mode: request.Mode, Models: request.Models, SourceChannelIDs: request.SourceChannelIDs, TargetChannelIDs: request.TargetChannelIDs, ReleaseBlocks: request.ReleaseBlocks, Changes: []ChannelModelChange{}, Routes: []ChannelModelRouteImpact{}, Conflicts: []ChannelModelBatchConflict{}, BlockedModels: []string{}}
	channels := map[int]Channel{}
	for _, channel := range state.Channels {
		channels[channel.Id] = channel
	}
	sources, targets := map[int]bool{}, map[int]bool{}
	for _, id := range request.SourceChannelIDs {
		if _, ok := channels[id]; !ok {
			return result, ErrChannelModelInventoryChanged
		}
		sources[id] = true
	}
	for _, id := range request.TargetChannelIDs {
		if _, ok := channels[id]; !ok {
			return result, ErrChannelModelInventoryChanged
		}
		targets[id] = true
	}
	selected := map[string]bool{}
	for _, name := range request.Models {
		selected[name] = true
	}
	desiredMapping := map[string]string{}
	found := map[string]bool{}
	for _, id := range request.SourceChannelIDs {
		source := channels[id]
		mapping := map[string]string{}
		invalid := false
		if source.ModelMapping != nil && strings.TrimSpace(*source.ModelMapping) != "" {
			invalid = common.UnmarshalJsonStr(*source.ModelMapping, &mapping) != nil
		}
		for _, name := range channelModelNames(source.Models) {
			if !selected[name] {
				continue
			}
			found[name] = true
			if invalid {
				result.Conflicts = append(result.Conflicts, ChannelModelBatchConflict{id, name, "invalid_mapping"})
				continue
			}
			current := name
			seen := map[string]bool{}
			for {
				if seen[current] {
					result.Conflicts = append(result.Conflicts, ChannelModelBatchConflict{id, name, "mapping_cycle"})
					break
				}
				seen[current] = true
				next, ok := mapping[current]
				if !ok || next == "" {
					next = current
				}
				if existing, ok := desiredMapping[current]; ok && existing != next {
					result.Conflicts = append(result.Conflicts, ChannelModelBatchConflict{id, current, "source_mapping_conflict"})
				} else {
					desiredMapping[current] = next
				}
				if next == current {
					break
				}
				current = next
			}
		}
	}
	if request.Mode == "move" && len(found) != len(selected) {
		return result, ErrChannelModelSelectionInvalid
	}
	type abilityKey struct {
		channel      int
		model, group string
	}
	existingAbilities := map[abilityKey]Ability{}
	for _, ability := range state.Abilities {
		existingAbilities[abilityKey{ability.ChannelId, ability.Model, ability.Group}] = ability
	}
	simulated := append([]Ability{}, state.Abilities...)
	for _, channel := range state.Channels {
		if !sources[channel.Id] && !targets[channel.Id] {
			continue
		}
		names := channelModelNames(channel.Models)
		present := map[string]bool{}
		for _, name := range names {
			present[name] = true
		}
		groups := channelModelNames(channel.Group)
		if selectedGroups, scoped := request.TargetGroups[channel.Id]; scoped {
			availableGroups := map[string]bool{}
			for _, group := range groups {
				availableGroups[group] = true
			}
			for _, group := range selectedGroups {
				if !availableGroups[group] {
					return result, ErrChannelModelSelectionInvalid
				}
			}
			groups = selectedGroups
		}
		change := ChannelModelChange{ChannelID: channel.Id, Name: channel.Name, Type: channel.Type, Status: channel.Status, Groups: groups, BeforeCount: len(names), AfterCount: len(names), Added: []string{}, Removed: []string{}, MappingAdds: map[string]string{}}
		if sources[channel.Id] {
			for _, name := range request.Models {
				if present[name] {
					change.Removed = append(change.Removed, name)
				}
			}
			change.AfterCount -= len(change.Removed)
			change.ClearTestModel = channel.TestModel != nil && selected[strings.TrimSpace(*channel.TestModel)]
		} else {
			mapping := map[string]string{}
			if channel.ModelMapping != nil && strings.TrimSpace(*channel.ModelMapping) != "" {
				if err := common.UnmarshalJsonStr(*channel.ModelMapping, &mapping); err != nil {
					result.Conflicts = append(result.Conflicts, ChannelModelBatchConflict{channel.Id, "", "invalid_mapping"})
				}
			}
			if mapping == nil {
				mapping = map[string]string{}
			}
			for key, value := range desiredMapping {
				current, exists := mapping[key]
				if current == "" {
					current = key
				}
				if exists && current != value {
					result.Conflicts = append(result.Conflicts, ChannelModelBatchConflict{channel.Id, key, "target_mapping_conflict"})
				} else if !exists && key != value {
					change.MappingAdds[key] = value
				}
			}
			// A copied chain must not redirect another published target model.
			for _, name := range names {
				if selected[name] {
					continue
				}
				seen := map[string]bool{}
				for current := name; !seen[current]; {
					seen[current] = true
					if _, changes := change.MappingAdds[current]; changes {
						result.Conflicts = append(result.Conflicts, ChannelModelBatchConflict{channel.Id, name, "target_mapping_conflict"})
						break
					}
					next, exists := mapping[current]
					if !exists || next == "" || next == current {
						break
					}
					current = next
				}
			}
			for key, value := range change.MappingAdds {
				mapping[key] = value
			}
			for _, name := range request.Models {
				if !present[name] {
					change.Added = append(change.Added, name)
				}
				current := name
				seen := map[string]bool{}
				for {
					if seen[current] {
						result.Conflicts = append(result.Conflicts, ChannelModelBatchConflict{channel.Id, name, "mapping_cycle"})
						break
					}
					seen[current] = true
					next, exists := mapping[current]
					if !exists || next == "" || next == current {
						break
					}
					current = next
				}
				for _, group := range change.Groups {
					key := abilityKey{channel.Id, name, group}
					if _, exists := existingAbilities[key]; !exists {
						ability := Ability{ChannelId: channel.Id, Model: name, Group: group, Enabled: channel.Status == common.ChannelStatusEnabled, Priority: channel.Priority, Weight: uint(channel.GetWeight()), Tag: channel.Tag}
						simulated = append(simulated, ability)
						existingAbilities[key] = ability
						change.RoutingAdded++
					}
				}
			}
			change.AfterCount += len(change.Added)
		}
		result.AddedEntries += len(change.Added)
		result.RemovedEntries += len(change.Removed)
		result.RoutingAdded += change.RoutingAdded
		result.Changes = append(result.Changes, change)
	}
	type routeKey struct{ model, group string }
	routes := map[routeKey]*ChannelModelRouteImpact{}
	for _, change := range result.Changes {
		for _, name := range request.Models {
			for _, group := range change.Groups {
				key := routeKey{name, group}
				if routes[key] == nil {
					routes[key] = &ChannelModelRouteImpact{Model: name, Group: group}
				}
			}
		}
	}
	for index, abilities := range [][]Ability{state.Abilities, simulated} {
		for _, ability := range abilities {
			if !selected[ability.Model] {
				continue
			}
			if index == 1 && sources[ability.ChannelId] {
				continue
			}
			channel, ok := channels[ability.ChannelId]
			if !ok || channel.Status != common.ChannelStatusEnabled || channel.GetPriority() < 0 || !ability.Enabled || (ability.Priority != nil && *ability.Priority < 0) {
				continue
			}
			key := routeKey{ability.Model, ability.Group}
			if routes[key] == nil {
				routes[key] = &ChannelModelRouteImpact{Model: ability.Model, Group: ability.Group}
			}
			if index == 0 {
				routes[key].Before++
			} else {
				routes[key].After++
			}
		}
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
	for _, block := range state.Blocks {
		if selected[block.Model] {
			result.BlockedModels = append(result.BlockedModels, block.Model)
		}
	}
	sort.Strings(result.BlockedModels)
	sort.Slice(result.Conflicts, func(i, j int) bool {
		a, b := result.Conflicts[i], result.Conflicts[j]
		if a.ChannelID != b.ChannelID {
			return a.ChannelID < b.ChannelID
		}
		if a.Model != b.Model {
			return a.Model < b.Model
		}
		return a.Kind < b.Kind
	})
	result.Conflicts = slices.Compact(result.Conflicts)
	request.Revision = ""
	request.AllowRouteLoss = false
	revision, err := channelModelRevision(state, request)
	result.Revision = revision
	return result, err
}

func PreviewChannelModelBatch(ctx context.Context, request ChannelModelBatchRequest) (ChannelModelBatchPreview, error) {
	normalized, err := normalizeChannelModelBatch(request)
	if err != nil {
		return ChannelModelBatchPreview{}, err
	}
	state, err := readChannelModelState(DB.WithContext(ctx), false)
	if err != nil {
		return ChannelModelBatchPreview{}, err
	}
	return buildChannelModelBatch(state, normalized)
}

func ApplyChannelModelBatch(ctx context.Context, request ChannelModelBatchRequest) (ChannelModelBatchPreview, error) {
	normalized, err := normalizeChannelModelBatch(request)
	if err != nil {
		return ChannelModelBatchPreview{}, err
	}
	if len(normalized.Revision) != 64 {
		return ChannelModelBatchPreview{}, ErrChannelModelSelectionInvalid
	}
	result := ChannelModelBatchPreview{}
	err = DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := lockChannelModelMaintenance(tx); err != nil {
			return err
		}
		state, err := readChannelModelState(tx, true)
		if err != nil {
			return err
		}
		result, err = buildChannelModelBatch(state, normalized)
		if err != nil {
			return err
		}
		if result.Revision != normalized.Revision {
			return ErrChannelModelInventoryChanged
		}
		if len(result.Conflicts) > 0 {
			return ErrChannelModelBatchConflict
		}
		if !normalized.AllowRouteLoss {
			for _, route := range result.Routes {
				if route.Before > 0 && route.After == 0 {
					return ErrChannelModelRouteLoss
				}
			}
		}
		if result.AddedEntries+result.RemovedEntries+result.RoutingAdded == 0 && !(normalized.ReleaseBlocks && len(result.BlockedModels) > 0) {
			return ErrChannelModelBatchNoChange
		}
		channels := map[int]Channel{}
		for _, channel := range state.Channels {
			channels[channel.Id] = channel
		}
		selected := map[string]bool{}
		for _, name := range normalized.Models {
			selected[name] = true
		}
		targets := map[int]bool{}
		for _, id := range normalized.TargetChannelIDs {
			targets[id] = true
		}
		// Target updates are deliberately queued first. Any later error rolls back
		// additions, source removals, mappings and sync-list changes together.
		for _, isTarget := range []bool{true, false} {
			for _, change := range result.Changes {
				if targets[change.ChannelID] != isTarget {
					continue
				}
				channel := channels[change.ChannelID]
				names := channelModelNames(channel.Models)
				updates := map[string]any{}
				if isTarget {
					names = append(names, change.Added...)
					if len(change.MappingAdds) > 0 {
						mapping := map[string]string{}
						if channel.ModelMapping != nil && strings.TrimSpace(*channel.ModelMapping) != "" {
							if err := common.UnmarshalJsonStr(*channel.ModelMapping, &mapping); err != nil {
								return err
							}
						}
						if mapping == nil {
							mapping = map[string]string{}
						}
						for key, value := range change.MappingAdds {
							mapping[key] = value
						}
						raw, err := common.Marshal(mapping)
						if err != nil {
							return err
						}
						updates["model_mapping"] = string(raw)
					}
				} else {
					kept := []string{}
					for _, name := range names {
						if !selected[name] {
							kept = append(kept, name)
						}
					}
					names = kept
					if change.ClearTestModel {
						updates["test_model"] = ""
					}
				}
				if len(change.Added)+len(change.Removed) > 0 {
					updates["models"] = strings.Join(names, ",")
				}
				if len(updates) > 0 {
					if err := tx.Model(&Channel{}).Where("id = ?", channel.Id).Updates(updates).Error; err != nil {
						return err
					}
				}
				if isTarget {
					abilities := []Ability{}
					for _, name := range normalized.Models {
						for _, group := range change.Groups {
							ability := Ability{ChannelId: channel.Id, Model: name, Group: group, Enabled: channel.Status == common.ChannelStatusEnabled, Priority: channel.Priority, Weight: uint(channel.GetWeight()), Tag: channel.Tag}
							abilities = append(abilities, ability)
						}
					}
					if len(abilities) > 0 {
						if err := tx.Clauses(clause.OnConflict{DoNothing: true}).CreateInBatches(abilities, 100).Error; err != nil {
							return err
						}
						// SQL collations may merge differently-cased names. Verify exact
						// destination keys before any source route can be removed.
						var persisted []Ability
						if err := tx.Where("channel_id = ?", channel.Id).Find(&persisted).Error; err != nil {
							return err
						}
						exactKeys := map[[2]string]bool{}
						for _, ability := range persisted {
							exactKeys[[2]string{ability.Model, ability.Group}] = true
						}
						for _, ability := range abilities {
							if !exactKeys[[2]string{ability.Model, ability.Group}] {
								return ErrChannelModelRoutingConflict
							}
						}
					}
				} else {
					// Compare exact names in Go before deleting composite keys; this also
					// preserves differently-cased models on case-insensitive SQL databases.
					removedAbilities := []Ability{}
					for _, ability := range state.Abilities {
						if ability.ChannelId == channel.Id && selected[strings.TrimSpace(ability.Model)] {
							removedAbilities = append(removedAbilities, ability)
						}
					}
					if err := deleteChannelModelAbilities(tx, removedAbilities); err != nil {
						return err
					}
				}
			}
		}
		if normalized.ReleaseBlocks {
			for _, name := range normalized.Models {
				if err := tx.Where("id = ?", channelModelBlockID(name)).Delete(&ChannelModelBlock{}).Error; err != nil {
					return err
				}
			}
		}
		return nil
	})
	return result, err
}
