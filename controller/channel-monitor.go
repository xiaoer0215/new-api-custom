package controller

import (
	"context"
	"fmt"
	"maps"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	operation_setting "github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
)

func getChannelMonitorQuery(c *gin.Context) model.ChannelMonitorQuery {
	setting := operation_setting.GetChannelMonitorSetting()
	slowThreshold, _ := strconv.ParseFloat(c.DefaultQuery("slow_threshold", strconv.FormatFloat(setting.SlowThresholdSeconds, 'f', -1, 64)), 64)
	failureThreshold, _ := strconv.ParseInt(c.DefaultQuery("failure_threshold", strconv.FormatInt(setting.FailureThreshold, 10)), 10, 64)
	onlyAbnormal, _ := strconv.ParseBool(c.DefaultQuery("only_abnormal", "false"))
	return model.ChannelMonitorQuery{
		Window:               validWindow(c.DefaultQuery("window", "24h")),
		SlowThresholdSeconds: slowThreshold,
		FailureThreshold:     failureThreshold,
		Keyword:              c.Query("keyword"),
		Group:                c.Query("group"),
		Model:                c.Query("model"),
		OnlyAbnormal:         onlyAbnormal,
	}
}

var channelCacheSnapshot struct {
	sync.Mutex
	at   time.Time
	data map[string]map[int]model.ChannelCacheUsage
}

func GetChannelCacheUsage(c *gin.Context) {
	s := &channelCacheSnapshot
	s.Lock()
	now := time.Now()
	if s.data == nil || now.Sub(s.at) >= time.Minute || now.YearDay() != s.at.YearDay() {
		ctx, cancel := context.WithTimeout(c.Request.Context(), 20*time.Second)
		data, err := model.ChannelCacheReport(ctx, now)
		cancel()
		if err != nil {
			s.Unlock()
			common.ApiError(c, err)
			return
		}
		s.data, s.at = data, now
	}
	result := s.data
	s.Unlock()
	common.ApiSuccess(c, result)
}

func GetChannelMonitorStatus(c *gin.Context) {
	status, err := model.BuildChannelMonitorStatus(getChannelMonitorQuery(c))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, status)
}

func ChannelMonitorTestAllChannels(c *gin.Context) {
	TestAllChannels(c)
}

type disableFailedModelsRequest struct {
	Window               string  `json:"window"`
	SlowThresholdSeconds float64 `json:"slow_threshold"`
	FailureThreshold     int64   `json:"failure_threshold"`
	ChannelIds           []int   `json:"channel_ids"`
	DryRun               bool    `json:"dry_run"`
}

func ChannelMonitorDisableFailedModels(c *gin.Context) {
	var req disableFailedModelsRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiError(c, err)
		return
	}
	query := model.ChannelMonitorQuery{
		Window:               validWindow(req.Window),
		SlowThresholdSeconds: req.SlowThresholdSeconds,
		FailureThreshold:     req.FailureThreshold,
	}
	result, err := model.DisableFailedChannelModels(query, req.ChannelIds, req.DryRun)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, result)
}

type recoverBlockedChannelsRequest struct {
	Window               string  `json:"window"`
	SlowThresholdSeconds float64 `json:"slow_threshold"`
	FailureThreshold     int64   `json:"failure_threshold"`
	ChannelIds           []int   `json:"channel_ids"`
}

type recoverBlockedChannelResult struct {
	ChannelId    int    `json:"channel_id"`
	ChannelName  string `json:"channel_name"`
	DispatchMode string `json:"dispatch_mode"`
	Recovered    bool   `json:"recovered"`
	Error        string `json:"error,omitempty"`
}

func ChannelMonitorRecoverBlockedChannels(c *gin.Context) {
	var req recoverBlockedChannelsRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiError(c, err)
		return
	}
	status, err := model.BuildChannelMonitorStatus(model.ChannelMonitorQuery{
		Window:               validWindow(req.Window),
		SlowThresholdSeconds: req.SlowThresholdSeconds,
		FailureThreshold:     req.FailureThreshold,
	})
	if err != nil {
		common.ApiError(c, err)
		return
	}
	selected := make(map[int]bool, len(req.ChannelIds))
	for _, id := range req.ChannelIds {
		if id > 0 {
			selected[id] = true
		}
	}
	channels, err := model.GetAllChannels(0, 0, true, false)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	channelByID := make(map[int]*model.Channel, len(channels))
	for _, channel := range channels {
		channelByID[channel.Id] = channel
	}
	testUserID, err := resolveChannelTestUserID(c)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	result := struct {
		Tested    int                           `json:"tested"`
		Recovered int                           `json:"recovered"`
		Failed    int                           `json:"failed"`
		Skipped   int                           `json:"skipped"`
		Items     []recoverBlockedChannelResult `json:"items"`
	}{Items: []recoverBlockedChannelResult{}}
	for _, stat := range status.Channels {
		if stat.DispatchMode != "rate_limit_429" && stat.DispatchMode != "balance_insufficient" && stat.DispatchMode != "matched_block" {
			continue
		}
		if len(selected) > 0 && !selected[stat.ChannelId] {
			continue
		}
		channel := channelByID[stat.ChannelId]
		if channel == nil {
			result.Skipped++
			continue
		}
		result.Tested++
		item := recoverBlockedChannelResult{
			ChannelId: stat.ChannelId, ChannelName: stat.ChannelName, DispatchMode: stat.DispatchMode,
		}
		recovered, testErr := testBlockedChannelForRecovery(context.Background(), channel, testUserID, stat.DispatchMode)
		item.Recovered = recovered
		if testErr != nil {
			item.Error = testErr.Error()
		}
		if recovered {
			result.Recovered++
		} else {
			result.Failed++
		}
		result.Items = append(result.Items, item)
	}
	common.ApiSuccess(c, result)
}

func testBlockedChannelForRecovery(ctx context.Context, channel *model.Channel, testUserID int, dispatchMode string) (bool, error) {
	if dispatchMode == "rate_limit_429" {
		return testOneChannelFor429Recovery(ctx, channel, testUserID)
	}
	if block, ok := model.GetChannelMonitorBalanceBlockInfo(channel.Id); ok && block.IsBalanceRecoveryCandidate() && channel.MonitorBalanceProtocol() != "" {
		if err := probeBalanceBlockedChannel(ctx, channel); err != nil {
			return false, err
		}
		if info, _ := channel.GetMonitorBalance403Info(); info.Blocked {
			err := model.RecordChannelMonitorBalance403Probe(channel.Id, nil, operation_setting.GetChannelMonitorSetting().Balance403FastProbeLimit, channel)
			return err == nil, err
		}
		err := restoreChannelMonitorAutoBlockedChannel(channel.Id)
		return err == nil, err
	}
	isStream := shouldUseStreamForAutomaticChannelTest(channel)
	execution := testChannelWithFallback(ctx, channel, testUserID, "", "", isStream)
	if execution.result.newAPIError != nil {
		recordChannelTestFailure(execution, channel, testUserID, isStream, 0)
		return false, fmt.Errorf("%s", execution.result.newAPIError.ErrorWithStatusCode())
	}
	if execution.result.localErr != nil {
		return false, execution.result.localErr
	}
	if err := restoreChannelMonitorAutoBlockedChannel(channel.Id); err != nil {
		return false, err
	}
	channel.UpdateResponseTime(0)
	return true, nil
}

type setChannelModelStatusRequest struct {
	ChannelId int    `json:"channel_id"`
	ModelName string `json:"model_name"`
	Enabled   bool   `json:"enabled"`
}

func ChannelMonitorSetModelStatus(c *gin.Context) {
	var req setChannelModelStatusRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiError(c, err)
		return
	}
	affected, err := model.SetChannelModelAbilityEnabled(req.ChannelId, req.ModelName, req.Enabled)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{
		"affected": affected,
	})
}

func ChannelMonitorGetSettings(c *gin.Context) {
	common.ApiSuccess(c, operation_setting.GetChannelMonitorSetting())
}

func saveChannelMonitorSettingOptions(setting *operation_setting.ChannelMonitorSetting) error {
	values := map[string]string{
		"channel_monitor_setting.priority_strategy":                      setting.PriorityStrategy,
		"channel_monitor_setting.dynamic_priority_enabled":               strconv.FormatBool(setting.DynamicPriorityEnabled),
		"channel_monitor_setting.dynamic_priority_window_minutes":        strconv.Itoa(setting.DynamicPriorityWindowMinutes),
		"channel_monitor_setting.dynamic_priority_reset_at":              strconv.FormatInt(setting.DynamicPriorityResetAt, 10),
		"channel_monitor_setting.dynamic_priority_failure_threshold":     strconv.FormatFloat(setting.DynamicPriorityFailureThreshold, 'f', -1, 64),
		"channel_monitor_setting.dynamic_priority_max_penalty":           strconv.FormatInt(setting.DynamicPriorityMaxPenalty, 10),
		"channel_monitor_setting.dynamic_priority_min_samples":           strconv.FormatInt(setting.DynamicPriorityMinSamples, 10),
		"channel_monitor_setting.dynamic_priority_min_errors":            strconv.FormatInt(setting.DynamicPriorityMinErrors, 10),
		"channel_monitor_setting.price_priority_enabled":                 strconv.FormatBool(setting.PricePriorityEnabled),
		"channel_monitor_setting.price_priority_max_boost":               strconv.FormatInt(setting.PricePriorityMaxBoost, 10),
		"channel_monitor_setting.slow_threshold_seconds":                 strconv.FormatFloat(setting.SlowThresholdSeconds, 'f', -1, 64),
		"channel_monitor_setting.failure_threshold":                      strconv.FormatInt(setting.FailureThreshold, 10),
		"channel_monitor_setting.high_balance_usd":                       strconv.FormatFloat(setting.HighBalanceUSD, 'f', -1, 64),
		"channel_monitor_setting.main_flow_enabled":                      strconv.FormatBool(setting.MainFlowEnabled),
		"channel_monitor_setting.main_flow_healthy_share":                strconv.Itoa(setting.MainFlowHealthyShare),
		"channel_monitor_setting.main_flow_degraded_share":               strconv.Itoa(setting.MainFlowDegradedShare),
		"channel_monitor_setting.main_flow_critical_share":               strconv.Itoa(setting.MainFlowCriticalShare),
		"channel_monitor_setting.main_flow_success_threshold":            strconv.FormatFloat(setting.MainFlowSuccessThreshold, 'f', -1, 64),
		"channel_monitor_setting.main_flow_critical_threshold":           strconv.FormatFloat(setting.MainFlowCriticalThreshold, 'f', -1, 64),
		"channel_monitor_setting.main_flow_slow_response_ms":             strconv.Itoa(setting.MainFlowSlowResponseMs),
		"channel_monitor_setting.main_flow_slow_level1_ms":               strconv.Itoa(setting.MainFlowSlowLevel1Ms),
		"channel_monitor_setting.main_flow_slow_level2_ms":               strconv.Itoa(setting.MainFlowSlowLevel2Ms),
		"channel_monitor_setting.main_flow_slow_level3_ms":               strconv.Itoa(setting.MainFlowSlowLevel3Ms),
		"channel_monitor_setting.main_flow_slow_level4_ms":               strconv.Itoa(setting.MainFlowSlowLevel4Ms),
		"channel_monitor_setting.main_flow_slow_block_ms":                strconv.Itoa(setting.MainFlowSlowBlockMs),
		"channel_monitor_setting.balance_insufficient_block_enabled":     strconv.FormatBool(setting.BalanceInsufficientBlockEnabled),
		"channel_monitor_setting.balance_insufficient_keywords":          "",
		"channel_monitor_setting.balance_403_failure_threshold":          strconv.Itoa(setting.Balance403FailureThreshold),
		"channel_monitor_setting.balance_403_failure_window_seconds":     strconv.Itoa(setting.Balance403FailureWindowSeconds),
		"channel_monitor_setting.balance_403_fast_probe_limit":           strconv.Itoa(setting.Balance403FastProbeLimit),
		"channel_monitor_setting.rate_limit_429_temporary_block_enabled": strconv.FormatBool(setting.RateLimit429TemporaryBlockEnabled),
	}
	balanceKeywords, err := common.Marshal(setting.BalanceInsufficientKeywords)
	if err != nil {
		return err
	}
	values["channel_monitor_setting.balance_insufficient_keywords"] = string(balanceKeywords)
	channelIds, err := common.Marshal(setting.MainFlowChannelIds)
	if err != nil {
		return err
	}
	values["channel_monitor_setting.main_flow_channel_ids"] = string(channelIds)
	secondaryChannelIds, err := common.Marshal(setting.SecondaryFlowChannelIds)
	if err != nil {
		return err
	}
	values["channel_monitor_setting.secondary_flow_channel_ids"] = string(secondaryChannelIds)
	latencyExemptModels, err := common.Marshal(setting.LatencyExemptModels)
	if err != nil {
		return err
	}
	values["channel_monitor_setting.latency_exempt_models"] = string(latencyExemptModels)
	channelResetAt, err := common.Marshal(setting.DynamicPriorityChannelResetAt)
	if err != nil {
		return err
	}
	values["channel_monitor_setting.dynamic_priority_channel_reset_at"] = string(channelResetAt)
	manualFuseUntil, err := common.Marshal(setting.ManualFuseChannelUntil)
	if err != nil {
		return err
	}
	values["channel_monitor_setting.manual_fuse_channel_until"] = string(manualFuseUntil)
	upstreamRules, err := common.Marshal(setting.UpstreamErrorMatchRules)
	if err != nil {
		return err
	}
	values["channel_monitor_setting.upstream_error_match_rules"] = string(upstreamRules)
	for key, value := range values {
		if err := model.UpdateOption(key, value); err != nil {
			return err
		}
	}
	return nil
}

func ChannelMonitorUpdateSettings(c *gin.Context) {
	var req operation_setting.ChannelMonitorSetting
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiError(c, err)
		return
	}
	operation_setting.UpdateChannelMonitorSetting(req)
	setting := operation_setting.GetChannelMonitorSetting()
	if err := saveChannelMonitorSettingOptions(setting); err != nil {
		common.ApiError(c, err)
		return
	}
	model.ResetChannelDynamicPriorityCache()
	model.InitChannelCache()
	common.ApiSuccess(c, setting)
}

func ChannelMonitorResetSettings(c *gin.Context) {
	setting := operation_setting.ResetChannelMonitorSetting()
	if err := saveChannelMonitorSettingOptions(setting); err != nil {
		common.ApiError(c, err)
		return
	}
	model.ResetChannelDynamicPriorityCache()
	model.InitChannelCache()
	common.ApiSuccess(c, setting)
}

type updateChannelMonitorPriorityRequest struct {
	ChannelId int   `json:"channel_id"`
	Priority  int64 `json:"priority"`
}

func ChannelMonitorUpdateChannelPriority(c *gin.Context) {
	var req updateChannelMonitorPriorityRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiError(c, err)
		return
	}
	if req.ChannelId <= 0 {
		common.ApiError(c, fmt.Errorf("invalid channel_id"))
		return
	}
	if err := model.UpdateChannelPriorityFromMonitor(req.ChannelId, req.Priority); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{
		"channel_id": req.ChannelId,
		"priority":   req.Priority,
	})
}

type updateChannelMonitorNameRequest struct {
	ChannelId int    `json:"channel_id"`
	Name      string `json:"name"`
}

func ChannelMonitorUpdateChannelName(c *gin.Context) {
	var req updateChannelMonitorNameRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiError(c, err)
		return
	}
	req.Name = strings.TrimSpace(req.Name)
	if req.ChannelId <= 0 {
		common.ApiError(c, fmt.Errorf("invalid channel_id"))
		return
	}
	if req.Name == "" {
		common.ApiError(c, fmt.Errorf("channel name cannot be empty"))
		return
	}
	if err := model.UpdateChannelNameFromMonitor(req.ChannelId, req.Name); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{
		"channel_id": req.ChannelId,
		"name":       req.Name,
	})
}

type resetChannelMonitorPriorityRequest struct {
	ChannelId          int  `json:"channel_id"`
	RestoreAutoBlocked bool `json:"restore_auto_blocked"`
}

func ChannelMonitorResetPriorityCache(c *gin.Context) {
	var req resetChannelMonitorPriorityRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiError(c, err)
		return
	}
	if req.ChannelId <= 0 {
		common.ApiError(c, fmt.Errorf("invalid channel_id"))
		return
	}
	_, autoDispatchBlocked := model.GetChannelMonitorBalanceBlockInfo(req.ChannelId)
	autoDispatchBlocked = autoDispatchBlocked || req.RestoreAutoBlocked
	resetAt, err := markChannelMonitorPriorityReset(req.ChannelId)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	model.ResetChannelDynamicPriorityCache()
	model.ResetGroupMonitorCache()
	if autoDispatchBlocked {
		// 余额不足/命中规则这类自动禁流是由最近错误日志触发的。
		// 重置时先写入该渠道 reset_at 过滤旧错误日志，再把优先级恢复到 100，
		// 否则 priority=-1 会导致“余额已处理但仍不能重新分流”。
		err = model.UpdateChannelPriorityFromMonitor(req.ChannelId, 100)
	} else {
		// 普通重置不恢复手动设置的永久禁流。
		err = model.ResetChannelStabilityPriorityTo100(req.ChannelId)
	}
	if err != nil {
		common.ApiError(c, err)
		return
	}
	model.InitChannelCache()
	common.ApiSuccess(c, gin.H{"reset": true, "channel_id": req.ChannelId, "reset_at": resetAt, "restored": autoDispatchBlocked})
}

func markChannelMonitorPriorityReset(channelId int) (int64, error) {
	setting := *operation_setting.GetChannelMonitorSetting()
	setting.DynamicPriorityChannelResetAt = maps.Clone(setting.DynamicPriorityChannelResetAt)
	if setting.DynamicPriorityChannelResetAt == nil {
		setting.DynamicPriorityChannelResetAt = map[string]int64{}
	}
	setting.DynamicPriorityResetAt = 0
	resetAt := time.Now().Unix()
	setting.DynamicPriorityChannelResetAt[strconv.Itoa(channelId)] = resetAt
	if err := saveChannelMonitorSettingOptions(&setting); err != nil {
		return 0, err
	}
	return resetAt, nil
}

func restoreChannelMonitorAutoBlockedChannel(channelId int) error {
	if _, err := markChannelMonitorPriorityReset(channelId); err != nil {
		return err
	}
	model.ResetChannelDynamicPriorityCache()
	model.ResetGroupMonitorCache()
	if err := model.RestoreChannelPriorityAutomatically(channelId); err != nil {
		return err
	}
	model.InitChannelCache()
	return nil
}

func restoreChannelMonitorBlockAfterSuccessfulTest(channel *model.Channel) {
	if channel == nil || channel.Id <= 0 {
		return
	}
	if block, blocked := model.GetChannelMonitorBalanceBlockInfo(channel.Id); !blocked ||
		(block.IsBalanceRecoveryCandidate() && channel.MonitorBalanceProtocol() != "") {
		return
	}
	if err := restoreChannelMonitorAutoBlockedChannel(channel.Id); err != nil {
		common.SysError(fmt.Sprintf("failed to restore temporary monitor block after successful channel test: channel_id=%d error=%v", channel.Id, err))
		return
	}
	common.SysLog(fmt.Sprintf("channel #%d passed the system test and its temporary monitor block was restored", channel.Id))
}

type fuseChannelMonitorRequest struct {
	ChannelId int   `json:"channel_id"`
	Minutes   int64 `json:"minutes"`
}

func ChannelMonitorFuseChannel(c *gin.Context) {
	var req fuseChannelMonitorRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiError(c, err)
		return
	}
	if req.ChannelId <= 0 {
		common.ApiError(c, fmt.Errorf("invalid channel_id"))
		return
	}
	setting := *operation_setting.GetChannelMonitorSetting()
	setting.ManualFuseChannelUntil = maps.Clone(setting.ManualFuseChannelUntil)
	if setting.ManualFuseChannelUntil == nil {
		setting.ManualFuseChannelUntil = map[string]int64{}
	}
	channelKey := strconv.Itoa(req.ChannelId)
	until := int64(0)
	if req.Minutes > 0 {
		until = time.Now().Add(time.Duration(req.Minutes) * time.Minute).Unix()
		setting.ManualFuseChannelUntil[channelKey] = until
	} else {
		delete(setting.ManualFuseChannelUntil, channelKey)
	}
	if err := saveChannelMonitorSettingOptions(&setting); err != nil {
		common.ApiError(c, err)
		return
	}
	model.InitChannelCache()
	common.ApiSuccess(c, gin.H{
		"channel_id": req.ChannelId,
		"fuse_until": until,
	})
}

type updateChannelMonitorUpstreamRatioRequest struct {
	ChannelId int     `json:"channel_id"`
	ModelName string  `json:"model_name"`
	Ratio     float64 `json:"ratio"`
}

type updateChannelMonitorUpstreamRatiosRequest struct {
	ChannelId int                `json:"channel_id"`
	Ratios    map[string]float64 `json:"ratios"`
}

func ChannelMonitorUpdateUpstreamRatio(c *gin.Context) {
	var req updateChannelMonitorUpstreamRatioRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiError(c, err)
		return
	}
	if req.ChannelId <= 0 {
		common.ApiError(c, fmt.Errorf("invalid channel_id"))
		return
	}
	if err := model.UpdateChannelMonitorUpstreamRatio(req.ChannelId, req.ModelName, req.Ratio); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{
		"channel_id": req.ChannelId,
		"model_name": req.ModelName,
		"ratio":      req.Ratio,
	})
}

func ChannelMonitorUpdateUpstreamRatios(c *gin.Context) {
	var req updateChannelMonitorUpstreamRatiosRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiError(c, err)
		return
	}
	if req.ChannelId <= 0 {
		common.ApiError(c, fmt.Errorf("invalid channel_id"))
		return
	}
	if err := model.UpdateChannelMonitorUpstreamRatios(req.ChannelId, req.Ratios, "upstream"); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{
		"channel_id": req.ChannelId,
		"count":      len(req.Ratios),
	})
}

func ChannelMonitorFetchUpstreamRatios(c *gin.Context) {
	FetchUpstreamRatios(c)
}

func ChannelMonitorUserStatus(c *gin.Context) {
	setting := operation_setting.GetChannelMonitorSetting()
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "200"))
	highBalanceUSD, _ := strconv.ParseFloat(c.DefaultQuery("high_balance_usd", strconv.FormatFloat(setting.HighBalanceUSD, 'f', -1, 64)), 64)
	status, err := model.BuildUserMonitorStatus(limit, highBalanceUSD)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, status)
}
