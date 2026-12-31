package service

import (
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
	"github.com/samber/hot"
)

func GetChannelConstraints(c *gin.Context) *dto.ChannelConstraints {
	if c == nil {
		return &dto.ChannelConstraints{}
	}
	if existing, ok := common.GetContextKeyType[*dto.ChannelConstraints](c, constant.ContextKeyChannelConstraints); ok && existing != nil {
		return existing
	}
	constraints := &dto.ChannelConstraints{}
	common.SetContextKey(c, constant.ContextKeyChannelConstraints, constraints)
	return constraints
}

func AppendTaskPluginIdentityFilter(c *gin.Context, pluginKey string) {
	if c == nil {
		return
	}
	channelTypes, pluginKeys := pinnedTaskPluginIdentities(c, pluginKey)
	filter := dto.ChannelFilter{
		Kind:                   dto.FilterTaskPluginIdentity,
		TaskPluginKey:          pluginKey,
		TaskPluginChannelTypes: channelTypes,
		TaskPluginKeys:         pluginKeys,
	}
	if c.Request != nil && c.Request.URL != nil {
		// An ordinary request may run on a plugin channel whose relay routes serve its path.
		filter.RequestPath = common.NormalizeRelayPath(c.Request.URL.Path)
	}
	GetChannelConstraints(c).AddFilter(filter)
}

type RetryParam struct {
	Ctx                      *gin.Context
	TokenGroup               string
	ModelName                string
	RequestPath              string
	RetryableMultiKeyChannel int
	Retry                    *int
	resetNextTry             bool
	avoidChannelID           int
}

const dispatchRequestKey = "channel_dispatch_request"

// BeginChannelDispatch owns the reservation across distribution, validation,
// upstream attempts and settlement. Callers defer the returned cleanup.
func BeginChannelDispatch(c *gin.Context) func() {
	req := &model.DispatchRequest{UserID: c.GetInt("id"), Policy: operation_setting.GetDispatchPolicy(), RequestID: c.GetString(common.RequestIdKey)}
	if c.Request != nil {
		req.Context = c.Request.Context()
	}
	c.Set(dispatchRequestKey, req)
	return func() {
		if req.AttemptStarted {
			endDispatchAdmission(c, req, "neutral")
		} else {
			endDispatchAdmission(c, req, "cancel")
		}
		req.Release()
		ReleaseChannelAffinitySelection(c)
	}
}

func CurrentChannelDispatch(c *gin.Context) *model.DispatchRequest {
	if c == nil {
		return nil
	}
	req, _ := common.GetContextKeyType[*model.DispatchRequest](c, dispatchRequestKey)
	return req
}

// A persistent WebSocket already owns its upstream connection. Refresh only
// that binding, without overwriting another connection's successful migration.
func TrackLockedChannelDispatch(c *gin.Context, channelID int, modelName, group string) {
	dispatch := CurrentChannelDispatch(c)
	if _, pinned, _ := GetChannelConstraints(c).ResolvedPin(); !pinned && prepareChannelAffinity(c, modelName, group) != "" {
		c.Set(ginKeyObservedAffinity, channelID)
		dispatch.Session = ChannelDispatchSession(c)
	}
	dispatch.Reserve(channelID)
}

// A broken stream has already delivered output. Leave the binding intact,
// but prefer a different peer for the next independent request.
var recentDispatchFailures = hot.NewHotCache[string, int](hot.LRU, 8192).WithTTL(time.Minute).Build()

func NoteDispatchFailure(c *gin.Context, channelID int) {
	if c == nil || channelID <= 0 || RequestPolicy(c).SessionMode != "prefer" || c.GetInt(ginKeyObservedAffinity) != channelID {
		return
	}
	if session := ChannelDispatchSession(c); session != "" {
		recentDispatchFailures.Set(session, channelID)
	}
}

func (p *RetryParam) GetRetry() int {
	if p.Retry == nil {
		return 0
	}
	return *p.Retry
}

func (p *RetryParam) SetRetry(retry int) {
	p.Retry = &retry
}

func (p *RetryParam) IncreaseRetry() {
	if p.resetNextTry {
		p.resetNextTry = false
		return
	}
	if p.Retry == nil {
		p.Retry = new(int)
	}
	*p.Retry++
}

func (p *RetryParam) ResetRetryNextTry() {
	p.resetNextTry = true
}

func (p *RetryParam) ExcludedChannelIDs() map[int]struct{} {
	if p == nil || p.Ctx == nil || p.Retry == nil {
		return nil
	}
	excluded := make(map[int]struct{})
	for _, raw := range p.Ctx.GetStringSlice("use_channel") {
		channelID, err := strconv.Atoi(raw)
		if err == nil && channelID > 0 && channelID != p.RetryableMultiKeyChannel {
			excluded[channelID] = struct{}{}
		}
	}
	return excluded
}

// CacheGetRandomSatisfiedChannel tries to get a random channel that satisfies the requirements.
// 尝试获取一个满足要求的随机渠道。
//
// For "auto" tokenGroup with cross-group Retry enabled:
// 对于启用了跨分组重试的 "auto" tokenGroup：
//
//   - Each group will exhaust all its priorities before moving to the next group.
//     每个分组会用完所有优先级后才会切换到下一个分组。
//
//   - Uses ContextKeyAutoGroupIndex to track current group index.
//     使用 ContextKeyAutoGroupIndex 跟踪当前分组索引。
//
//   - Uses ContextKeyAutoGroupRetryIndex to track the global Retry count when current group started.
//     使用 ContextKeyAutoGroupRetryIndex 跟踪当前分组开始时的全局重试次数。
//
//   - priorityRetry = Retry - startRetryIndex, represents the priority level within current group.
//     priorityRetry = Retry - startRetryIndex，表示当前分组内的优先级级别。
//
//   - When GetRandomSatisfiedChannel returns nil (priorities exhausted), moves to next group.
//     当 GetRandomSatisfiedChannel 返回 nil（优先级用完）时，切换到下一个分组。
//
// Example flow (2 groups, each with 2 priorities, RetryTimes=3):
// 示例流程（2个分组，每个有2个优先级，RetryTimes=3）：
//
//	Retry=0: GroupA, priority0 (startRetryIndex=0, priorityRetry=0)
//	         分组A, 优先级0
//
//	Retry=1: GroupA, priority1 (startRetryIndex=0, priorityRetry=1)
//	         分组A, 优先级1
//
//	Retry=2: GroupA exhausted → GroupB, priority0 (startRetryIndex=2, priorityRetry=0)
//	         分组A用完 → 分组B, 优先级0
//
//	Retry=3: GroupB, priority1 (startRetryIndex=2, priorityRetry=1)
//	         分组B, 优先级1
func CacheGetRandomSatisfiedChannel(param *RetryParam) (*model.Channel, string, error) {
	excludedChannelIDs := param.ExcludedChannelIDs()
	constraints := GetChannelConstraints(param.Ctx)
	if _, pinned, _ := constraints.ResolvedPin(); pinned {
		channel, group, failure := SelectChannelForRequest(param.Ctx, param.ModelName, param)
		if failure != nil {
			return nil, group, errors.New("pinned channel unavailable")
		}
		return channel, group, nil
	}
	dispatch := CurrentChannelDispatch(param.Ctx)
	dispatch.Release()
	if param.avoidChannelID > 0 && len(param.Ctx.GetStringSlice("use_channel")) == 0 {
		if excludedChannelIDs == nil {
			excludedChannelIDs = make(map[int]struct{})
		}
		// Try every allowed group before relaxing the soft exclusion. A
		// retry within the current request never relaxes its tried-channel set.
		excludedChannelIDs[param.avoidChannelID] = struct{}{}
		start := common.GetContextKeyInt(param.Ctx, constant.ContextKeyAutoGroupIndex)
		channel, group, err := param.selectEligibleChannel(excludedChannelIDs, dispatch)
		if channel != nil || err != nil {
			return channel, group, err
		}
		common.SetContextKey(param.Ctx, constant.ContextKeyAutoGroupIndex, start)
		delete(excludedChannelIDs, param.avoidChannelID)
		param.avoidChannelID = 0
	}
	return param.selectEligibleChannel(excludedChannelIDs, dispatch)
}

func (param *RetryParam) selectEligibleChannel(excludedChannelIDs map[int]struct{}, dispatch *model.DispatchRequest) (*model.Channel, string, error) {
	filters := GetChannelConstraints(param.Ctx).Filters
	affinityRetryOffset := param.Ctx.GetInt(ginKeyChannelAffinityRetryOffset)
	// The selector ranks the remaining candidates after removing tried channels.
	// Applying the attempt index again would skip the next eligible priority.
	if len(excludedChannelIDs) > 0 {
		affinityRetryOffset = param.GetRetry()
	}

	if param.TokenGroup == "auto" {
		userGroup := common.GetContextKeyString(param.Ctx, constant.ContextKeyUserGroup)
		autoGroups := GetRequestAutoGroups(param.Ctx, userGroup)
		if len(autoGroups) == 0 {
			return nil, param.TokenGroup, errors.New("auto groups is not enabled")
		}

		// startGroupIndex: the group index to start searching from
		// startGroupIndex: 开始搜索的分组索引
		startGroupIndex := 0
		crossGroupRetry := common.GetContextKeyBool(param.Ctx, constant.ContextKeyTokenCrossGroupRetry)

		if lastGroupIndex, exists := common.GetContextKey(param.Ctx, constant.ContextKeyAutoGroupIndex); exists {
			if idx, ok := lastGroupIndex.(int); ok {
				startGroupIndex = idx
			}
		}

		// A later group can still serve the model after an earlier lookup fails.
		var lookupErr error
		for i := startGroupIndex; i < len(autoGroups); i++ {
			autoGroup := autoGroups[i]
			// Calculate priorityRetry for current group
			// 计算当前分组的 priorityRetry
			groupRetry := param.GetRetry()
			// A new group starts from its highest priority without the affinity offset.
			if i > startGroupIndex {
				groupRetry = 0
			}
			priorityRetry := max(groupRetry-affinityRetryOffset, 0)
			logger.LogDebug(param.Ctx, "Auto selecting group: %s, priorityRetry: %d", autoGroup, priorityRetry)

			candidate, groupErr := model.SelectDispatchChannel(autoGroup, param.ModelName, priorityRetry, filters, excludedChannelIDs, dispatch)
			if groupErr != nil {
				lookupErr = groupErr
			}
			if groupErr != nil || candidate == nil {
				if !crossGroupRetry && (param.GetRetry() > 0 || param.avoidChannelID > 0 && model.IsChannelEnabledForGroupModel(autoGroup, param.ModelName, param.avoidChannelID)) {
					common.SetContextKey(param.Ctx, constant.ContextKeyAutoGroupIndex, i)
					return nil, autoGroup, groupErr
				}
				// Current group has no available channel for this model, try next group
				// 当前分组没有该模型的可用渠道，尝试下一个分组
				logger.LogDebug(param.Ctx, "No available channel in group %s for model %s at priorityRetry %d, trying next group", autoGroup, param.ModelName, priorityRetry)
				// 重置状态以尝试下一个分组
				common.SetContextKey(param.Ctx, constant.ContextKeyAutoGroupIndex, i+1)
				common.SetContextKey(param.Ctx, constant.ContextKeyAutoGroupRetryIndex, 0)
				// Reset retry counter so outer loop can continue for next group
				// 重置重试计数器，以便外层循环可以为下一个分组继续
				param.SetRetry(0)
				affinityRetryOffset = 0
				param.Ctx.Set(ginKeyChannelAffinityRetryOffset, 0)
				continue
			}
			common.SetContextKey(param.Ctx, constant.ContextKeyAutoGroup, autoGroup)
			logger.LogDebug(param.Ctx, "Auto selected group: %s", autoGroup)

			// Prepare state for next retry
			// 为下一次重试准备状态
			if crossGroupRetry && groupRetry >= common.RetryTimes {
				// Current group has exhausted all retries, prepare to switch to next group
				// This request still uses current group, but next retry will use next group
				// 当前分组已用完所有重试次数，准备切换到下一个分组
				// 本次请求仍使用当前分组，但下次重试将使用下一个分组
				logger.LogDebug(param.Ctx, "Current group %s retries exhausted (groupRetry=%d >= RetryTimes=%d), preparing switch to next group for next retry", autoGroup, groupRetry, common.RetryTimes)
				common.SetContextKey(param.Ctx, constant.ContextKeyAutoGroupIndex, i+1)
				// Reset retry counter so outer loop can continue for next group
				// 重置重试计数器，以便外层循环可以为下一个分组继续
				param.SetRetry(0)
				param.ResetRetryNextTry()
				param.Ctx.Set(ginKeyChannelAffinityRetryOffset, 0)
			} else {
				// Stay in current group, save current state
				// 保持在当前分组，保存当前状态
				common.SetContextKey(param.Ctx, constant.ContextKeyAutoGroupIndex, i)
			}
			dispatch.Reserve(candidate.Id)
			return candidate, autoGroup, nil
		}
		return nil, param.TokenGroup, lookupErr
	}

	channel, err := model.SelectDispatchChannel(param.TokenGroup, param.ModelName, max(param.GetRetry()-affinityRetryOffset, 0), filters, excludedChannelIDs, dispatch)
	if err != nil {
		return nil, param.TokenGroup, err
	}
	if channel != nil {
		dispatch.Reserve(channel.Id)
	}
	return channel, param.TokenGroup, nil
}

func pinnedTaskPluginIdentities(c *gin.Context, expected string) ([]int, []string) {
	if c == nil || expected == "" {
		return nil, nil
	}
	// A shared host endpoint and a native route several plugins declare both
	// admit a channel of any candidate.
	var generation *jsplugin.RoutingGeneration
	var candidates []*jsplugin.LoadedPlugin
	if value, exists := c.Get(jsplugin.ContextKeyPinnedEndpoint); exists {
		if pinned, ok := value.(jsplugin.PinnedEndpoint); ok && len(pinned.Candidates) > 1 {
			generation = pinned.Generation
			for _, candidate := range pinned.Candidates {
				candidates = append(candidates, candidate.Plugin)
			}
		}
	} else if value, exists := c.Get(jsplugin.ContextKeyPinnedRoute); exists {
		if pinned, ok := value.(jsplugin.PinnedRoute); ok && len(pinned.Candidates) > 1 {
			generation = pinned.Generation
			for _, candidate := range pinned.Candidates {
				candidates = append(candidates, candidate.Plugin)
			}
		}
	}
	if generation != nil {
		expectedFound := false
		channelTypes := make([]int, 0, len(candidates))
		pluginKeys := make([]string, 0, len(candidates))
		seen := make(map[int]struct{}, len(candidates))
		for _, candidate := range candidates {
			if candidate == nil {
				continue
			}
			if candidate.Meta.Key == expected {
				expectedFound = true
			}
			pluginKeys = append(pluginKeys, candidate.Meta.Key)
			for _, channelType := range candidate.Meta.ChannelTypes {
				if _, duplicate := seen[channelType]; duplicate {
					continue
				}
				seen[channelType] = struct{}{}
				channelTypes = append(channelTypes, channelType)
			}
		}
		if expectedFound {
			return channelTypes, pluginKeys
		}
	}
	value, exists := c.Get(jsplugin.ContextKeyPinnedPlugin)
	pinned, ok := value.(jsplugin.PinnedPlugin)
	if !exists || !ok || pinned.Generation == nil || pinned.Plugin == nil || pinned.Plugin.Meta.Key != expected {
		return nil, nil
	}
	channelTypes := make([]int, 0, len(pinned.Plugin.Meta.ChannelTypes))
	for _, channelType := range pinned.Plugin.Meta.ChannelTypes {
		if channelType == 0 || channelType == constant.ChannelTypeTaskPlugin {
			continue
		}
		channelTypes = append(channelTypes, channelType)
	}
	return channelTypes, []string{expected}
}

// ChannelSelectError explains why SelectChannelForRequest found no channel.
// Callers render it for their transport: the HTTP distributor localizes
// MessageID with its own helpers and the Responses WebSocket relay wraps it in
// a NewAPIError. Message is set instead of MessageID when the text is a fixed
// error code that clients match on.
type ChannelSelectError struct {
	StatusCode int
	Code       types.ErrorCode
	MessageID  string
	Params     map[string]any
	Message    string
	// FilterKind and Channel identify a candidate rejected by request filters.
	FilterKind dto.ChannelFilterKind
	Channel    *model.Channel
	// NoAvailableChannel lets the distributor log any plugins claiming the model.
	NoAvailableChannel bool
}

// SelectChannelForRequest resolves the channel for one attempt with the rules
// shared by the HTTP distributor and the Responses WebSocket relay: a pinned
// channel wins, then session affinity (first attempt only), then a random
// eligible channel; every candidate must satisfy the request's channel
// filters. The group the channel was chosen from is returned for auto-group
// callers. The caller still applies SetupContextForSelectedChannel.
func SelectChannelForRequest(c *gin.Context, modelName string, retry *RetryParam) (*model.Channel, string, *ChannelSelectError) {
	dispatch := CurrentChannelDispatch(c)
	if dispatch != nil {
		dispatch.Group, dispatch.Model = retry.TokenGroup, modelName
	}
	constraints := GetChannelConstraints(c)
	if pin, found, overridden := constraints.ResolvedPin(); found {
		for _, lost := range overridden {
			logger.LogWarn(c, common.LogText(
				"channel pin overridden: winning_source=%s winning_channel_id=%d overridden_source=%s overridden_channel_id=%d",
				pin.Source, pin.ChannelId, lost.Source, lost.ChannelId,
			))
		}
		channel, err := model.CacheGetChannel(pin.ChannelId)
		if err != nil {
			return nil, "", pinnedChannelUnavailable(pin, http.StatusBadRequest, i18n.MsgDistributorInvalidChannelId)
		}
		if channel.Status != common.ChannelStatusEnabled || model.IsQualityBlocked(channel.Id, retry.TokenGroup) {
			return nil, "", pinnedChannelUnavailable(pin, http.StatusForbidden, i18n.MsgDistributorChannelDisabled)
		}
		if ok, kind := model.ChannelSatisfiesFilters(channel, modelName, constraints.Filters); !ok {
			return nil, "", &ChannelSelectError{
				StatusCode: http.StatusBadRequest, Code: types.ErrorCode(kind), MessageID: i18n.MsgDistributorNoAvailableChannel,
				Params:     map[string]any{"Group": common.GetContextKeyString(c, constant.ContextKeyUsingGroup), "Model": modelName},
				FilterKind: kind, Channel: channel,
			}
		}
		// An existing task must stay with its owner, even when a token
		// pin on the same channel won the pin resolution.
		originTask := slices.ContainsFunc(constraints.Pins, func(p dto.ChannelPin) bool {
			return p.Source == dto.PinSourceOriginTask && p.ChannelId == channel.Id
		})
		if !originTask && !ReusableDispatchChannel(channel, modelName) {
			return nil, "", &ChannelSelectError{
				StatusCode: http.StatusServiceUnavailable, Code: types.ErrorCodeGetChannelFailed,
				MessageID: i18n.MsgDistributorNoAvailableChannel,
				Params:    map[string]any{"Group": retry.TokenGroup, "Model": modelName},
			}
		}
		if retry.TokenGroup == "auto" && (len(model.QualityBlockedGroups(channel.Id)) > 0 || dispatch != nil && dispatch.Policy != nil && dispatch.Policy.Enabled && len(dispatch.Policy.Groups) > 0) {
			userGroup := common.GetContextKeyString(c, constant.ContextKeyUserGroup)
			for _, g := range GetRequestAutoGroups(c, userGroup) {
				if !model.IsQualityBlocked(channel.Id, g) && model.IsChannelEnabledForGroupModel(g, modelName, channel.Id) {
					common.SetContextKey(c, constant.ContextKeyAutoGroup, g)
					if dispatch != nil {
						dispatch.Group = g
					}
					CurrentChannelDispatch(c).Reserve(channel.Id)
					return channel, g, nil
				}
			}
			return nil, "", pinnedChannelUnavailable(pin, http.StatusForbidden, i18n.MsgDistributorChannelDisabled)
		}
		CurrentChannelDispatch(c).Reserve(channel.Id)
		return channel, "", nil
	}

	usingGroup := retry.TokenGroup
	var channel *model.Channel
	var selectGroup string
	if retry.GetRetry() == 0 && len(c.GetStringSlice("use_channel")) == 0 {
		preferredChannelID, found, finish := beginChannelAffinitySelection(c, modelName, usingGroup)
		defer func() {
			if channel != nil {
				finish(channel.Id)
			} else {
				finish(0)
			}
		}()
		session := ChannelDispatchSession(c)
		if dispatch := CurrentChannelDispatch(c); dispatch != nil {
			dispatch.Session = session
		}
		if session != "" && RequestPolicy(c).SessionMode == "prefer" {
			if failed, ok, _ := recentDispatchFailures.Get(session); ok && (!found || failed == preferredChannelID) && !HasResponsesContinuation(c) {
				retry.avoidChannelID = failed
				dispatch.Trace(failed, "skip", "recent_failure")
				found = false
			}
		}
		if found {
			affinityUsable := false
			preferred, err := model.CacheGetChannel(preferredChannelID)
			affinitySatisfied := false
			if err == nil && preferred != nil && preferred.Status == common.ChannelStatusEnabled {
				affinitySatisfied, _ = model.ChannelSatisfiesFilters(preferred, modelName, constraints.Filters)
			}
			circuitOpen := affinitySatisfied && !ReusableDispatchChannel(preferred, modelName)
			if affinitySatisfied && !circuitOpen {
				if usingGroup == "auto" {
					userGroup := common.GetContextKeyString(c, constant.ContextKeyUserGroup)
					for index, g := range GetRequestAutoGroups(c, userGroup) {
						if !model.IsQualityBlocked(preferred.Id, g) && model.IsChannelEnabledForGroupModel(g, modelName, preferred.Id) {
							common.SetContextKey(c, constant.ContextKeyAutoGroupIndex, index)
							selectGroup = g
							common.SetContextKey(c, constant.ContextKeyAutoGroup, g)
							channel = preferred
							affinityUsable = true
							break
						}
					}
				} else if !model.IsQualityBlocked(preferred.Id, usingGroup) && model.IsChannelEnabledForGroupModel(usingGroup, modelName, preferred.Id) {
					channel = preferred
					selectGroup = usingGroup
					affinityUsable = true
				}
			}
			if affinityUsable && dispatch != nil {
				dispatch.Group = selectGroup
				if reason := dispatch.Admit(preferred.Id, true); reason != "" {
					if reason == "canceled" || RelayOutputStarted(c) || HasResponsesContinuation(c) || RequestPolicy(c).SessionMode == "strict" {
						channel = nil
						return nil, selectGroup, dispatchLimitError(reason)
					}
					channel = nil
					retry.avoidChannelID = preferred.Id
					dispatch.Trace(preferred.Id, "switch", reason)
				} else {
					AttachDispatchLeaseContext(c)
					dispatch.Sticky = true
				}
			}
			if affinityUsable && channel != nil {
				MarkChannelAffinityUsed(c, selectGroup, preferred.Id)
			}
			if !affinityUsable && dispatch != nil {
				dispatch.Trace(preferredChannelID, "skip", "affinity_unavailable")
			}
			if !affinityUsable && (RelayOutputStarted(c) || HasResponsesContinuation(c)) {
				if dispatch != nil {
					dispatch.BlockedReason = "stateful_session_binding_unavailable"
				}
				return nil, "", &ChannelSelectError{StatusCode: http.StatusServiceUnavailable, Message: "stateful_session_binding_unavailable"}
			}
			// A temporary circuit must not drop a strict binding for the next request.
			if !affinityUsable && RequestPolicy(c).SessionMode == "strict" {
				if dispatch != nil {
					dispatch.BlockedReason = "strict_session_binding_unavailable"
				}
				return nil, "", &ChannelSelectError{StatusCode: http.StatusServiceUnavailable, Message: "strict_session_binding_unavailable"}
			}
			if !affinityUsable && !circuitOpen && !ShouldKeepChannelAffinityOnChannelDisabled() {
				// Replace the disabled binding atomically after the new attempt
				// succeeds. A failed fallback must not erase the old owner.
				c.Set(ginKeyReplaceDisabledAffinity, true)
			}
		}
	}

	if channel == nil {
		var err error
		var configured bool
		channel, selectGroup, err = CacheGetRandomSatisfiedChannel(retry)
		if channel == nil && err == nil {
			groups := []string{usingGroup}
			if usingGroup == "auto" {
				groups = GetRequestAutoGroups(c, common.GetContextKeyString(c, constant.ContextKeyUserGroup))
			}
			configured, err = model.IsModelConfiguredForGroups(groups, modelName)
		}
		if err != nil {
			showGroup := usingGroup
			if usingGroup == "auto" {
				showGroup = fmt.Sprintf("auto(%s)", selectGroup)
			}
			return nil, selectGroup, &ChannelSelectError{
				StatusCode: http.StatusServiceUnavailable, Code: types.ErrorCodeModelNotFound, MessageID: i18n.MsgDistributorGetChannelFailed,
				Params: map[string]any{"Group": showGroup, "Model": modelName, "Error": err.Error()},
			}
		}
		if channel == nil {
			if dispatch != nil && dispatch.BlockedReason != "" {
				return nil, selectGroup, dispatchLimitError(dispatch.BlockedReason)
			}
			status, messageID := http.StatusNotFound, i18n.MsgDistributorModelNotFound
			if configured {
				status, messageID = http.StatusServiceUnavailable, i18n.MsgDistributorNoAvailableChannel
			}
			return nil, selectGroup, &ChannelSelectError{
				StatusCode: status, Code: types.ErrorCodeModelNotFound, MessageID: messageID,
				Params: map[string]any{"Group": usingGroup, "Model": modelName}, NoAvailableChannel: true,
			}
		}
	}
	if ok, kind := model.ChannelSatisfiesFilters(channel, modelName, constraints.Filters); !ok {
		return nil, selectGroup, &ChannelSelectError{
			StatusCode: http.StatusServiceUnavailable, Code: types.ErrorCodeModelNotFound, MessageID: i18n.MsgDistributorNoAvailableChannel,
			Params:     map[string]any{"Group": common.GetContextKeyString(c, constant.ContextKeyUsingGroup), "Model": modelName},
			FilterKind: kind, Channel: channel, NoAvailableChannel: true,
		}
	}
	CurrentChannelDispatch(c).Reserve(channel.Id)
	return channel, selectGroup, nil
}

// ReusableDispatchChannel checks live restrictions even for an existing binding.
func ReusableDispatchChannel(channel *model.Channel, modelName string) bool {
	if channel == nil || channel.Status != common.ChannelStatusEnabled || model.AutomationRejection(channel.Id,true)!="" {
		return false
	}
	_, fused := model.GetChannelManualFuseState(channel.Id)
	return !fused &&
		model.GetChannelEffectivePriorityWithPriceBoost(channel.Id, channel.GetPriority(), 0) >= 0 &&
		!model.IsChannelMonitorModelCircuitOpen(channel.Id, modelName)
}

// Origin-task pins report a fixed code so task polling can tell a retired
// channel from a malformed request.
func pinnedChannelUnavailable(pin dto.ChannelPin, statusCode int, messageID string) *ChannelSelectError {
	if pin.Source == dto.PinSourceOriginTask {
		return &ChannelSelectError{StatusCode: http.StatusBadRequest, Code: "origin_task_channel_disabled", Message: "origin_task_channel_disabled"}
	}
	return &ChannelSelectError{StatusCode: statusCode, MessageID: messageID}
}

// AppendUsedChannel records an attempted channel in the request's channel
// trail, which the retry log and the consume log's admin_info both read.
func AppendUsedChannel(c *gin.Context, channelID int) {
	c.Set("use_channel", append(c.GetStringSlice("use_channel"), fmt.Sprintf("%d", channelID)))
}
