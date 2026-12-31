package model

import (
	"context"
	"errors"
	"slices"
	"sort"
	"strings"
	"sync"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"

	"github.com/samber/lo"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type Ability struct {
	Group     string  `json:"group" gorm:"type:varchar(64);primaryKey;autoIncrement:false"`
	Model     string  `json:"model" gorm:"type:varchar(255);primaryKey;autoIncrement:false"`
	ChannelId int     `json:"channel_id" gorm:"primaryKey;autoIncrement:false;index"`
	Enabled   bool    `json:"enabled"`
	Priority  *int64  `json:"priority" gorm:"bigint;default:0;index"`
	Weight    uint    `json:"weight" gorm:"default:0;index"`
	Tag       *string `json:"tag" gorm:"index"`
}

type AbilityWithChannel struct {
	Ability
	ChannelType int `json:"channel_type"`
}

func GetAllEnableAbilityWithChannels() ([]AbilityWithChannel, error) {
	var abilities []AbilityWithChannel
	err := DB.Table("abilities").
		Select("abilities.*, channels.type as channel_type").
		Joins("JOIN channels ON channels.id = abilities.channel_id").
		Where("abilities.enabled = ? AND channels.status = ?", true, common.ChannelStatusEnabled).
		Scan(&abilities).Error
	return abilities, err
}

func GetGroupEnabledModels(group string) []string {
	var models []string
	// Find distinct models
	DB.Table("abilities").Where(commonGroupCol+" = ? and enabled = ?", group, true).Distinct("model").Pluck("model", &models)
	return models
}

// PluginReadChannels retains the channel and group behind each visible
// model. A model name alone cannot establish which plugin or project owns it.
func PluginReadChannels(ctx context.Context, groups []string, pinnedID int) ([]Channel, map[int][]Ability, error) {
	if len(groups) == 0 {
		return nil, nil, nil
	}
	db := DB.WithContext(ctx)
	channels := db.Model(&Channel{}).Where("type = ? AND status = ?", constant.ChannelTypeTaskPlugin, common.ChannelStatusEnabled)
	if pinnedID != 0 {
		channels = channels.Where("id = ?", pinnedID)
	}
	var abilities []Ability
	err := db.Select("group", "model", "channel_id").
		Where(map[string]any{"group": groups, "enabled": true}).
		Where("channel_id IN (?)", channels.Select("id")).Find(&abilities).Error
	if err != nil {
		return nil, nil, err
	}
	byChannel := make(map[int][]Ability)
	var ids []int
	for _, ability := range abilities {
		// Some database collations compare group names case-insensitively.
		if !slices.Contains(groups, ability.Group) {
			continue
		}
		if _, seen := byChannel[ability.ChannelId]; !seen {
			ids = append(ids, ability.ChannelId)
		}
		byChannel[ability.ChannelId] = append(byChannel[ability.ChannelId], ability)
	}
	if len(ids) == 0 {
		return nil, nil, nil
	}
	// Load credentials only for a selected upstream, never for discovery.
	var result []Channel
	err = channels.Select("id", "type", "base_url", "setting", "settings", "group", "models", "priority", "weight").
		Where("id IN ?", ids).Find(&result).Error
	return result, byChannel, err
}

// IsModelConfiguredForGroups checks enabled and disabled channel abilities for
// the requested model and its routing name.
func IsModelConfiguredForGroups(groups []string, modelName string) (bool, error) {
	names := []string{modelName}
	if normalized := ratio_setting.RoutingMatchModelName(modelName); normalized != "" && normalized != modelName {
		names = append(names, normalized)
	}
	var ability Ability
	result := DB.Select("channel_id").Where(map[string]any{"group": groups, "model": names}).Limit(1).Find(&ability)
	return result.RowsAffected > 0, result.Error
}

func GetEnabledModels() []string {
	var models []string
	// Find distinct models
	DB.Table("abilities").Where("enabled = ?", true).Distinct("model").Pluck("model", &models)
	return models
}

func GetAllEnableAbilities() []Ability {
	var abilities []Ability
	DB.Find(&abilities, "enabled = ?", true)
	return abilities
}

func getPriority(group string, model string, retry int) (int, error) {

	var priorities []int
	err := DB.Model(&Ability{}).
		Select("DISTINCT(priority)").
		Where(commonGroupCol+" = ? and model = ? and enabled = ? and priority >= 0", group, model, true).
		Order("priority DESC").              // 按优先级降序排序
		Pluck("priority", &priorities).Error // Pluck用于将查询的结果直接扫描到一个切片中

	if err != nil {
		// 处理错误
		return 0, err
	}

	if len(priorities) == 0 {
		// 如果没有查询到优先级，则返回错误
		return 0, errors.New("数据库一致性被破坏")
	}

	// 确定要使用的优先级
	var priorityToUse int
	if retry >= len(priorities) {
		// 如果重试次数大于优先级数，则使用最小的优先级
		priorityToUse = priorities[len(priorities)-1]
	} else {
		priorityToUse = priorities[retry]
	}
	return priorityToUse, nil
}

func getChannelQuery(group string, model string, retry int) (*gorm.DB, error) {
	enabledChannelSubQuery := DB.Model(&Channel{}).
		Select("id").
		Where("status = ? AND (priority IS NULL OR priority >= 0)", common.ChannelStatusEnabled)
	maxPrioritySubQuery := DB.Model(&Ability{}).
		Select("MAX(priority)").
		Where(commonGroupCol+" = ? and model = ? and enabled = ? and priority >= 0 and channel_id IN (?)", group, model, true, enabledChannelSubQuery)
	channelQuery := DB.Where(commonGroupCol+" = ? and model = ? and enabled = ? and priority >= 0 and channel_id IN (?) and priority = (?)", group, model, true, enabledChannelSubQuery, maxPrioritySubQuery)
	if retry != 0 {
		priority, err := getPriority(group, model, retry)
		if err != nil {
			return nil, err
		} else {
			channelQuery = DB.Where(commonGroupCol+" = ? and model = ? and enabled = ? and priority >= 0 and channel_id IN (?) and priority = ?", group, model, true, enabledChannelSubQuery, priority)
		}
	}

	return channelQuery, nil
}

func GetChannel(group string, model string, retry int, filters []dto.ChannelFilter, excludedSets ...map[int]struct{}) (*Channel, error) {
	var excludedChannelIDs map[int]struct{}
	if len(excludedSets) > 0 {
		excludedChannelIDs = excludedSets[0]
	}
	if operation_setting.ChannelMonitorUseRuntimePriority() {
		return getDynamicPriorityChannel(group, model, retry, filters, excludedChannelIDs, nil)
	}
	var abilities []Ability
	err := DB.Where(commonGroupCol+" = ? and model = ? and enabled = ?", group, model, true).Order("priority DESC, weight DESC").Find(&abilities).Error
	if err != nil {
		return nil, err
	}
	abilities = filterAbilitiesByConstraints(abilities, model, filters)
	if normalized := ratio_setting.RoutingMatchModelName(model); len(abilities) == 0 && normalized != "" && normalized != model {
		err = DB.Where(commonGroupCol+" = ? and model = ? and enabled = ?", group, normalized, true).Order("priority DESC, weight DESC").Find(&abilities).Error
		if err != nil {
			return nil, err
		}
		abilities = filterAbilitiesByConstraints(abilities, model, filters)
	}
	abilities = lo.Filter(abilities, func(a Ability, _ int) bool { return !IsQualityBlocked(a.ChannelId, group) })
	availableAbilities := make([]Ability, 0, len(abilities))
	for _, ability := range abilities {
		if AutomationRejection(ability.ChannelId,false)!=""{continue}
		// HTTP 429 temporary blocks are only cleared by the recovery test.
		// Never let the normal request path dispatch to such a channel.
		if ability.Priority != nil && *ability.Priority < 0 || IsChannelMonitorChannelFused(ability.ChannelId) || IsChannelMonitorBalanceBlocked(ability.ChannelId) || IsChannelMonitorModelCircuitOpen(ability.ChannelId, model) {
			continue
		}
		availableAbilities = append(availableAbilities, ability)
	}
	abilities = availableAbilities
	if len(excludedChannelIDs) > 0 {
		untried := make([]Ability, 0, len(abilities))
		for _, ability := range abilities {
			if _, tried := excludedChannelIDs[ability.ChannelId]; !tried {
				untried = append(untried, ability)
			}
		}
		if len(untried) == 0 {
			return nil, nil
		}
		abilities = untried
	}
	channelIDs := lo.Map(abilities, func(item Ability, _ int) int { return item.ChannelId })
	var channels []Channel
	if len(channelIDs) > 0 {
		if err = DB.Where("id IN ? AND status = ? AND (priority IS NULL OR priority >= 0)", channelIDs, common.ChannelStatusEnabled).Find(&channels).Error; err != nil {
			return nil, err
		}
	}
	channelsByID := make(map[int]*Channel, len(channels))
	for i := range channels {
		channelsByID[channels[i].Id] = &channels[i]
	}
	enabledAbilities := make([]Ability, 0, len(abilities))
	dispatchCandidates := make([]MainFlowDispatchCandidate, 0, len(abilities))
	for _, ability := range abilities {
		candidate := channelsByID[ability.ChannelId]
		if candidate == nil {
			continue
		}
		priority := int64(0)
		if ability.Priority != nil {
			priority = *ability.Priority
		}
		pricing := getChannelMonitorPricingInfo(candidate, group, model)
		enabledAbilities = append(enabledAbilities, ability)
		dispatchCandidates = append(dispatchCandidates, MainFlowDispatchCandidate{
			ChannelId:      candidate.Id,
			Group:          group,
			ResponseTimeMs: candidate.ResponseTime,
			Balance:        candidate.Balance, BalanceUpdatedTime: candidate.BalanceUpdatedTime,
			ModelName:         model,
			Weight:            int(ability.Weight),
			EffectivePriority: priority,
			UpstreamRatio:     pricing.EffectiveCost,
			HasUpstreamRatio:  pricing.Exists,
		})
	}
	abilities = enabledAbilities
	if len(abilities) > 0 {
		priorities := make([]int64, 0)
		seen := make(map[int64]bool)
		for _, ability := range abilities {
			priority := int64(0)
			if ability.Priority != nil {
				priority = *ability.Priority
			}
			if !seen[priority] {
				seen[priority] = true
				priorities = append(priorities, priority)
			}
		}
		sort.Slice(priorities, func(i, j int) bool { return priorities[i] > priorities[j] })
		if retry >= len(priorities) {
			retry = len(priorities) - 1
		}
		targetPriority := priorities[retry]
		abilities = lo.Filter(abilities, func(ability Ability, _ int) bool {
			return ability.Priority == nil && targetPriority == 0 || ability.Priority != nil && *ability.Priority == targetPriority
		})
	}
	if allowedIDs := SelectMainFlowDispatchChannelIDs(dispatchCandidates, retry); len(allowedIDs) > 0 {
		abilities = lo.Filter(abilities, func(ability Ability, _ int) bool {
			_, ok := allowedIDs[ability.ChannelId]
			return ok
		})
	}
	channel := Channel{}
	if len(abilities) > 0 {
		// Randomly choose one
		weightSum := uint(0)
		for i, ability_ := range abilities {
			abilities[i].Weight = uint(automationWeight(ability_.ChannelId, int(ability_.Weight)+10))
			weightSum += abilities[i].Weight
		}
		// Randomly choose one
		weight := common.GetRandomInt(int(weightSum))
		for _, ability_ := range abilities {
			weight -= int(ability_.Weight)
			//log.Printf("weight: %d, ability weight: %d", weight, *ability_.Weight)
			if weight < 0 {
				channel.Id = ability_.ChannelId
				break
			}
		}
	} else {
		return nil, nil
	}
	selected := channelsByID[channel.Id]
	if selected == nil {
		return nil, gorm.ErrRecordNotFound
	}
	return selected, nil
}

func getDynamicPriorityChannel(group string, modelName string, retry int, filters []dto.ChannelFilter, excludedChannelIDs map[int]struct{}, req *DispatchRequest) (*Channel, error) {
	var abilities []Ability
	enabledChannelSubQuery := DB.Model(&Channel{}).
		Select("id").
		Where("status = ? AND (priority IS NULL OR priority >= 0)", common.ChannelStatusEnabled)
	err := DB.Model(&Ability{}).
		Where(commonGroupCol+" = ? and model = ? and enabled = ? and (priority IS NULL OR priority >= 0) and channel_id IN (?)", group, modelName, true, enabledChannelSubQuery).
		Find(&abilities).Error
	if err != nil {
		return nil, err
	}
	if normalized := ratio_setting.RoutingMatchModelName(modelName); len(abilities) == 0 && normalized != "" && normalized != modelName {
		if err = DB.Model(&Ability{}).
			Where(commonGroupCol+" = ? and model = ? and enabled = ? and (priority IS NULL OR priority >= 0) and channel_id IN (?)", group, normalized, true, enabledChannelSubQuery).
			Find(&abilities).Error; err != nil {
			return nil, err
		}
	}
	if len(abilities) == 0 {
		return nil, nil
	}

	channelIDs := lo.Map(abilities, func(item Ability, _ int) int { return item.ChannelId })
	var channels []Channel
	if err = DB.Where("id IN ? AND status = ?", channelIDs, common.ChannelStatusEnabled).Find(&channels).Error; err != nil {
		return nil, err
	}
	channelMap := make(map[int]*Channel, len(channels))
	for i := range channels {
		channelMap[channels[i].Id] = &channels[i]
	}
	type candidate struct {
		ability           Ability
		channel           *Channel
		effectivePriority int64
	}
	candidates := make([]candidate, 0, len(abilities))
	prioritySet := make(map[int64]struct{})
	for _, ability := range abilities {
		if why:=AutomationRejection(ability.ChannelId,false);why!=""{
			req.Trace(ability.ChannelId,"skip",why)
			continue
		}
		if _, tried := excludedChannelIDs[ability.ChannelId]; tried {
			req.Trace(ability.ChannelId, "skip", "already_tried")
			continue
		}
		if _, fused := GetChannelManualFuseState(ability.ChannelId); fused || IsQualityBlocked(ability.ChannelId, group) || IsChannelMonitorModelCircuitOpen(ability.ChannelId, modelName) {
			req.Trace(ability.ChannelId, "skip", "disabled_or_circuit")
			continue
		}
		channel := channelMap[ability.ChannelId]
		if channel == nil || channel.GetPriority() < 0 {
			req.Trace(ability.ChannelId, "skip", "priority_blocked")
			continue
		}
		if ok, _ := ChannelSatisfiesFilters(channel, modelName, filters); !ok {
			req.Trace(channel.Id, "skip", "unsupported")
			continue
		}
		if _, blocked := channel.GetMonitorTempBlockInfo(); blocked {
			req.Trace(ability.ChannelId, "skip", "cooldown")
			continue
		}
		configPriority := int64(0)
		if ability.Priority != nil {
			configPriority = *ability.Priority
		}
		effective := channelPriorityAfterRateLimit(ability.ChannelId, configPriority)
		if req != nil && req.Policy.Applies(group) {
			effective = GetChannelEffectivePriorityWithPriceBoost(channel.Id, channel.GetPriority(), 0)
		}
		if effective < 0 {
			req.Trace(ability.ChannelId, "skip", "priority_blocked")
			continue
		}
		candidates = append(candidates, candidate{
			ability:           ability,
			channel:           channel,
			effectivePriority: effective,
		})
		prioritySet[effective] = struct{}{}
	}
	if len(candidates) == 0 {
		return nil, nil
	}

	dispatchCandidates := make([]MainFlowDispatchCandidate, 0, len(candidates))
	for _, item := range candidates {
		pricing := getChannelMonitorPricingInfo(item.channel, group, modelName)
		dispatchCandidates = append(dispatchCandidates, MainFlowDispatchCandidate{
			ChannelId:      item.channel.Id,
			Group:          group,
			ResponseTimeMs: item.channel.ResponseTime,
			Balance:        item.channel.Balance, BalanceUpdatedTime: item.channel.BalanceUpdatedTime,
			ModelName:         modelName,
			Weight:            int(item.ability.Weight),
			EffectivePriority: item.effectivePriority,
			UpstreamRatio:     pricing.EffectiveCost,
			HasUpstreamRatio:  pricing.Exists,
		})
	}
	if req != nil && (req.Policy.Applies(group) || operation_setting.GetChannelMonitorSetting().DynamicPriorityEnabled) {
		return channelMap[selectDispatchChannel(dispatchCandidates, req)], nil
	}
	if allowedIds := SelectMainFlowDispatchChannelIDs(dispatchCandidates, retry); len(allowedIds) > 0 {
		filtered := make([]candidate, 0, len(candidates))
		prioritySet = make(map[int64]struct{})
		for _, item := range candidates {
			if _, ok := allowedIds[item.channel.Id]; !ok {
				continue
			}
			filtered = append(filtered, item)
			prioritySet[item.effectivePriority] = struct{}{}
		}
		if len(filtered) > 0 {
			candidates = filtered
		}
	}

	priorities := make([]int64, 0, len(prioritySet))
	for priority := range prioritySet {
		priorities = append(priorities, priority)
	}
	sort.Slice(priorities, func(i, j int) bool { return priorities[i] > priorities[j] })
	if retry >= len(priorities) {
		retry = len(priorities) - 1
	}
	targetPriority := priorities[retry]
	targetCandidates := make([]candidate, 0, len(candidates))
	totalWeight := 0
	for _, item := range candidates {
		if item.effectivePriority != targetPriority {
			continue
		}
		item.ability.Weight=uint(automationWeight(item.channel.Id,int(item.ability.Weight)+10))
		targetCandidates = append(targetCandidates, item)
		totalWeight += int(item.ability.Weight)
	}
	if len(targetCandidates) == 0 || totalWeight <= 0 {
		return nil, errors.New("channel not found")
	}
	randomWeight := common.GetRandomInt(totalWeight)
	for _, item := range targetCandidates {
		randomWeight -= int(item.ability.Weight)
		if randomWeight < 0 {
			return item.channel, nil
		}
	}
	return targetCandidates[0].channel, nil
}

// filterAbilitiesByConstraints applies the same predicate as the memory-cache
// path. A failed lookup fails closed only when a task-plugin identity is required.
func filterAbilitiesByConstraints(abilities []Ability, modelName string, filters []dto.ChannelFilter) []Ability {
	if len(abilities) == 0 {
		return nil
	}

	channelIds := make([]int, 0, len(abilities))
	seen := make(map[int]struct{}, len(abilities))
	for _, ability := range abilities {
		if _, ok := seen[ability.ChannelId]; ok {
			continue
		}
		seen[ability.ChannelId] = struct{}{}
		channelIds = append(channelIds, ability.ChannelId)
	}

	var channels []*Channel
	if err := DB.Where("id IN ?", channelIds).Find(&channels).Error; err != nil {
		if identityFilterRequiresKey(filters) {
			return nil
		}
		return abilities
	}

	channelsByID := make(map[int]*Channel, len(channels))
	for _, channel := range channels {
		channelsByID[channel.Id] = channel
	}

	filtered := make([]Ability, 0, len(abilities))
	for _, ability := range abilities {
		channel := channelsByID[ability.ChannelId]
		if ok, _ := ChannelSatisfiesFilters(channel, modelName, filters); ok {
			filtered = append(filtered, ability)
		}
	}
	return filtered
}

func identityFilterRequiresKey(filters []dto.ChannelFilter) bool {
	for _, filter := range filters {
		if filter.Kind == dto.FilterTaskPluginIdentity && filter.TaskPluginKey != "" {
			return true
		}
	}
	return false
}

func (channel *Channel) AddAbilities(tx *gorm.DB) error {
	models_ := strings.Split(channel.Models, ",")
	groups_ := strings.Split(channel.Group, ",")
	abilitySet := make(map[string]struct{})
	abilities := make([]Ability, 0, len(models_))
	for _, model := range models_ {
		for _, group := range groups_ {
			key := group + "|" + model
			if _, exists := abilitySet[key]; exists {
				continue
			}
			abilitySet[key] = struct{}{}
			ability := Ability{
				Group:     group,
				Model:     model,
				ChannelId: channel.Id,
				Enabled:   channel.Status == common.ChannelStatusEnabled,
				Priority:  channel.Priority,
				Weight:    uint(channel.GetWeight()),
				Tag:       channel.Tag,
			}
			abilities = append(abilities, ability)
		}
	}
	// choose DB or provided tx
	useDB := DB
	if tx != nil {
		useDB = tx
	}
	if len(abilities) == 0 {
		return applyChannelModelReviewAbilities(useDB, channel.Id)
	}
	for _, chunk := range lo.Chunk(abilities, 50) {
		err := useDB.Clauses(clause.OnConflict{DoNothing: true}).Create(&chunk).Error
		if err != nil {
			return err
		}
	}
	return applyChannelModelReviewAbilities(useDB, channel.Id)
}

func (channel *Channel) DeleteAbilities() error {
	return DB.Where("channel_id = ?", channel.Id).Delete(&Ability{}).Error
}

// UpdateAbilities updates abilities of this channel.
// Make sure the channel is completed before calling this function.
func (channel *Channel) UpdateAbilities(tx *gorm.DB) error {
	isNewTx := false
	// 如果没有传入事务，创建新的事务
	if tx == nil {
		tx = DB.Begin()
		if tx.Error != nil {
			return tx.Error
		}
		isNewTx = true
		defer func() {
			if r := recover(); r != nil {
				tx.Rollback()
			}
		}()
	}

	// First delete all abilities of this channel
	err := tx.Where("channel_id = ?", channel.Id).Delete(&Ability{}).Error
	if err != nil {
		if isNewTx {
			tx.Rollback()
		}
		return err
	}

	// Then add new abilities
	models_ := channel.GetModels()
	groups_ := strings.Split(channel.Group, ",")
	abilitySet := make(map[string]struct{})
	abilities := make([]Ability, 0, len(models_))
	for _, model := range models_ {
		for _, group := range groups_ {
			key := group + "|" + model
			if _, exists := abilitySet[key]; exists {
				continue
			}
			abilitySet[key] = struct{}{}
			ability := Ability{
				Group:     group,
				Model:     model,
				ChannelId: channel.Id,
				Enabled:   channel.Status == common.ChannelStatusEnabled,
				Priority:  channel.Priority,
				Weight:    uint(channel.GetWeight()),
				Tag:       channel.Tag,
			}
			abilities = append(abilities, ability)
		}
	}

	if len(abilities) > 0 {
		for _, chunk := range lo.Chunk(abilities, 50) {
			err = tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&chunk).Error
			if err != nil {
				if isNewTx {
					tx.Rollback()
				}
				return err
			}
		}
	}
	if err := applyChannelModelReviewAbilities(tx, channel.Id); err != nil {
		if isNewTx {
			tx.Rollback()
		}
		return err
	}

	// 如果是新创建的事务，需要提交
	if isNewTx {
		return tx.Commit().Error
	}

	return nil
}

func UpdateAbilityStatus(channelId int, status bool) error {
	if err := DB.Model(&Ability{}).Where("channel_id = ?", channelId).Select("enabled").Update("enabled", status).Error; err != nil {
		return err
	}
	return applyChannelModelReviewAbilities(DB, channelId)
}

func UpdateAbilityStatusByTag(tag string, status bool) error {
	var channelIDs []int
	if err := DB.Model(&Ability{}).Where("tag = ?", tag).Distinct("channel_id").Pluck("channel_id", &channelIDs).Error; err != nil {
		return err
	}
	if err := DB.Model(&Ability{}).Where("tag = ?", tag).Select("enabled").Update("enabled", status).Error; err != nil {
		return err
	}
	for _, channelID := range channelIDs {
		if err := applyChannelModelReviewAbilities(DB, channelID); err != nil {
			return err
		}
	}
	return nil
}

func UpdateAbilityByTag(tag string, newTag *string, priority *int64, weight *uint) error {
	ability := Ability{}
	if newTag != nil {
		ability.Tag = newTag
	}
	if priority != nil {
		ability.Priority = priority
	}
	if weight != nil {
		ability.Weight = *weight
	}
	return DB.Model(&Ability{}).Where("tag = ?", tag).Updates(ability).Error
}

var fixLock = sync.Mutex{}

func FixAbility() (int, int, error) {
	lock := fixLock.TryLock()
	if !lock {
		return 0, 0, common.NewMessage("A repair task is already running. Please try again later")
	}
	defer fixLock.Unlock()

	// truncate abilities table
	if common.UsingMainDatabase(common.DatabaseTypeSQLite) {
		err := DB.Exec("DELETE FROM abilities").Error
		if err != nil {
			common.SysLog(common.LogText("Delete abilities failed: %s", err.Error()))
			return 0, 0, err
		}
	} else {
		err := DB.Exec("TRUNCATE TABLE abilities").Error
		if err != nil {
			common.SysLog(common.LogText("Truncate abilities failed: %s", err.Error()))
			return 0, 0, err
		}
	}
	var channels []*Channel
	// Find all channels
	err := DB.Model(&Channel{}).Find(&channels).Error
	if err != nil {
		return 0, 0, err
	}
	if len(channels) == 0 {
		return 0, 0, nil
	}
	successCount := 0
	failCount := 0
	for _, chunk := range lo.Chunk(channels, 50) {
		ids := lo.Map(chunk, func(c *Channel, _ int) int { return c.Id })
		// Delete all abilities of this channel
		err = DB.Where("channel_id IN ?", ids).Delete(&Ability{}).Error
		if err != nil {
			common.SysLog(common.LogText("Delete abilities failed: %s", err.Error()))
			failCount += len(chunk)
			continue
		}
		// Then add new abilities
		for _, channel := range chunk {
			err = channel.AddAbilities(nil)
			if err != nil {
				common.SysLog(common.LogText("Add abilities for channel %d failed: %s", channel.Id, err.Error()))
				failCount++
			} else {
				successCount++
			}
		}
	}
	InitChannelCache()
	BumpSyncTopic(SyncTopicChannels)
	return successCount, failCount, nil
}
