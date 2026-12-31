package model

import (
	"errors"
	"fmt"
	"math/rand"
	"sort"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/logger"
	kitdto "github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
)

var group2model2channels map[string]map[string][]int // enabled channel
var channelsIDM map[int]*Channel                     // all channels include disabled
// channel2advancedCustomConfig caches parsed Advanced Custom (type 58) configs so
// path-aware selection avoids re-parsing JSON per request. Refreshed on full sync.
var channel2advancedCustomConfig map[int]*kitdto.AdvancedCustomConfig
var channelSyncLock sync.RWMutex

// channelCacheReloadLock runs one channel cache reload at a time, so a reload
// that read the database earlier never publishes over a later one.
var channelCacheReloadLock sync.Mutex

func InitChannelCache() {
	channelCacheReloadLock.Lock()
	defer channelCacheReloadLock.Unlock()
	if !common.MemoryCacheEnabled {
		InvalidatePricingCache()
		rebuildTaskAliasView()
		return
	}
	newChannelId2channel := make(map[int]*Channel)
	newChannel2advancedCustomConfig := make(map[int]*kitdto.AdvancedCustomConfig)
	var channels []*Channel
	DB.Find(&channels)
	for _, channel := range channels {
		newChannelId2channel[channel.Id] = channel
		if channel.Type == constant.ChannelTypeAdvancedCustom {
			if config := channel.GetOtherSettings().AdvancedCustom; config != nil {
				newChannel2advancedCustomConfig[channel.Id] = config
			}
		}
	}
	var abilities []*Ability
	DB.Where("enabled = ?", true).Find(&abilities)
	newGroup2model2channels := make(map[string]map[string][]int)
	for _, ability := range abilities {
		channel, ok := newChannelId2channel[ability.ChannelId]
		if !ok || channel.Status != common.ChannelStatusEnabled || channel.GetPriority() < 0 {
			continue
		}
		if ability.Priority != nil && *ability.Priority < 0 {
			continue
		}
		if ability.Group == "" || ability.Model == "" {
			continue
		}
		if _, ok := newGroup2model2channels[ability.Group]; !ok {
			newGroup2model2channels[ability.Group] = make(map[string][]int)
		}
		newGroup2model2channels[ability.Group][ability.Model] = append(
			newGroup2model2channels[ability.Group][ability.Model],
			ability.ChannelId,
		)
	}

	// sort by priority
	for group, model2channels := range newGroup2model2channels {
		for model, channels := range model2channels {
			candidateChannels := make([]*Channel, 0, len(channels))
			for _, channelId := range channels {
				if channel := newChannelId2channel[channelId]; channel != nil {
					candidateChannels = append(candidateChannels, channel)
				}
			}
			priceBoosts := calculateChannelPricePriorityBoosts(candidateChannels, group, model)
			sort.Slice(channels, func(i, j int) bool {
				left := newChannelId2channel[channels[i]]
				right := newChannelId2channel[channels[j]]
				return GetChannelEffectivePriorityWithPriceBoost(left.Id, left.GetPriority(), priceBoosts[left.Id]) >
					GetChannelEffectivePriorityWithPriceBoost(right.Id, right.GetPriority(), priceBoosts[right.Id])
			})
			newGroup2model2channels[group][model] = channels
		}
	}

	channelSyncLock.Lock()
	group2model2channels = newGroup2model2channels
	//channelsIDM = newChannelId2channel
	for i, channel := range newChannelId2channel {
		if channel.ChannelInfo.IsMultiKey {
			channel.Keys = channel.GetKeys()
			if channel.ChannelInfo.MultiKeyMode == constant.MultiKeyModePolling {
				if oldChannel, ok := channelsIDM[i]; ok {
					// 存在旧的渠道，如果是多key且轮询，保留轮询索引信息
					if oldChannel.ChannelInfo.IsMultiKey && oldChannel.ChannelInfo.MultiKeyMode == constant.MultiKeyModePolling {
						channel.ChannelInfo.MultiKeyPollingIndex = oldChannel.ChannelInfo.MultiKeyPollingIndex
					}
				}
			}
		}
	}
	channelsIDM = newChannelId2channel
	channel2advancedCustomConfig = newChannel2advancedCustomConfig
	channelSyncLock.Unlock()
	// Lock ordering: InvalidatePricingCache acquires updatePricingLock, and
	// GetPricing (holding updatePricingLock) nests channelSyncLock.RLock via
	// loadPricingAdvancedCustomConfigs. channelSyncLock MUST be released before
	// invalidating the pricing cache, otherwise the reversed order deadlocks.
	InvalidatePricingCache()
	rebuildTaskAliasView()
	common.SysLog("channels synced from database")
}

func SyncChannelCache(frequency int) {
	for {
		time.Sleep(time.Duration(frequency) * time.Second)
		common.SysLog(common.LogText("syncing channels from database"))
		InitChannelCache()
	}
}

func GetRandomSatisfiedChannel(group string, model string, retry int, filters []dto.ChannelFilter, excludedSets ...map[int]struct{}) (*Channel, error) {
	var excludedChannelIDs map[int]struct{}
	if len(excludedSets) > 0 {
		excludedChannelIDs = excludedSets[0]
	}
	return SelectDispatchChannel(group, model, retry, filters, excludedChannelIDs, nil)
}

// SelectDispatchChannel keeps diagnostic lookups (nil request) out of actual
// request pressure, and shares one routing policy with the database path.
func SelectDispatchChannel(group string, model string, retry int, filters []dto.ChannelFilter, excludedChannelIDs map[int]struct{}, req *DispatchRequest) (*Channel, error) {
	if req != nil {
		req.Group, req.Model = group, model
	}
	if req == nil || !req.Policy.Applies(group) {
		return pickDispatchChannel(group, model, retry, filters, excludedChannelIDs, req)
	}
	// Acquire outside the channel cache lock. Concurrent requests may have
	// taken the last slot after scoring. Retry only remaining candidates.
	excluded := make(map[int]struct{}, len(excludedChannelIDs))
	for id := range excludedChannelIDs {
		excluded[id] = struct{}{}
	}
	for {
		ch, err := pickDispatchChannel(group, model, retry, filters, excluded, req)
		if err != nil || ch == nil {
			return ch, err
		}
		if req.Admit(ch.Id, false) == "" {
			return ch, nil
		}
		req.Release()
		if req.BlockedReason == "canceled" {
			return nil, nil
		}
		excluded[ch.Id] = struct{}{}
	}
}

func pickDispatchChannel(group string, model string, retry int, filters []dto.ChannelFilter, excludedChannelIDs map[int]struct{}, req *DispatchRequest) (*Channel, error) {
	advanced := req != nil && req.Policy.Applies(group)
	if !common.MemoryCacheEnabled {
		if advanced || req != nil && operation_setting.GetChannelMonitorSetting().DynamicPriorityEnabled {
			return getDynamicPriorityChannel(group, model, retry, filters, excludedChannelIDs, req)
		}
		return GetChannel(group, model, retry, filters, excludedChannelIDs)
	}

	channelSyncLock.RLock()
	defer channelSyncLock.RUnlock()

	// First, try to find channels with the exact model name.
	original := group2model2channels[group][model]
	channels, _ := filterCandidateIDs(original, model, filters)
	if advanced && req.Policy.TraceEnabled && len(channels) != len(original) {
		req.traceFiltered(original, channels)
	}

	// If no channels found, try to find channels with the normalized model name.
	if len(channels) == 0 {
		normalizedModel := ratio_setting.RoutingMatchModelName(model)
		if normalizedModel != model {
			original = group2model2channels[group][normalizedModel]
			channels, _ = filterCandidateIDs(original, model, filters)
			if advanced && req.Policy.TraceEnabled && len(channels) != len(original) {
				req.traceFiltered(original, channels)
			}
		}
	}

	if len(channels) == 0 {
		return nil, nil
	}
	if advanced {
		for _, id := range channels {
			if _, ok := GetChannelManualFuseState(id); ok {
				req.Trace(id, "skip", "manual_fuse")
			}
		}
	}
	channels = filterChannelMonitorManualFusedIDs(channels)
	if len(channels) == 0 {
		return nil, nil
	}

	candidateChannels := make([]*Channel, 0, len(channels))
	for _, channelId := range channels {
		channel, ok := channelsIDM[channelId]
		if !ok {
			return nil, fmt.Errorf("数据库一致性错误，渠道# %d 不存在，请联系管理员修复", channelId)
		}
		candidateChannels = append(candidateChannels, channel)
	}
	priceBoosts := calculateChannelPricePriorityBoosts(candidateChannels, group, model)
	filteredChannels := make([]int, 0, len(channels))
	filteredCandidates := make([]*Channel, 0, len(candidateChannels))
	priorities := make(map[int]int64, len(channels))
	for _, channel := range candidateChannels {
		// A channel temporarily blocked after an upstream 429 is reserved for
		// the recovery probe. It must never be selected for a real request.
		if why:=AutomationRejection(channel.Id,false);why!=""{
			req.Trace(channel.Id,"skip",why)
			continue
		}
		if _, tried := excludedChannelIDs[channel.Id]; tried {
			req.Trace(channel.Id, "skip", "already_tried")
			continue
		}
		if channel.Status != common.ChannelStatusEnabled || IsQualityBlocked(channel.Id, group) || IsChannelMonitorModelCircuitOpen(channel.Id, model) {
			req.Trace(channel.Id, "skip", "disabled_or_circuit")
			continue
		}
		priority := GetChannelEffectivePriorityWithPriceBoost(channel.Id, channel.GetPriority(), priceBoosts[channel.Id])
		if priority < 0 {
			req.Trace(channel.Id, "skip", "priority_blocked")
			continue
		}
		priorities[channel.Id] = priority
		filteredChannels = append(filteredChannels, channel.Id)
		filteredCandidates = append(filteredCandidates, channel)
	}
	if len(filteredChannels) == 0 {
		return nil, nil
	}
	channels = filteredChannels
	candidateChannels = filteredCandidates
	if len(channels) == 1 && !advanced {
		req.Reserve(candidateChannels[0].Id)
		return candidateChannels[0], nil
	}

	dispatchCandidates := make([]MainFlowDispatchCandidate, 0, len(candidateChannels))
	for _, channel := range candidateChannels {
		pricing := getChannelMonitorPricingInfo(channel, group, model)
		dispatchCandidates = append(dispatchCandidates, MainFlowDispatchCandidate{
			ChannelId:      channel.Id,
			Group:          group,
			ResponseTimeMs: channel.ResponseTime,
			Balance:        channel.Balance, BalanceUpdatedTime: channel.BalanceUpdatedTime,
			ModelName:         model,
			Weight:            channel.GetWeight(),
			EffectivePriority: priorities[channel.Id],
			UpstreamRatio:     pricing.EffectiveCost,
			HasUpstreamRatio:  pricing.Exists,
		})
	}
	if advanced || req != nil && operation_setting.GetChannelMonitorSetting().DynamicPriorityEnabled {
		return channelsIDM[selectDispatchChannel(dispatchCandidates, req)], nil
	}
	if allowedIds := SelectMainFlowDispatchChannelIDs(dispatchCandidates, retry); len(allowedIds) > 0 {
		selectedChannels := make([]int, 0, len(channels))
		selectedCandidates := make([]*Channel, 0, len(candidateChannels))
		for _, channel := range candidateChannels {
			if _, ok := allowedIds[channel.Id]; !ok {
				continue
			}
			selectedChannels = append(selectedChannels, channel.Id)
			selectedCandidates = append(selectedCandidates, channel)
		}
		if len(selectedChannels) > 0 {
			channels = selectedChannels
			candidateChannels = selectedCandidates
		}
	}
	if len(channels) == 1 {
		return candidateChannels[0], nil
	}

	uniquePriorities := make(map[int]bool)
	for _, channelId := range channels {
		uniquePriorities[int(priorities[channelId])] = true
	}
	var sortedUniquePriorities []int
	for priority := range uniquePriorities {
		sortedUniquePriorities = append(sortedUniquePriorities, priority)
	}
	sort.Sort(sort.Reverse(sort.IntSlice(sortedUniquePriorities)))

	if retry >= len(uniquePriorities) {
		retry = len(uniquePriorities) - 1
	}
	targetPriority := int64(sortedUniquePriorities[retry])

	// get the priority for the given retry number
	var targetChannels []*Channel
	for _, channelId := range channels {
		if channel, ok := channelsIDM[channelId]; ok {
			if priorities[channel.Id] == targetPriority {
				targetChannels = append(targetChannels, channel)
			}
		} else {
			return nil, fmt.Errorf("数据库一致性错误，渠道# %d 不存在，请联系管理员修复", channelId)
		}
	}

	if len(targetChannels) == 0 {
		return nil, errors.New(fmt.Sprintf("no channel found, group: %s, model: %s, priority: %d", group, model, targetPriority))
	}

	return PickWeightedChannel(targetChannels)
}

// PickWeightedChannel selects among channels at the same priority. A set
// with only zero weights is distributed uniformly.
func PickWeightedChannel(targetChannels []*Channel) (*Channel, error) {
	if len(targetChannels) == 0 {
		return nil, errors.New("no channel found")
	}
	sumWeight := 0
	for _, channel := range targetChannels {
		sumWeight += channel.GetWeight()
	}
	// smoothing factor and adjustment
	smoothingFactor := 1
	smoothingAdjustment := 0

	if sumWeight == 0 {
		// when all channels have weight 0, set sumWeight to the number of channels and set smoothing adjustment to 100
		// each channel's effective weight = 100
		sumWeight = len(targetChannels) * 100
		smoothingAdjustment = 100
	} else if sumWeight/len(targetChannels) < 10 {
		// when the average weight is less than 10, set smoothing factor to 100
		smoothingFactor = 100
	}

	// Calculate the total weight of all channels up to endIdx
	totalWeight := sumWeight * smoothingFactor
	var adjusted []int
	if snapshot:=automationControlSnapshot.Load();snapshot!=nil && len(*snapshot)>0 {
		adjusted=make([]int,len(targetChannels))
		totalWeight=0
		for i,channel:=range targetChannels {
			adjusted[i]=automationWeight(channel.Id,channel.GetWeight()*smoothingFactor+smoothingAdjustment)
			totalWeight+=adjusted[i]
		}
	}

	// Generate a random value in the range [0, totalWeight)
	randomWeight := rand.Intn(totalWeight)

	// Find a channel based on its weight
	for i, channel := range targetChannels {
		if adjusted!=nil{
			randomWeight-=adjusted[i]
		}else{
			randomWeight -= channel.GetWeight()*smoothingFactor + smoothingAdjustment
		}
		if randomWeight < 0 {
			return channel, nil
		}
	}
	// return null if no channel is not found
	return nil, errors.New("channel not found")
}

func CacheGetChannel(id int) (*Channel, error) {
	if !common.MemoryCacheEnabled {
		return GetChannelById(id, true)
	}
	channelSyncLock.RLock()
	defer channelSyncLock.RUnlock()

	c, ok := channelsIDM[id]
	if !ok {
		return nil, fmt.Errorf("channel #%d no longer exists", id)
	}
	return c, nil
}

func CacheGetChannelInfo(id int) (*ChannelInfo, error) {
	if !common.MemoryCacheEnabled {
		channel, err := GetChannelById(id, true)
		if err != nil {
			return nil, err
		}
		return &channel.ChannelInfo, nil
	}
	channelSyncLock.RLock()
	defer channelSyncLock.RUnlock()

	c, ok := channelsIDM[id]
	if !ok {
		return nil, fmt.Errorf("channel #%d no longer exists", id)
	}
	return &c.ChannelInfo, nil
}

func CacheUpdateChannelStatus(id int, status int) {
	if !common.MemoryCacheEnabled {
		return
	}
	channelSyncLock.Lock()
	defer channelSyncLock.Unlock()
	if channel, ok := channelsIDM[id]; ok {
		channel.Status = status
	}
	if status != common.ChannelStatusEnabled {
		// delete the channel from group2model2channels
		for group, model2channels := range group2model2channels {
			for model, channels := range model2channels {
				for i, channelId := range channels {
					if channelId == id {
						// remove the channel from the slice
						group2model2channels[group][model] = append(channels[:i], channels[i+1:]...)
						break
					}
				}
			}
		}
	}
}

func CacheUpdateChannel(channel *Channel) {
	if !common.MemoryCacheEnabled {
		return
	}
	channelSyncLock.Lock()
	if channel == nil {
		channelSyncLock.Unlock()
		return
	}

	if channelsIDM == nil {
		channelsIDM = make(map[int]*Channel)
	}
	if oldChannel, ok := channelsIDM[channel.Id]; ok {
		logger.LogDebug(nil, "CacheUpdateChannel before: id=%d, name=%s, status=%d, polling_index=%d", channel.Id, channel.Name, channel.Status, oldChannel.ChannelInfo.MultiKeyPollingIndex)
	}
	channelsIDM[channel.Id] = channel
	if channel2advancedCustomConfig == nil {
		channel2advancedCustomConfig = make(map[int]*kitdto.AdvancedCustomConfig)
	}
	delete(channel2advancedCustomConfig, channel.Id)
	if channel.Type == constant.ChannelTypeAdvancedCustom {
		if config := channel.GetOtherSettings().AdvancedCustom; config != nil {
			channel2advancedCustomConfig[channel.Id] = config
		}
	}
	logger.LogDebug(nil, "CacheUpdateChannel after: id=%d, name=%s, status=%d, polling_index=%d", channel.Id, channel.Name, channel.Status, channel.ChannelInfo.MultiKeyPollingIndex)
	// Lock ordering: do NOT hold channelSyncLock while calling
	// InvalidatePricingCache. GetPricing acquires updatePricingLock first and then
	// channelSyncLock.RLock (via loadPricingAdvancedCustomConfigs); acquiring
	// updatePricingLock while holding channelSyncLock would be an AB-BA deadlock.
	channelSyncLock.Unlock()
	InvalidatePricingCache()
}
