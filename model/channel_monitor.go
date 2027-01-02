package model

import (
	"fmt"
	"math"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting"
	operation_setting "github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"gorm.io/gorm"
)

type ChannelMonitorQuery struct {
	Window               string
	SlowThresholdSeconds float64
	FailureThreshold     int64
	Keyword              string
	Group                string
	Model                string
	OnlyAbnormal         bool
}

type ChannelMonitorSummary struct {
	ChannelCount         int64   `json:"channel_count"`
	EnabledCount         int64   `json:"enabled_count"`
	SuccessCount         int64   `json:"success_count"`
	ErrorCount           int64   `json:"error_count"`
	TotalCount           int64   `json:"total_count"`
	SuccessRate          float64 `json:"success_rate"`
	FailedChannelCount   int64   `json:"failed_channel_count"`
	SlowChannelCount     int64   `json:"slow_channel_count"`
	TodayCount           int64   `json:"today_count"`
	TodayQuota           int64   `json:"today_quota"`
	SlowThresholdSeconds float64 `json:"slow_threshold_seconds"`
	FailureThreshold     int64   `json:"failure_threshold"`
	Window               string  `json:"window"`
	UpdatedAt            int64   `json:"updated_at"`
}

type ChannelMonitorChannelStats struct {
	ChannelId             int          `json:"channel_id"`
	ChannelName           string       `json:"channel_name"`
	ChannelType           int          `json:"channel_type"`
	ChannelStatus         int          `json:"channel_status"`
	BaseURL               string       `json:"base_url"`
	Group                 string       `json:"group"`
	Models                string       `json:"models"`
	Tag                   string       `json:"tag"`
	SuccessCount          int64        `json:"success_count"`
	ErrorCount            int64        `json:"error_count"`
	TotalCount            int64        `json:"total_count"`
	SuccessRate           float64      `json:"success_rate"`
	AvgUseTime            float64      `json:"avg_use_time"`
	TodayCount            int64        `json:"today_count"`
	TodayQuota            int64        `json:"today_quota"`
	UsedQuota             int64        `json:"used_quota"`
	ResponseTime          int          `json:"response_time"`
	TestTime              int64        `json:"test_time"`
	LastSeenAt            int64        `json:"last_seen_at"`
	LastRequestAt         int64        `json:"last_request_at"`
	LastErrorAt           int64        `json:"last_error_at"`
	LastError             string       `json:"last_error"`
	Status                string       `json:"status"`
	FailedModelCount      int          `json:"failed_model_count"`
	ErrorModels           []string     `json:"error_models"`
	RecentSuccessCount    int64        `json:"recent_success_count"`
	RecentErrorCount      int64        `json:"recent_error_count"`
	RecentTotalCount      int64        `json:"recent_total_count"`
	RecentSuccessRate     float64      `json:"recent_success_rate"`
	Trend                 []BucketStat `json:"trend"`
	ConfigPriority        int64        `json:"config_priority"`
	EffectivePriority     int64        `json:"effective_priority"`
	PriorityPenalty       int64        `json:"priority_penalty"`
	PricePriorityBoost    int64        `json:"price_priority_boost"`
	PricingModel          string       `json:"pricing_model"`
	CostMode              string       `json:"cost_mode"`
	UpstreamCostSource    string       `json:"upstream_cost_source"`
	ModelRatio            float64      `json:"model_ratio"`
	GroupRatio            float64      `json:"group_ratio"`
	EffectiveCost         float64      `json:"effective_cost"`
	MainFlow              bool         `json:"main_flow"`
	FlowRole              string       `json:"flow_role"`
	DispatchMode          string       `json:"dispatch_mode"`
	DispatchModeLabel     string       `json:"dispatch_mode_label"`
	TrafficShare          int          `json:"traffic_share"`
	DispatchReason        string       `json:"dispatch_reason"`
	DispatchScore         float64      `json:"dispatch_score"`
	DispatchBlockRule     string       `json:"dispatch_block_rule"`
	DispatchBlockCode     int          `json:"dispatch_block_code"`
	DispatchBlockKeywords []string     `json:"dispatch_block_keywords"`
	DispatchSuccessRate   float64      `json:"dispatch_success_rate"`
	DispatchAvgUseTimeMs  int          `json:"dispatch_avg_use_time_ms"`
	RecoverySuccessCount  int64        `json:"recovery_success_count"`
	RecoveryErrorCount    int64        `json:"recovery_error_count"`
	RecoveryTotalCount    int64        `json:"recovery_total_count"`
	RecoverySuccessRate   float64      `json:"recovery_success_rate"`
	RecoveryAvgUseTimeMs  int          `json:"recovery_avg_use_time_ms"`
	ManualFuseUntil       int64        `json:"manual_fuse_until"`
	ManualFused           bool         `json:"manual_fused"`
	HealthState           string       `json:"health_state"`
	PausedModels          []string     `json:"paused_models,omitempty"`
	ConsecutiveFailures   int          `json:"consecutive_failures"`
	ConsecutiveEmpty      int          `json:"consecutive_empty_responses"`
	ConsecutiveSuccesses  int          `json:"consecutive_successes"`
	LastSuccessAt         int64        `json:"last_success_at"`
}

type ChannelMonitorFailedChannel struct {
	ChannelId        int      `json:"channel_id"`
	ChannelName      string   `json:"channel_name"`
	ChannelType      int      `json:"channel_type"`
	ChannelStatus    int      `json:"channel_status"`
	BaseURL          string   `json:"base_url"`
	SuccessCount     int64    `json:"success_count"`
	ErrorCount       int64    `json:"error_count"`
	TotalCount       int64    `json:"total_count"`
	SuccessRate      float64  `json:"success_rate"`
	AvgUseTime       float64  `json:"avg_use_time"`
	FailedModelCount int      `json:"failed_model_count"`
	ErrorModels      []string `json:"error_models"`
	LastErrorAt      int64    `json:"last_error_at"`
	LastError        string   `json:"last_error"`
	Status           string   `json:"status"`
	DispatchMode     string   `json:"dispatch_mode"`
}

type ChannelMonitorFailedModel struct {
	ChannelId      int     `json:"channel_id"`
	ChannelName    string  `json:"channel_name"`
	ChannelType    int     `json:"channel_type"`
	ChannelStatus  int     `json:"channel_status"`
	BaseURL        string  `json:"base_url"`
	ModelName      string  `json:"model_name"`
	AbilityEnabled bool    `json:"ability_enabled"`
	SuccessCount   int64   `json:"success_count"`
	ErrorCount     int64   `json:"error_count"`
	TotalCount     int64   `json:"total_count"`
	SuccessRate    float64 `json:"success_rate"`
	AvgUseTime     float64 `json:"avg_use_time"`
	LastErrorAt    int64   `json:"last_error_at"`
	LastError      string  `json:"last_error"`
	Status         string  `json:"status"`
}

type ChannelMonitorStatus struct {
	Summary         ChannelMonitorSummary           `json:"summary"`
	Channels        []*ChannelMonitorChannelStats   `json:"channels"`
	Groups          []*ChannelMonitorGroupStats     `json:"groups"`
	FailedChannels  []*ChannelMonitorFailedChannel  `json:"failed_channels"`
	FailedModels    []*ChannelMonitorFailedModel    `json:"failed_models"`
	DynamicPriority []ChannelDynamicPriorityStat    `json:"dynamic_priority"`
	ErrorReasons    []ChannelMonitorErrorReasonStat `json:"error_reasons"`
	Window          string                          `json:"window"`
	UpdatedAt       int64                           `json:"updated_at"`
}

type ChannelMonitorErrorReasonStat struct {
	Reason      string `json:"reason"`
	Count       int64  `json:"count"`
	ChannelId   int    `json:"channel_id"`
	ChannelName string `json:"channel_name"`
	ModelName   string `json:"model_name"`
	LastAt      int64  `json:"last_at"`
	Sample      string `json:"sample"`
}

type ChannelModelPair struct {
	ChannelId int    `json:"channel_id"`
	ModelName string `json:"model_name"`
}

type DisableFailedChannelModelsResult struct {
	Matched          int64              `json:"matched"`
	Disabled         int64              `json:"disabled"`
	Skipped          int64              `json:"skipped"`
	DryRun           bool               `json:"dry_run"`
	FailureThreshold int64              `json:"failure_threshold"`
	Window           string             `json:"window"`
	Items            []ChannelModelPair `json:"items"`
}

type ChannelDynamicPriorityStat struct {
	ChannelId             int      `json:"channel_id"`
	ChannelName           string   `json:"channel_name"`
	SuccessCount          int64    `json:"success_count"`
	ErrorCount            int64    `json:"error_count"`
	TotalCount            int64    `json:"total_count"`
	FailureRate           float64  `json:"failure_rate"`
	FailureStatsMatured   bool     `json:"failure_stats_matured"`
	ImmediateFailure      bool     `json:"immediate_failure"`
	EffectiveSuccessRate  float64  `json:"effective_success_rate"`
	Penalty               int64    `json:"penalty"`
	PriceBoost            int64    `json:"price_boost"`
	ConfigPriority        int64    `json:"config_priority"`
	EffectivePriority     int64    `json:"effective_priority"`
	PricingModel          string   `json:"pricing_model"`
	CostMode              string   `json:"cost_mode"`
	BaseURL               string   `json:"base_url"`
	UpstreamCostSource    string   `json:"upstream_cost_source"`
	EffectiveCost         float64  `json:"effective_cost"`
	AvgUseTimeMs          int      `json:"avg_use_time_ms"`
	MainFlow              bool     `json:"main_flow"`
	FlowRole              string   `json:"flow_role"`
	DispatchMode          string   `json:"dispatch_mode"`
	DispatchModeLabel     string   `json:"dispatch_mode_label"`
	PausedModels          []string `json:"paused_models,omitempty"`
	TrafficShare          int      `json:"traffic_share"`
	DispatchReason        string   `json:"dispatch_reason"`
	DispatchScore         float64  `json:"dispatch_score"`
	DispatchBlockRule     string   `json:"dispatch_block_rule"`
	DispatchBlockCode     int      `json:"dispatch_block_code"`
	DispatchBlockKeywords []string `json:"dispatch_block_keywords"`
	RecoverySuccessCount  int64    `json:"recovery_success_count"`
	RecoveryErrorCount    int64    `json:"recovery_error_count"`
	RecoveryTotalCount    int64    `json:"recovery_total_count"`
	RecoverySuccessRate   float64  `json:"recovery_success_rate"`
	RecoveryAvgUseTimeMs  int      `json:"recovery_avg_use_time_ms"`
	ManualFuseUntil       int64    `json:"manual_fuse_until"`
	ManualFused           bool     `json:"manual_fused"`
}

type ChannelMainFlowScheduleInfo struct {
	ChannelId            int     `json:"channel_id"`
	MainFlow             bool    `json:"main_flow"`
	FlowRole             string  `json:"flow_role"`
	DispatchMode         string  `json:"dispatch_mode"`
	DispatchModeLabel    string  `json:"dispatch_mode_label"`
	TrafficShare         int     `json:"traffic_share"`
	DispatchReason       string  `json:"dispatch_reason"`
	ScheduleScore        float64 `json:"schedule_score"`
	LatencyScore         float64 `json:"latency_score"`
	SuccessRate          float64 `json:"success_rate"`
	AvgUseTimeMs         int     `json:"avg_use_time_ms"`
	SuccessCount         int64   `json:"success_count"`
	ErrorCount           int64   `json:"error_count"`
	TotalCount           int64   `json:"total_count"`
	HasStats             bool    `json:"has_stats"`
	RecoverySuccessCount int64   `json:"recovery_success_count"`
	RecoveryErrorCount   int64   `json:"recovery_error_count"`
	RecoveryTotalCount   int64   `json:"recovery_total_count"`
	RecoverySuccessRate  float64 `json:"recovery_success_rate"`
	RecoveryAvgUseTimeMs int     `json:"recovery_avg_use_time_ms"`
}

type channelMonitorRecoveryStat struct {
	SuccessCount int64
	ErrorCount   int64
	TotalCount   int64
	SuccessRate  float64
	AvgUseTimeMs int
}

type MainFlowDispatchCandidate struct {
	Balance            float64
	BalanceUpdatedTime int64
	Waiting            int
	ChannelId          int
	Group              string
	ResponseTimeMs     int
	ModelName          string
	Weight             int
	EffectivePriority  int64
	UpstreamRatio      float64
	HasUpstreamRatio   bool
	QualityScore       float64
	QualityKnown       bool
}

type channelModelHealthKey struct {
	ChannelId int
	ModelName string
}

type channelModelHealthStat struct {
	SuccessCount              int64
	ErrorCount                int64
	TotalCount                int64
	SuccessRate               float64
	AvgUseTimeMs              int
	WeightedSuccess           float64
	WeightedFailure           float64
	ConsecutiveFailures       int
	ConsecutiveEmptyResponses int
	ConsecutiveSuccesses      int
	LastFailureAt             int64
	LastSuccessAt             int64
	HealthState               string
}

type channelModelHealthAccumulator struct {
	channelModelHealthStat
	useTimeSum              int64
	emptyStreak             int
	circuitTriggered        bool
	realSuccessesAfterTrip  int
	probeSuccessesAfterTrip int
}

type ChannelMonitorGroupChannel struct {
	ChannelId         int     `json:"channel_id"`
	ChannelName       string  `json:"channel_name"`
	ChannelStatus     int     `json:"channel_status"`
	Status            string  `json:"status"`
	SuccessRate       float64 `json:"success_rate"`
	TotalCount        int64   `json:"total_count"`
	ErrorCount        int64   `json:"error_count"`
	EffectivePriority int64   `json:"effective_priority"`
}

type ChannelMonitorGroupStats struct {
	Group            string                        `json:"group"`
	GroupRatio       float64                       `json:"group_ratio"`
	ChannelCount     int64                         `json:"channel_count"`
	EnabledCount     int64                         `json:"enabled_count"`
	GreenCount       int64                         `json:"green_count"`
	OrangeCount      int64                         `json:"orange_count"`
	RedCount         int64                         `json:"red_count"`
	SuccessCount     int64                         `json:"success_count"`
	ErrorCount       int64                         `json:"error_count"`
	TotalCount       int64                         `json:"total_count"`
	SuccessRate      float64                       `json:"success_rate"`
	FailedModelCount int64                         `json:"failed_model_count"`
	AvgUseTime       float64                       `json:"avg_use_time"`
	Channels         []*ChannelMonitorGroupChannel `json:"channels"`
}

type ChannelMonitorPricingInfo struct {
	PricingModel  string  `json:"pricing_model"`
	CostMode      string  `json:"cost_mode"`
	Source        string  `json:"source"`
	ModelRatio    float64 `json:"model_ratio"`
	GroupRatio    float64 `json:"group_ratio"`
	EffectiveCost float64 `json:"effective_cost"`
	Exists        bool    `json:"exists"`
}

type UserMonitorUser struct {
	Id            int    `json:"id"`
	Username      string `json:"username"`
	DisplayName   string `json:"display_name"`
	Email         string `json:"email"`
	Group         string `json:"group"`
	Quota         int    `json:"quota"`
	UsedQuota     int    `json:"used_quota"`
	Status        int    `json:"status"`
	LastConsumeAt int64  `json:"last_consume_at"`
}

type UserMonitorSummary struct {
	TotalQuota       int64 `json:"total_quota"`
	HighBalanceCount int64 `json:"high_balance_count"`
	Inactive15Count  int64 `json:"inactive_15_count"`
	Inactive30Count  int64 `json:"inactive_30_count"`
	UserCount        int64 `json:"user_count"`
	HighBalanceQuota int   `json:"high_balance_quota"`
}

type UserMonitorStatus struct {
	Summary        UserMonitorSummary `json:"summary"`
	AllUsers       []UserMonitorUser  `json:"all_users"`
	HighBalance    []UserMonitorUser  `json:"high_balance"`
	Inactive15Days []UserMonitorUser  `json:"inactive_15_days"`
	Inactive30Days []UserMonitorUser  `json:"inactive_30_days"`
	UpdatedAt      int64              `json:"updated_at"`
}

type channelMonitorAggRow struct {
	ChannelId    int    `gorm:"column:channel_id"`
	ModelName    string `gorm:"column:model_name"`
	SuccessCount int64  `gorm:"column:success_count"`
	ErrorCount   int64  `gorm:"column:error_count"`
	QuotaSum     int64  `gorm:"column:quota_sum"`
	UseTimeSum   int64  `gorm:"column:use_time_sum"`
	LastErrorAt  int64  `gorm:"column:last_error_at"`
	LastSeenAt   int64  `gorm:"column:last_seen_at"`
}

type channelMonitorTodayRow struct {
	ChannelId  int   `gorm:"column:channel_id"`
	TodayCount int64 `gorm:"column:today_count"`
	TodayQuota int64 `gorm:"column:today_quota"`
}

type channelMonitorRecentRow struct {
	ChannelId    int   `gorm:"column:channel_id"`
	SuccessCount int64 `gorm:"column:success_count"`
	ErrorCount   int64 `gorm:"column:error_count"`
	UseTimeSum   int64 `gorm:"column:use_time_sum"`
}

type channelMonitorTrendRow struct {
	ChannelId    int   `gorm:"column:channel_id"`
	BucketIdx    int   `gorm:"column:bucket_idx"`
	SuccessCount int64 `gorm:"column:success_count"`
	ErrorCount   int64 `gorm:"column:error_count"`
}

type channelMonitorLatencyLogRow struct {
	ChannelId int    `gorm:"column:channel_id"`
	ModelName string `gorm:"column:model_name"`
	Type      int    `gorm:"column:type"`
	UseTime   int    `gorm:"column:use_time"`
	Other     string `gorm:"column:other"`
}

func normalizeChannelMonitorQuery(query ChannelMonitorQuery) ChannelMonitorQuery {
	switch query.Window {
	case "1h", "6h", "12h", "24h":
	default:
		query.Window = "24h"
	}
	if query.SlowThresholdSeconds <= 0 {
		query.SlowThresholdSeconds = 20
	}
	if query.FailureThreshold <= 0 {
		query.FailureThreshold = 3
	}
	query.Keyword = strings.TrimSpace(query.Keyword)
	query.Group = strings.TrimSpace(query.Group)
	query.Model = strings.TrimSpace(query.Model)
	return query
}

func channelMonitorStatus(rate float64, total int64, errorCount int64, channelStatus int, isSlow bool, failureThreshold int64) string {
	if channelStatus != common.ChannelStatusEnabled {
		return "red"
	}
	if total == 0 {
		if isSlow {
			return "orange"
		}
		return "green"
	}
	if rate < 60 {
		return "red"
	}
	if rate < 90 || isSlow {
		return "orange"
	}
	return "green"
}

func channelModelKey(channelId int, modelName string) string {
	return fmt.Sprintf("%d\x00%s", channelId, modelName)
}

func getAbilityEnabledMap() map[string]bool {
	type abilityRow struct {
		ChannelId int    `gorm:"column:channel_id"`
		Model     string `gorm:"column:model"`
		Enabled   bool   `gorm:"column:enabled"`
	}
	var rows []abilityRow
	_ = DB.Model(&Ability{}).Select("channel_id, model, enabled").Find(&rows).Error
	result := make(map[string]bool, len(rows))
	for _, row := range rows {
		if row.Model == "" {
			continue
		}
		key := channelModelKey(row.ChannelId, row.Model)
		result[key] = result[key] || row.Enabled
	}
	return result
}

func getLatestChannelMonitorErrors(since int64) (map[string]*Log, map[int]*Log) {
	var logs []*Log
	query := LOG_DB.Model(&Log{}).
		Select("channel_id, model_name, content, other, created_at").
		Where("created_at >= ? AND type = ? AND channel_id > 0", since, LogTypeError)
	_ = applyChannelMonitorChannelResetWhere(query, since).
		Order("created_at DESC, id DESC").
		Limit(2000).
		Find(&logs).Error

	byModel := make(map[string]*Log)
	byChannel := make(map[int]*Log)
	for _, item := range logs {
		item.Content = channelMonitorLogErrorContent(item)
		if _, ok := byChannel[item.ChannelId]; !ok {
			byChannel[item.ChannelId] = item
		}
		key := channelModelKey(item.ChannelId, item.ModelName)
		if _, ok := byModel[key]; !ok {
			byModel[key] = item
		}
	}
	return byModel, byChannel
}

func channelMonitorLogErrorContent(item *Log) string {
	if item == nil {
		return ""
	}
	if item.Other != "" {
		values, err := common.StrToMap(item.Other)
		if err == nil {
			if adminInfo, ok := values["admin_info"].(map[string]interface{}); ok {
				if upstream, ok := adminInfo["upstream_error_message"].(string); ok && strings.TrimSpace(upstream) != "" {
					return upstream
				}
			}
		}
	}
	return item.Content
}

func GetChannelManualFuseState(channelId int) (int64, bool) {
	until := operation_setting.ChannelMonitorManualFuseUntil(channelId)
	return until, until > time.Now().Unix()
}

func IsChannelMonitorChannelFused(channelId int) bool {
	if IsChannelMonitor429TemporarilyBlocked(channelId) {
		return true
	}
	_, fused := GetChannelManualFuseState(channelId)
	return fused
}

func filterChannelMonitorManualFusedIDs(channelIds []int) []int {
	if len(channelIds) == 0 || !operation_setting.ChannelMonitorUseManualFuse() {
		return channelIds
	}
	filtered := make([]int, 0, len(channelIds))
	for _, channelId := range channelIds {
		if _, fused := GetChannelManualFuseState(channelId); !fused {
			filtered = append(filtered, channelId)
		}
	}
	return filtered
}

func channelMonitorIsBalanceInsufficientError(content string) bool {
	text := strings.ToLower(content)
	if strings.Contains(text, "余额不足") ||
		strings.Contains(text, "额度不足") ||
		strings.Contains(text, "余额不够") ||
		strings.Contains(text, "账户余额") ||
		strings.Contains(text, "账号余额") ||
		strings.Contains(text, "欠费") ||
		strings.Contains(text, "请充值") {
		return true
	}
	for _, keyword := range []string{
		"quota_not_enough",
		"insufficient_quota",
		"insufficient quota",
		"insufficient balance",
		"insufficient account balance",
		"insufficient funds",
		"not enough balance",
		"not enough credit",
		"not enough credits",
		"credit balance is too low",
		"balance is too low",
		"billing hard limit",
		"payment required",
		"exceeded your current quota",
	} {
		if strings.Contains(text, keyword) {
			return true
		}
	}
	for _, keyword := range operation_setting.GetChannelMonitorBalanceInsufficientKeywords() {
		if strings.Contains(text, strings.ToLower(keyword)) {
			return true
		}
	}
	return false
}

func IsChannelMonitorBalanceInsufficientError(content string) bool {
	return channelMonitorIsBalanceInsufficientError(content)
}

func channelMonitorIsAuthFailureError(content string) bool {
	text := strings.ToLower(content)
	for _, keyword := range []string{
		"401",
		"unauthorized",
		"invalid api key",
		"incorrect api key",
		"invalid token",
		"invalid authentication",
		"authentication failed",
		"auth failed",
		"permission denied",
		"access denied",
		"forbidden",
		"无效的令牌",
		"令牌无效",
		"鉴权失败",
		"认证失败",
		"权限不足",
		"无权限",
	} {
		if strings.Contains(text, strings.ToLower(keyword)) {
			return true
		}
	}
	return false
}

func channelMonitorIsModelUnavailableError(content string) bool {
	text := strings.ToLower(content)
	for _, keyword := range []string{
		"model_not_found",
		"model not found",
		"model does not exist",
		"does not exist",
		"not support",
		"not supported",
		"unsupported model",
		"no available channel for model",
		"no available channels for this model",
		"模型不存在",
		"模型不支持",
		"不支持模型",
		"无可用管道",
		"无可用渠道",
	} {
		if strings.Contains(text, strings.ToLower(keyword)) {
			return true
		}
	}
	return false
}

func channelMonitorIsImmediateDispatchFailure(content string) bool {
	if rule, ok := operation_setting.MatchUpstreamErrorRuleFromContent(content); ok && rule.DisableChannel {
		return true
	}
	return channelMonitorIsBalanceInsufficientError(content) ||
		channelMonitorIsAuthFailureError(content)
}

func channelMonitorLogHasBlockingUpstreamRule(item *Log) bool {
	_, ok := channelMonitorBlockingUpstreamRuleInfo(item)
	return ok
}

func channelMonitorStringSliceFromAny(value interface{}) []string {
	switch items := value.(type) {
	case []string:
		result := make([]string, 0, len(items))
		for _, item := range items {
			item = strings.TrimSpace(item)
			if item != "" {
				result = append(result, item)
			}
		}
		return result
	case []interface{}:
		result := make([]string, 0, len(items))
		for _, item := range items {
			text := strings.TrimSpace(fmt.Sprint(item))
			if text != "" {
				result = append(result, text)
			}
		}
		return result
	default:
		return []string{}
	}
}

func channelMonitorBlockingUpstreamRuleInfo(item *Log) (channelMonitorBalanceBlockInfo, bool) {
	if item == nil || strings.TrimSpace(item.Other) == "" {
		return channelMonitorBalanceBlockInfo{}, false
	}
	values := map[string]interface{}{}
	if err := common.UnmarshalJsonStr(item.Other, &values); err != nil {
		return channelMonitorBalanceBlockInfo{}, false
	}
	if matched, ok := values["upstream_error_rule_matched"].(bool); ok && !matched {
		return channelMonitorBalanceBlockInfo{}, false
	}
	disabled, ok := values["upstream_error_rule_disable_channel"].(bool)
	if !ok || !disabled {
		return channelMonitorBalanceBlockInfo{}, false
	}
	info := channelMonitorBalanceBlockInfo{
		LastAt:   item.CreatedAt,
		Sample:   compactChannelMonitorSample(channelMonitorLogErrorContent(item)),
		Source:   "upstream_rule",
		RuleName: strings.TrimSpace(fmt.Sprint(values["upstream_error_rule_name"])),
		Keywords: channelMonitorStringSliceFromAny(values["upstream_error_rule_matched_keywords"]),
	}
	switch code := values["upstream_error_rule_matched_status_code"].(type) {
	case float64:
		info.Code = int(code)
	case int:
		info.Code = code
	case string:
		parsed, _ := strconv.Atoi(strings.TrimSpace(code))
		info.Code = parsed
	}
	if info.Code <= 0 {
		switch code := values["upstream_status_code"].(type) {
		case float64:
			info.Code = int(code)
		case int:
			info.Code = code
		case string:
			parsed, _ := strconv.Atoi(strings.TrimSpace(code))
			info.Code = parsed
		}
	}
	return info, true
}

func channelMonitorIsImmediateDispatchFailureLog(item *Log) bool {
	if channelMonitorLogHasBlockingUpstreamRule(item) {
		return true
	}
	if item == nil {
		return false
	}
	return channelMonitorIsImmediateDispatchFailure(channelMonitorLogErrorContent(item))
}

func getChannelMonitorBalanceBlocks() map[int]channelMonitorBalanceBlockInfo {
	setting := operation_setting.GetChannelMonitorSetting()
	if LOG_DB == nil || (!setting.BalanceInsufficientBlockEnabled && !operation_setting.ChannelMonitorHasBlockingUpstreamErrorRule()) {
		return map[int]channelMonitorBalanceBlockInfo{}
	}
	now := time.Now().Unix()
	balanceBlockMu.RLock()
	if balanceBlockUpdatedAt > 0 && now-balanceBlockUpdatedAt < 5 {
		cached := make(map[int]channelMonitorBalanceBlockInfo, len(balanceBlockCache))
		for channelId, info := range balanceBlockCache {
			cached[channelId] = info
		}
		balanceBlockMu.RUnlock()
		return cached
	}
	balanceBlockMu.RUnlock()

	since := channelMonitorApplyResetCutoff(time.Now().Add(-24 * time.Hour).Unix())
	var logs []*Log
	query := LOG_DB.Model(&Log{}).
		Select("channel_id, content, other, created_at").
		Where("created_at >= ? AND channel_id > 0 AND type = ?", since, LogTypeError)
	if err := applyChannelMonitorChannelResetWhere(query, since).
		Order("created_at DESC, id DESC").
		Limit(5000).
		Find(&logs).Error; err != nil {
		common.SysError("failed to load balance insufficient channel logs: " + err.Error())
		return map[int]channelMonitorBalanceBlockInfo{}
	}
	next := make(map[int]channelMonitorBalanceBlockInfo)
	for _, item := range logs {
		if item == nil || item.ChannelId <= 0 {
			continue
		}
		if _, exists := next[item.ChannelId]; exists {
			continue
		}
		content := channelMonitorLogErrorContent(item)
		if ruleInfo, ok := channelMonitorBlockingUpstreamRuleInfo(item); ok {
			next[item.ChannelId] = ruleInfo
			continue
		}
		if detail, ok := operation_setting.MatchUpstreamErrorRuleDetailFromContent(content); ok && detail.Rule.DisableChannel {
			next[item.ChannelId] = channelMonitorBalanceBlockInfo{
				LastAt:   item.CreatedAt,
				Sample:   compactChannelMonitorSample(content),
				Source:   "upstream_rule",
				RuleName: detail.Rule.Name,
				Code:     detail.MatchedStatus,
				Keywords: detail.MatchedKeywords,
			}
			continue
		}
		matchedBalance := setting.BalanceInsufficientBlockEnabled && channelMonitorIsBalanceInsufficientError(content)
		if !matchedBalance {
			continue
		}
		next[item.ChannelId] = channelMonitorBalanceBlockInfo{
			LastAt:   item.CreatedAt,
			Sample:   compactChannelMonitorSample(content),
			Source:   "balance",
			RuleName: "余额不足",
		}
	}
	// Keep diagnostic error logs, but stop treating entries older than a
	// successful recovery probe as active dispatch blocks.
	if len(next) > 0 {
		channelIDs := make([]int, 0, len(next))
		for channelID := range next {
			channelIDs = append(channelIDs, channelID)
		}
		var channels []*Channel
		if err := DB.Select("id, status, priority, other_info").Where("id IN ?", channelIDs).Find(&channels).Error; err == nil {
			for _, channel := range channels {
				if channel.IsMonitorManuallyBlocked() {
					delete(next, channel.Id)
					continue
				}
				info, ok := channel.GetMonitorBalance403Info()
				block, exists := next[channel.Id]
				if exists && ok && !info.Blocked && info.RecoveredAt > 0 && block.LastAt <= info.RecoveredAt {
					delete(next, channel.Id)
				}
			}
		}
	}
	balanceBlockMu.Lock()
	balanceBlockCache = next
	balanceBlockUpdatedAt = now
	balanceBlockMu.Unlock()
	return next
}

func GetChannelMonitorBalanceBlockInfo(channelId int) (channelMonitorBalanceBlockInfo, bool) {
	if channelId <= 0 {
		return channelMonitorBalanceBlockInfo{}, false
	}
	blocks := getChannelMonitorBalanceBlocks()
	info, ok := blocks[channelId]
	return info, ok
}

func IsChannelMonitorBalanceBlocked(channelId int) bool {
	_, ok := GetChannelMonitorBalanceBlockInfo(channelId)
	return ok
}

func channelMonitor429BlockInfo(channelId int) (channelMonitorBalanceBlockInfo, bool) {
	info, ok := GetChannelMonitor429TemporaryBlock(channelId)
	if !ok {
		return channelMonitorBalanceBlockInfo{}, false
	}
	return channelMonitorBalanceBlockInfo{
		LastAt:   info.BlockedAt,
		Sample:   info.LastTestError,
		Source:   "rate_limit_429",
		RuleName: "429 临时限流",
		Code:     info.LastTestStatus,
	}, true
}

func channelMonitorBlockLabel(block channelMonitorBalanceBlockInfo) string {
	if block.Source == "rate_limit_429" {
		return "429临时禁流"
	}
	if block.Source == "upstream_rule" {
		if block.Code > 0 {
			return fmt.Sprintf("%d禁流", block.Code)
		}
		return "关键词禁流"
	}
	return "余额不足禁流"
}

func channelMonitorBlockMode(block channelMonitorBalanceBlockInfo) string {
	if block.Source == "rate_limit_429" {
		return "rate_limit_429"
	}
	if block.Source == "upstream_rule" || block.Source == "rate_limit_429" {
		return "matched_block"
	}
	return "balance_insufficient"
}

func channelMonitorBlockReason(block channelMonitorBalanceBlockInfo) string {
	if block.Source == "rate_limit_429" {
		return fmt.Sprintf("检测到上游返回 429，已临时停止分流；系统每分钟自动测试一次，测试返回非 429 后自动恢复。样本：%s", block.Sample)
	}
	parts := []string{}
	if block.RuleName != "" {
		parts = append(parts, fmt.Sprintf("规则：%s", block.RuleName))
	}
	if block.Code > 0 {
		parts = append(parts, fmt.Sprintf("状态码：%d", block.Code))
	}
	if len(block.Keywords) > 0 {
		parts = append(parts, fmt.Sprintf("关键词：%s", strings.Join(block.Keywords, "、")))
	}
	if block.LastAt > 0 {
		parts = append(parts, fmt.Sprintf("命中时间：%s", time.Unix(block.LastAt, 0).Format("2006-01-02 15:04:05")))
	}
	if block.Sample != "" {
		parts = append(parts, fmt.Sprintf("样本：%s", block.Sample))
	}
	if len(parts) == 0 {
		return "命中禁流规则，已将渠道优先级设为 -1，不再分流。"
	}
	return "命中禁流规则，已将渠道优先级设为 -1，不再分流；" + strings.Join(parts, "；")
}

func setChannelMainFlowBalanceBlocked(info *ChannelMainFlowScheduleInfo, block channelMonitorBalanceBlockInfo) {
	if info == nil {
		return
	}
	info.DispatchMode = channelMonitorBlockMode(block)
	info.DispatchModeLabel = channelMonitorBlockLabel(block)
	info.TrafficShare = 0
	info.ScheduleScore = 0
	if block.Source == "upstream_rule" || block.Source == "rate_limit_429" {
		info.DispatchReason = channelMonitorBlockReason(block)
	} else if block.LastAt > 0 {
		info.DispatchReason = fmt.Sprintf("检测到余额/额度不足错误（%s），已按开关完全停止分流；处理余额后可重置该渠道监控缓存恢复调度。样本：%s", time.Unix(block.LastAt, 0).Format("2006-01-02 15:04:05"), block.Sample)
	} else {
		info.DispatchReason = "检测到余额/额度不足错误，已按开关完全停止分流；处理余额后可重置该渠道监控缓存恢复调度。"
	}
}

func setChannelStatsBalanceBlocked(stats *ChannelMonitorChannelStats, block channelMonitorBalanceBlockInfo) {
	if stats == nil {
		return
	}
	stats.DispatchMode = channelMonitorBlockMode(block)
	stats.DispatchModeLabel = channelMonitorBlockLabel(block)
	stats.TrafficShare = 0
	stats.DispatchScore = 0
	stats.DispatchBlockRule = block.RuleName
	stats.DispatchBlockCode = block.Code
	stats.DispatchBlockKeywords = block.Keywords
	if block.Source == "upstream_rule" || block.Source == "rate_limit_429" {
		stats.DispatchReason = channelMonitorBlockReason(block)
	} else if block.LastAt > 0 {
		stats.DispatchReason = fmt.Sprintf("检测到余额/额度不足错误（%s），已按开关完全停止分流；处理余额后可重置该渠道监控缓存恢复调度。样本：%s", time.Unix(block.LastAt, 0).Format("2006-01-02 15:04:05"), block.Sample)
	} else {
		stats.DispatchReason = "检测到余额/额度不足错误，已按开关完全停止分流；处理余额后可重置该渠道监控缓存恢复调度。"
	}
	stats.Status = "red"
}

func setDynamicPriorityBalanceBlocked(stat *ChannelDynamicPriorityStat, block channelMonitorBalanceBlockInfo) {
	if stat == nil {
		return
	}
	stat.DispatchMode = channelMonitorBlockMode(block)
	stat.DispatchModeLabel = channelMonitorBlockLabel(block)
	stat.TrafficShare = 0
	stat.DispatchScore = 0
	stat.DispatchBlockRule = block.RuleName
	stat.DispatchBlockCode = block.Code
	stat.DispatchBlockKeywords = block.Keywords
	if block.Source == "upstream_rule" {
		stat.DispatchReason = channelMonitorBlockReason(block)
	} else if block.LastAt > 0 {
		stat.DispatchReason = fmt.Sprintf("检测到余额/额度不足错误（%s），已按开关完全停止分流；处理余额后可重置该渠道监控缓存恢复调度。样本：%s", time.Unix(block.LastAt, 0).Format("2006-01-02 15:04:05"), block.Sample)
	} else {
		stat.DispatchReason = "检测到余额/额度不足错误，已按开关完全停止分流；处理余额后可重置该渠道监控缓存恢复调度。"
	}
}

func classifyChannelMonitorError(content string) string {
	text := strings.ToLower(content)
	switch {
	case strings.Contains(text, "429") || strings.Contains(text, "rate limit") || strings.Contains(text, "too many requests"):
		return "429限速"
	case strings.Contains(text, "401") || strings.Contains(text, "unauthorized") || strings.Contains(text, "invalid api key") || strings.Contains(text, "incorrect api key"):
		return "认证失败"
	case strings.Contains(text, "timeout") || strings.Contains(text, "timed out") || strings.Contains(text, "deadline exceeded"):
		return "请求超时"
	case channelMonitorIsBalanceInsufficientError(content):
		return "余额/额度不足"
	case strings.Contains(text, "model not found") || strings.Contains(text, "does not exist") || strings.Contains(text, "not support") || strings.Contains(text, "unsupported"):
		return "模型不存在/不支持"
	case strings.Contains(text, "connection") || strings.Contains(text, "no such host") || strings.Contains(text, "tls") || strings.Contains(text, "eof"):
		return "网络连接失败"
	case strings.Contains(text, "content policy") || strings.Contains(text, "safety") || strings.Contains(text, "blocked"):
		return "内容安全拦截"
	default:
		return "其他错误"
	}
}

func compactChannelMonitorSample(content string) string {
	content = strings.TrimSpace(strings.ReplaceAll(content, "\n", " "))
	if len(content) <= 220 {
		return content
	}
	return content[:220] + "..."
}

func buildChannelMonitorErrorReasons(since int64, channelsById map[int]*Channel, query ChannelMonitorQuery) []ChannelMonitorErrorReasonStat {
	var logs []*Log
	db := LOG_DB.Model(&Log{}).
		Select("channel_id, model_name, content, other, created_at").
		Where("created_at >= ? AND type = ? AND channel_id > 0", since, LogTypeError)
	_ = applyChannelMonitorChannelResetWhere(db, since).
		Order("created_at DESC, id DESC").
		Limit(5000).
		Find(&logs).Error

	type reasonKey struct {
		reason    string
		channelId int
		modelName string
	}
	items := make(map[reasonKey]ChannelMonitorErrorReasonStat)
	keyword := strings.ToLower(strings.TrimSpace(query.Keyword))
	modelFilter := strings.ToLower(strings.TrimSpace(query.Model))
	for _, item := range logs {
		channel := channelsById[item.ChannelId]
		channelName := fmt.Sprintf("#%d", item.ChannelId)
		channelGroup := ""
		if channel != nil {
			channelName = channel.Name
			channelGroup = channel.Group
		}
		if query.Group != "" && query.Group != "null" && !channelMonitorHasGroup(channelGroup, query.Group) {
			continue
		}
		if modelFilter != "" && !strings.Contains(strings.ToLower(item.ModelName), modelFilter) {
			continue
		}
		content := channelMonitorLogErrorContent(item)
		if keyword != "" &&
			!strings.Contains(strings.ToLower(channelName), keyword) &&
			!strings.Contains(strings.ToLower(fmt.Sprintf("%d", item.ChannelId)), keyword) &&
			!strings.Contains(strings.ToLower(item.ModelName), keyword) &&
			!strings.Contains(strings.ToLower(content), keyword) {
			continue
		}
		reason := classifyChannelMonitorError(content)
		key := reasonKey{reason: reason, channelId: item.ChannelId, modelName: item.ModelName}
		stat := items[key]
		if stat.Count == 0 {
			stat = ChannelMonitorErrorReasonStat{
				Reason:      reason,
				ChannelId:   item.ChannelId,
				ChannelName: channelName,
				ModelName:   item.ModelName,
				Sample:      compactChannelMonitorSample(content),
			}
		}
		stat.Count++
		if item.CreatedAt > stat.LastAt {
			stat.LastAt = item.CreatedAt
			stat.Sample = compactChannelMonitorSample(content)
		}
		items[key] = stat
	}
	result := make([]ChannelMonitorErrorReasonStat, 0, len(items))
	for _, item := range items {
		result = append(result, item)
	}
	sort.Slice(result, func(i, j int) bool {
		if result[i].Count != result[j].Count {
			return result[i].Count > result[j].Count
		}
		if result[i].Reason != result[j].Reason {
			return result[i].Reason < result[j].Reason
		}
		if result[i].ChannelId != result[j].ChannelId {
			return result[i].ChannelId < result[j].ChannelId
		}
		return result[i].ModelName < result[j].ModelName
	})
	if len(result) > 100 {
		return result[:100]
	}
	return result
}

func matchesChannelMonitorFilter(item *ChannelMonitorChannelStats, query ChannelMonitorQuery) bool {
	if query.Keyword != "" {
		keyword := strings.ToLower(query.Keyword)
		if !strings.Contains(strings.ToLower(item.ChannelName), keyword) &&
			!strings.Contains(strings.ToLower(fmt.Sprintf("%d", item.ChannelId)), keyword) &&
			!strings.Contains(strings.ToLower(item.Tag), keyword) &&
			!strings.Contains(strings.ToLower(item.Models), keyword) {
			return false
		}
	}
	if query.Group != "" && query.Group != "null" {
		if !channelMonitorHasGroup(item.Group, query.Group) {
			return false
		}
	}
	if query.Model != "" {
		if !strings.Contains(strings.ToLower(item.Models), strings.ToLower(query.Model)) {
			return false
		}
	}
	if query.OnlyAbnormal && (item.Status == "green" || channelMonitorManualState(item)) {
		return false
	}
	return true
}

func channelMonitorManualState(item *ChannelMonitorChannelStats) bool {
	return item.ManualFused || item.DispatchMode == "excluded" || item.DispatchMode == "manual_block" || item.DispatchMode == "manual_fuse"
}

func channelMonitorAllLatencyExemptModelName(models string) string {
	first := ""
	hasModel := false
	for _, item := range strings.Split(models, ",") {
		modelName := strings.TrimSpace(item)
		if modelName == "" {
			continue
		}
		hasModel = true
		if !operation_setting.ChannelMonitorIsLatencyExemptModel(modelName) {
			return ""
		}
		if first == "" {
			first = modelName
		}
	}
	if !hasModel {
		return ""
	}
	return first
}

func containsCommaSeparatedValue(raw string, value string) bool {
	value = strings.TrimSpace(value)
	for _, item := range strings.Split(raw, ",") {
		if strings.TrimSpace(item) == value {
			return true
		}
	}
	return false
}

func splitCommaSeparatedValues(raw string) []string {
	items := make([]string, 0)
	seen := map[string]struct{}{}
	for _, item := range strings.Split(raw, ",") {
		trimmed := strings.TrimSpace(item)
		if trimmed == "" {
			continue
		}
		if _, ok := seen[trimmed]; ok {
			continue
		}
		seen[trimmed] = struct{}{}
		items = append(items, trimmed)
	}
	return items
}

func channelMonitorHasGroup(rawGroup string, requestedGroup string) bool {
	requestedGroup = strings.TrimSpace(requestedGroup)
	if requestedGroup == "" || requestedGroup == "null" {
		return true
	}
	groups := splitCommaSeparatedValues(rawGroup)
	if len(groups) == 0 {
		return requestedGroup == "default"
	}
	for _, group := range groups {
		if group == requestedGroup {
			return true
		}
	}
	return false
}

func channelMonitorScopedGroups(rawGroup string, requestedGroup string) []string {
	requestedGroup = strings.TrimSpace(requestedGroup)
	if requestedGroup != "" && requestedGroup != "null" {
		if !isChannelMonitorVisibleGroup(requestedGroup) {
			return nil
		}
		if channelMonitorHasGroup(rawGroup, requestedGroup) {
			return []string{requestedGroup}
		}
		return nil
	}
	groups := splitCommaSeparatedValues(rawGroup)
	if len(groups) == 0 {
		return []string{"default"}
	}
	filtered := make([]string, 0, len(groups))
	for _, group := range groups {
		if isChannelMonitorVisibleGroup(group) {
			filtered = append(filtered, group)
		}
	}
	return filtered
}

func resolveChannelMonitorGroup(channel *Channel, requestedGroup string) string {
	requestedGroup = strings.TrimSpace(requestedGroup)
	if requestedGroup != "" && requestedGroup != "null" && channelMonitorHasGroup(channel.Group, requestedGroup) {
		return requestedGroup
	}
	groups := splitCommaSeparatedValues(channel.Group)
	if len(groups) == 0 {
		return "default"
	}
	return groups[0]
}

func getChannelMonitorGroupRatio(group string) float64 {
	group = strings.TrimSpace(group)
	if group == "" || group == "null" {
		return 1
	}
	if ratio_setting.ContainsGroupRatio(group) {
		return ratio_setting.GetGroupRatio(group)
	}
	return 1
}

func isChannelMonitorVisibleGroup(group string) bool {
	group = strings.TrimSpace(group)
	if group == "" || group == "auto" || group == UnassignedChannelGroupFilter {
		return false
	}
	if !ratio_setting.ContainsGroupRatio(group) {
		return false
	}
	_, ok := setting.GetUserUsableGroupsCopy()[group]
	return ok
}

func resolveChannelMappedModelName(channel *Channel, modelName string) string {
	modelName = strings.TrimSpace(modelName)
	if channel == nil || modelName == "" {
		return modelName
	}
	mapping := strings.TrimSpace(channel.GetModelMapping())
	if mapping == "" || mapping == "{}" {
		return modelName
	}
	modelMap := map[string]string{}
	if err := common.Unmarshal([]byte(mapping), &modelMap); err != nil {
		return modelName
	}
	current := modelName
	visited := map[string]struct{}{current: struct{}{}}
	for i := 0; i < 16; i++ {
		next := strings.TrimSpace(modelMap[current])
		if next == "" {
			break
		}
		if _, ok := visited[next]; ok {
			break
		}
		visited[next] = struct{}{}
		current = next
	}
	return current
}

func channelMonitorFloatValue(raw interface{}) (float64, bool) {
	switch value := raw.(type) {
	case float64:
		return value, value > 0
	case float32:
		v := float64(value)
		return v, v > 0
	case int:
		v := float64(value)
		return v, v > 0
	case int64:
		v := float64(value)
		return v, v > 0
	case string:
		v, err := strconv.ParseFloat(strings.TrimSpace(value), 64)
		return v, err == nil && v > 0
	default:
		return 0, false
	}
}

func channelMonitorRatioFromMap(raw interface{}, modelName string) (float64, bool) {
	modelName = strings.TrimSpace(modelName)
	if raw == nil || modelName == "" {
		return 0, false
	}
	switch value := raw.(type) {
	case map[string]interface{}:
		if ratio, ok := channelMonitorFloatValue(value[modelName]); ok {
			return ratio, true
		}
	case map[string]float64:
		ratio, ok := value[modelName]
		return ratio, ok && ratio > 0
	case string:
		ratioMap := map[string]float64{}
		if err := common.Unmarshal([]byte(value), &ratioMap); err == nil {
			ratio, ok := ratioMap[modelName]
			return ratio, ok && ratio > 0
		}
	}
	return 0, false
}

func channelMonitorFirstResponseTimeMs(other string) (int64, bool) {
	other = strings.TrimSpace(other)
	if other == "" || other == "{}" {
		return 0, false
	}
	values := map[string]interface{}{}
	if err := common.UnmarshalJsonStr(other, &values); err != nil {
		return 0, false
	}
	for _, key := range []string{"frt", "first_response_time", "first_response_time_ms", "first_response_ms"} {
		if value, ok := channelMonitorFloatValue(values[key]); ok {
			return int64(math.Round(value)), true
		}
	}
	return 0, false
}

func getRecentChannelLatencyMs(since int64) map[int]int {
	if LOG_DB == nil {
		return map[int]int{}
	}
	var rows []channelMonitorLatencyLogRow
	query := LOG_DB.Model(&Log{}).
		Select("channel_id, model_name, type, use_time, other").
		Where("created_at >= ? AND channel_id > 0 AND type IN ?", since, []int{LogTypeConsume, LogTypeError})
	if err := applyChannelMonitorChannelResetWhere(query, since).Find(&rows).Error; err != nil {
		common.SysError("failed to load channel latency logs: " + err.Error())
		return map[int]int{}
	}
	type latencyAgg struct {
		sumMs int64
		count int64
	}
	aggs := make(map[int]*latencyAgg)
	for _, row := range rows {
		if operation_setting.ChannelMonitorIsLatencyExemptModel(row.ModelName) {
			continue
		}
		latencyMs := int64(0)
		if frtMs, ok := channelMonitorFirstResponseTimeMs(row.Other); ok && frtMs > 0 {
			latencyMs = frtMs
		} else if row.UseTime > 0 {
			latencyMs = int64(row.UseTime) * 1000
		}
		if latencyMs <= 0 {
			continue
		}
		agg := aggs[row.ChannelId]
		if agg == nil {
			agg = &latencyAgg{}
			aggs[row.ChannelId] = agg
		}
		agg.sumMs += latencyMs
		agg.count++
	}
	result := make(map[int]int, len(aggs))
	for channelId, agg := range aggs {
		if agg.count > 0 {
			result[channelId] = int(math.Round(float64(agg.sumMs) / float64(agg.count)))
		}
	}
	return result
}

func getChannelMonitorRecoveryStats() map[int]channelMonitorRecoveryStat {
	if LOG_DB == nil {
		return map[int]channelMonitorRecoveryStat{}
	}
	now := time.Now().Unix()
	recoveryStatMu.RLock()
	if recoveryStatUpdatedAt > 0 && now-recoveryStatUpdatedAt < 3 {
		cached := make(map[int]channelMonitorRecoveryStat, len(recoveryStatCache))
		for channelId, stat := range recoveryStatCache {
			cached[channelId] = stat
		}
		recoveryStatMu.RUnlock()
		return cached
	}
	recoveryStatMu.RUnlock()

	since := channelMonitorApplyResetCutoff(time.Now().Add(-1 * time.Minute).Unix())
	var rows []channelMonitorRecentRow
	query := LOG_DB.Table("logs").
		Select(fmt.Sprintf(
			"channel_id, "+
				"COUNT(CASE WHEN type = %d THEN 1 END) AS success_count, "+
				"COUNT(CASE WHEN type = %d THEN 1 END) AS error_count, "+
				"COALESCE(SUM(CASE WHEN type = %d THEN use_time ELSE 0 END), 0) AS use_time_sum",
			LogTypeConsume, LogTypeError, LogTypeConsume,
		)).
		Where("created_at >= ? AND channel_id > 0 AND type IN ?", since, []int{LogTypeConsume, LogTypeError})
	if err := applyChannelMonitorChannelResetWhere(query, since).
		Group("channel_id").
		Scan(&rows).Error; err != nil {
		common.SysError("failed to refresh channel monitor recovery stats: " + err.Error())
		return map[int]channelMonitorRecoveryStat{}
	}
	latencyByChannel := getRecentChannelLatencyMs(since)
	next := make(map[int]channelMonitorRecoveryStat, len(rows))
	for _, row := range rows {
		total := row.SuccessCount + row.ErrorCount
		rate := float64(0)
		if total > 0 {
			rate = float64(row.SuccessCount) / float64(total) * 100
		}
		avgUseTimeMs := 0
		if latencyMs, ok := latencyByChannel[row.ChannelId]; ok && latencyMs > 0 {
			avgUseTimeMs = latencyMs
		} else if row.SuccessCount > 0 && row.UseTimeSum > 0 {
			avgUseTimeMs = int(math.Round(float64(row.UseTimeSum) / float64(row.SuccessCount) * 1000))
		}
		next[row.ChannelId] = channelMonitorRecoveryStat{
			SuccessCount: row.SuccessCount,
			ErrorCount:   row.ErrorCount,
			TotalCount:   total,
			SuccessRate:  rate,
			AvgUseTimeMs: avgUseTimeMs,
		}
	}
	recoveryStatMu.Lock()
	recoveryStatCache = next
	recoveryStatUpdatedAt = now
	recoveryStatMu.Unlock()
	return next
}

func getChannelMonitorRecoveryStat(channelId int) (channelMonitorRecoveryStat, bool) {
	if channelId <= 0 {
		return channelMonitorRecoveryStat{}, false
	}
	stats := getChannelMonitorRecoveryStats()
	stat, ok := stats[channelId]
	return stat, ok
}

func getChannelMonitorImmediateFailureChannels(since int64) map[int]struct{} {
	result := make(map[int]struct{})
	if LOG_DB == nil {
		return result
	}
	var logs []*Log
	query := LOG_DB.Model(&Log{}).
		Select("channel_id, content, other, created_at").
		Where("created_at >= ? AND channel_id > 0 AND type = ?", since, LogTypeError)
	if err := applyChannelMonitorChannelResetWhere(query, since).
		Order("created_at DESC, id DESC").
		Limit(5000).
		Find(&logs).Error; err != nil {
		common.SysError("failed to load immediate failure channel logs: " + err.Error())
		return result
	}
	balanceFailures := make(map[int]int64)
	for _, item := range logs {
		if item == nil || item.ChannelId <= 0 {
			continue
		}
		if _, exists := result[item.ChannelId]; exists {
			continue
		}
		if channelMonitorIsImmediateDispatchFailureLog(item) {
			if channelMonitorIsBalanceInsufficientError(channelMonitorLogErrorContent(item)) {
				if item.CreatedAt > balanceFailures[item.ChannelId] {
					balanceFailures[item.ChannelId] = item.CreatedAt
				}
				continue
			}
			result[item.ChannelId] = struct{}{}
		}
	}
	if len(balanceFailures) > 0 {
		var channels []Channel
		ids := make([]int, 0, len(balanceFailures))
		for id := range balanceFailures {
			ids = append(ids, id)
		}
		if err := DB.Select("id", "other_info").Where("id IN ?", ids).Find(&channels).Error; err == nil {
			for _, channel := range channels {
				if info, ok := channel.GetMonitorBalance403Info(); ok && !info.Blocked && info.RecoveredAt >= balanceFailures[channel.Id] {
					delete(balanceFailures, channel.Id)
				}
			}
		}
		for id := range balanceFailures {
			result[id] = struct{}{}
		}
	}
	return result
}

func channelMonitorFailureStatsMatured(successCount int64, errorCount int64, immediate bool) bool {
	if immediate {
		return true
	}
	setting := operation_setting.GetChannelMonitorSetting()
	minSamples := setting.DynamicPriorityMinSamples
	if minSamples <= 0 {
		minSamples = 50
	}
	minErrors := setting.DynamicPriorityMinErrors
	if minErrors <= 0 {
		minErrors = 8
	}
	total := successCount + errorCount
	return total >= minSamples || errorCount >= minErrors
}

func channelMonitorEffectiveSuccessRate(successCount int64, errorCount int64, immediate bool) (float64, bool) {
	total := successCount + errorCount
	if total <= 0 {
		return 100, false
	}
	raw := float64(successCount) / float64(total) * 100
	matured := channelMonitorFailureStatsMatured(successCount, errorCount, immediate)
	if !matured {
		return 100, false
	}
	return raw, true
}

func setChannelMainFlowRecoveryStat(info *ChannelMainFlowScheduleInfo, stat channelMonitorRecoveryStat) {
	if info == nil {
		return
	}
	info.RecoverySuccessCount = stat.SuccessCount
	info.RecoveryErrorCount = stat.ErrorCount
	info.RecoveryTotalCount = stat.TotalCount
	info.RecoverySuccessRate = stat.SuccessRate
	info.RecoveryAvgUseTimeMs = stat.AvgUseTimeMs
}

func setChannelStatsRecoveryStat(stats *ChannelMonitorChannelStats, stat channelMonitorRecoveryStat) {
	if stats == nil {
		return
	}
	stats.RecoverySuccessCount = stat.SuccessCount
	stats.RecoveryErrorCount = stat.ErrorCount
	stats.RecoveryTotalCount = stat.TotalCount
	stats.RecoverySuccessRate = stat.SuccessRate
	stats.RecoveryAvgUseTimeMs = stat.AvgUseTimeMs
}

func setDynamicPriorityRecoveryStat(stat *ChannelDynamicPriorityStat, recovery channelMonitorRecoveryStat) {
	if stat == nil {
		return
	}
	stat.RecoverySuccessCount = recovery.SuccessCount
	stat.RecoveryErrorCount = recovery.ErrorCount
	stat.RecoveryTotalCount = recovery.TotalCount
	stat.RecoverySuccessRate = recovery.SuccessRate
	stat.RecoveryAvgUseTimeMs = recovery.AvgUseTimeMs
}

func getChannelMonitorStoredUpstreamSource(info map[string]interface{}) string {
	source := "manual"
	if raw, ok := info["channel_monitor_upstream_ratio_source"]; ok {
		if text := strings.TrimSpace(fmt.Sprintf("%v", raw)); text != "" {
			source = text
		}
	}
	return source
}

func getChannelMonitorStoredUpstreamRatio(channel *Channel, modelName string) (float64, string, bool) {
	if channel == nil {
		return 0, "none", false
	}
	info := channel.GetOtherInfo()
	source := getChannelMonitorStoredUpstreamSource(info)
	for _, key := range []string{
		"channel_monitor_upstream_model_ratios",
		"upstream_model_ratios",
		"upstream_model_ratio",
		"model_ratios",
		"model_ratio",
	} {
		if ratio, ok := channelMonitorRatioFromMap(info[key], modelName); ok {
			return ratio, source, true
		}
	}
	for _, key := range []string{
		"channel_monitor_upstream_ratio",
		"upstream_ratio",
		"upstream_cost_ratio",
		"cost_ratio",
	} {
		if ratio, ok := channelMonitorFloatValue(info[key]); ok {
			return ratio, source, true
		}
	}
	return 0, "none", false
}

// getChannelMonitorObservedUpstreamRatio returns the most recent multiplier
// read directly from the upstream account. It is kept separate from the
// gateway's local group ratio because the two values describe different
// billing layers.
func getChannelMonitorObservedUpstreamRatio(channelID int) (float64, string, bool) {
	if DB == nil || channelID <= 0 {
		return 0, "none", false
	}
	var observation ObservedUpstreamRate
	query := DB.Where("channel_id = ?", channelID).
		Order("sampled_at DESC, id DESC").
		Limit(1).
		First(&observation)
	if query.Error != nil || observation.SampledAt <= 0 || observation.Rate < 0 ||
		math.IsNaN(observation.Rate) || math.IsInf(observation.Rate, 0) {
		return 0, "none", false
	}
	if time.Now().Unix()-observation.SampledAt > 32*24*60*60 {
		return 0, "none", false
	}
	return observation.Rate, observation.GroupName, true
}

func getChannelMonitorDispatchUpstreamRatio(channelID int) (float64, bool) {
	if DB == nil || channelID <= 0 {
		return 0, false
	}
	var state DispatchPriceState
	query := DB.Where("channel_id = ?", channelID).Limit(1).Find(&state)
	if query.Error != nil || state.Rate == nil || state.SampledAt <= 0 ||
		*state.Rate < 0 || math.IsNaN(*state.Rate) || math.IsInf(*state.Rate, 0) {
		return 0, false
	}
	if time.Now().Unix()-state.SampledAt > 32*24*60*60 {
		return 0, false
	}
	return *state.Rate, true
}

func getChannelMonitorPricingInfo(channel *Channel, group string, modelName string) ChannelMonitorPricingInfo {
	info := ChannelMonitorPricingInfo{
		GroupRatio: 1,
		CostMode:   "unconfigured",
		Source:     "none",
	}
	if channel == nil {
		return info
	}
	group = resolveChannelMonitorGroup(channel, group)
	info.GroupRatio = getChannelMonitorGroupRatio(group)

	modelCandidates := []string{}
	if strings.TrimSpace(modelName) != "" {
		modelCandidates = append(modelCandidates, modelName)
	} else {
		modelCandidates = splitCommaSeparatedValues(channel.Models)
	}
	if len(modelCandidates) == 0 {
		// Legacy channels can have a single stored ratio without a model list.
		// Keep the monitor API consistent with the dispatch settings endpoint.
		value, source, exists := getChannelMonitorStoredUpstreamRatio(channel, "")
		if exists {
			info.CostMode = "upstream_ratio"
			info.Source = source
			info.ModelRatio = value
			info.EffectiveCost = value
			info.Exists = true
		}
	}

	bestSet := false
	for _, candidate := range modelCandidates {
		mappedModel := resolveChannelMappedModelName(channel, candidate)
		if mappedModel == "" {
			continue
		}
		if !bestSet {
			info.PricingModel = mappedModel
		}
		value, source, exists := getChannelMonitorStoredUpstreamRatio(channel, mappedModel)
		if !exists && mappedModel != candidate {
			value, source, exists = getChannelMonitorStoredUpstreamRatio(channel, candidate)
		}
		if !exists {
			continue
		}
		effectiveCost := value
		if !bestSet || effectiveCost < info.EffectiveCost {
			info.PricingModel = mappedModel
			info.CostMode = "upstream_ratio"
			info.Source = source
			info.ModelRatio = value
			info.EffectiveCost = effectiveCost
			info.Exists = exists
			bestSet = true
		}
	}
	if !bestSet {
		// Some legacy channels have a model list but only a single scalar
		// upstream ratio. Keep that value visible when no model-specific entry
		// matches the configured models.
		value, source, exists := getChannelMonitorStoredUpstreamRatio(channel, "")
		if exists {
			info.CostMode = "upstream_ratio"
			info.Source = source
			info.ModelRatio = value
			info.EffectiveCost = value
			info.Exists = true
		}
	}
	if !info.Exists {
		if ratio, source, exists := getChannelMonitorObservedUpstreamRatio(channel.Id); exists {
			info.CostMode = "upstream_ratio"
			info.Source = "upstream_group"
			info.ModelRatio = ratio
			info.EffectiveCost = ratio
			info.Exists = true
			if source != "" {
				info.PricingModel = source
			}
		} else if ratio, exists := getChannelMonitorDispatchUpstreamRatio(channel.Id); exists {
			info.CostMode = "upstream_ratio"
			info.Source = "dispatch_price"
			info.ModelRatio = ratio
			info.EffectiveCost = ratio
			info.Exists = true
		}
	}
	return info
}

// GetChannelMonitorUpstreamRatio returns the lowest configured upstream ratio
// among a channel's mapped models, along with the model that supplied it.
func GetChannelMonitorUpstreamRatio(channel *Channel) (float64, string, bool) {
	pricing := getChannelMonitorPricingInfo(channel, "", "")
	if pricing.Exists {
		return pricing.ModelRatio, pricing.PricingModel, true
	}
	// A legacy channel may store one scalar ratio without a model list.
	// Keep that value visible instead of treating the channel as unconfigured.
	ratio, _, exists := getChannelMonitorStoredUpstreamRatio(channel, "")
	return ratio, "", exists
}

func calculateChannelPricePriorityBoosts(channels []*Channel, group string, modelName string) map[int]int64 {
	setting := operation_setting.GetChannelMonitorSetting()
	boosts := make(map[int]int64, len(channels))
	if !operation_setting.ChannelMonitorUsePricePriority() || setting.PricePriorityMaxBoost <= 0 || len(channels) == 0 {
		return boosts
	}

	costs := make(map[int]float64, len(channels))
	minCost := math.MaxFloat64
	maxCost := float64(0)
	for _, channel := range channels {
		if channel == nil || channel.Id <= 0 {
			continue
		}
		pricing := getChannelMonitorPricingInfo(channel, group, modelName)
		if !pricing.Exists || pricing.EffectiveCost <= 0 {
			continue
		}
		cost := pricing.EffectiveCost
		costs[channel.Id] = cost
		if cost < minCost {
			minCost = cost
		}
		if cost > maxCost {
			maxCost = cost
		}
	}
	if len(costs) < 2 || minCost == math.MaxFloat64 || maxCost <= minCost {
		return boosts
	}
	rangeCost := maxCost - minCost
	for channelId, cost := range costs {
		score := (maxCost - cost) / rangeCost
		if score < 0 {
			score = 0
		}
		if score > 1 {
			score = 1
		}
		boosts[channelId] = int64(math.Round(float64(setting.PricePriorityMaxBoost) * score))
	}
	return boosts
}

func GetChannelEffectivePriorityWithPriceBoost(channelId int, configured int64, priceBoost int64) int64 {
	if IsChannelMonitor429TemporarilyBlocked(channelId) {
		return -1
	}
	return channelPriorityAfterRateLimit(channelId, configured)
}

func channelPriorityAfterRateLimit(channelId int, configured int64) int64 {
	if IsChannelMonitorBalanceBlocked(channelId) {
		return -1
	}
	effective := GetChannelEffectivePriority(channelId, configured)
	return applyMainFlowPriorityDowngrade(channelId, effective)
}

func GetChannelEffectivePriorityForRequest(channel *Channel, group string, modelName string, priceBoosts map[int]int64) int64 {
	if channel == nil {
		return 0
	}
	priceBoost := int64(0)
	if priceBoosts != nil {
		priceBoost = priceBoosts[channel.Id]
	}
	return GetChannelEffectivePriorityWithPriceBoost(channel.Id, channel.GetPriority(), priceBoost)
}

var (
	dynamicPriorityMu           sync.RWMutex
	dynamicPriorityCache        = map[int]ChannelDynamicPriorityStat{}
	dynamicPriorityUpdatedAt    int64
	channelModelHealthMu        sync.RWMutex
	channelModelHealthCache     = map[channelModelHealthKey]channelModelHealthStat{}
	channelModelHealthUpdatedAt int64
	balanceBlockMu              sync.RWMutex
	balanceBlockCache           = map[int]channelMonitorBalanceBlockInfo{}
	balanceBlockUpdatedAt       int64
	recoveryStatMu              sync.RWMutex
	recoveryStatCache           = map[int]channelMonitorRecoveryStat{}
	recoveryStatUpdatedAt       int64
	stabilityPrioritySyncMu     sync.Mutex
	stabilityPrioritySyncedAt   int64
	flowDispatchSelectMu        sync.Mutex
	flowDispatchSelectCursor    = map[string]int{}
	partialProbeSelectMu        sync.Mutex
	partialProbeSelectCursor    int
)

type channelMonitorBalanceBlockInfo struct {
	LastAt   int64
	Sample   string
	Source   string
	RuleName string
	Code     int
	Keywords []string
}

const channelMonitor429TemporaryBlockKey = "channel_monitor_429_temporary_block"

func RegisterChannelMonitorBalance403Failure(channelId, threshold, windowSeconds int, errorText string) (bool, error) {
	if channelId <= 0 {
		return false, fmt.Errorf("invalid channel_id")
	}
	if threshold < 1 {
		threshold = 3
	}
	if windowSeconds < 1 {
		windowSeconds = 60
	}
	tx := DB.Begin()
	if tx.Error != nil {
		return false, tx.Error
	}
	var channel Channel
	if err := lockForUpdate(tx).First(&channel, "id = ?", channelId).Error; err != nil {
		tx.Rollback()
		return false, err
	}
	info, _ := channel.GetMonitorBalance403Info()
	if info.Blocked {
		tx.Rollback()
		return true, nil
	}
	if channel.Status != common.ChannelStatusEnabled || channel.GetPriority() < 0 {
		tx.Rollback()
		return false, nil
	}
	now := time.Now().Unix()
	cutoff := now - int64(windowSeconds)
	kept := make([]int64, 0, len(info.FailureAt)+1)
	for _, failedAt := range info.FailureAt {
		if failedAt >= cutoff && failedAt <= now {
			kept = append(kept, failedAt)
		}
	}
	kept = append(kept, now)
	info.FailureAt = kept
	// A new balance failure starts a fresh block epoch; an earlier recovery
	// marker must not suppress this newer log entry, even within the same second.
	info.RecoveredAt = 0
	info.LastFailure = common.LocalLogPreview(strings.TrimSpace(errorText))
	if len(kept) >= threshold {
		info.Blocked = true
		info.OriginalPriority = channel.GetPriority()
		info.OriginalWeight = uint(channel.GetWeight())
		info.ProbeFailures = 0
		info.LongInterval = false
		info.NextProbeAt = now
		if channel.MonitorBalanceProtocol() != "" {
			info.NextProbeAt += 60
		}
		info.FailureAt = nil
		channel.SetMonitorBalance403Info(info)
		if err := tx.Model(&Channel{}).Where("id = ?", channelId).Updates(map[string]interface{}{
			"priority":   int64(-1),
			"weight":     uint(0),
			"other_info": channel.OtherInfo,
		}).Error; err != nil {
			tx.Rollback()
			return false, err
		}
	} else {
		channel.SetMonitorBalance403Info(info)
		if err := tx.Model(&Channel{}).Where("id = ?", channelId).Update("other_info", channel.OtherInfo).Error; err != nil {
			tx.Rollback()
			return false, err
		}
	}
	if err := tx.Commit().Error; err != nil {
		return false, err
	}
	if info.Blocked {
		InitChannelCache()
		common.SysLog(fmt.Sprintf("channel #%d temporarily blocked after repeated upstream HTTP 403 balance failures (%d within %d seconds)", channelId, len(kept), windowSeconds))
	}
	return info.Blocked, nil
}

func GetDueChannelMonitorBalance403Blocks(now int64) ([]*Channel, error) {
	if now <= 0 {
		now = time.Now().Unix()
	}
	var channels []*Channel
	if err := DB.Find(&channels).Error; err != nil {
		return nil, err
	}
	due := make([]*Channel, 0)
	logBlocks := getChannelMonitorBalanceBlocks()
	for _, channel := range channels {
		if channel.Status != common.ChannelStatusEnabled || channel.IsMonitorManuallyBlocked() {
			continue
		}
		info, ok := channel.GetMonitorBalance403Info()
		if block, exists := logBlocks[channel.Id]; exists && (!ok || !info.Blocked) &&
			block.LastAt > info.RecoveredAt && block.LastAt+60 <= now && block.IsBalanceRecoveryCandidate() &&
			channel.MonitorBalanceProtocol() != "" {
			// The dashboard also blocks dispatch from error logs before the
			// configured threshold. Adopt that block without changing its weights.
			if _, otherBlock := channel.GetMonitorTempBlockInfo(); otherBlock {
				continue
			}
			info.Blocked = true
			info.OriginalPriority = channel.GetPriority()
			info.OriginalWeight = uint(channel.GetWeight())
			info.NextProbeAt = block.LastAt + 60
			info.ProbeFailures = 0
			info.LongInterval = false
			info.LastFailure = block.Sample
			previous := channel.OtherInfo
			channel.SetMonitorBalance403Info(info)
			query := DB.Model(&Channel{}).Where("id = ? AND status = ?", channel.Id, common.ChannelStatusEnabled)
			if previous == "" {
				query = query.Where("(other_info IS NULL OR other_info = ?)", "")
			} else {
				query = query.Where("other_info = ?", previous)
			}
			result := query.UpdateColumn("other_info", channel.OtherInfo)
			if result.Error != nil {
				return nil, result.Error
			}
			if result.RowsAffected == 0 {
				continue
			}
			ok = true
		}
		if ok && info.Blocked && info.NextProbeAt <= now {
			due = append(due, channel)
		}
	}
	return due, nil
}

func (block channelMonitorBalanceBlockInfo) IsBalanceRecoveryCandidate() bool {
	return block.Source == "balance" || block.Code == 403 ||
		(block.Code != 429 && channelMonitorIsBalanceInsufficientError(block.Sample))
}

func RecordChannelMonitorBalance403Probe(channelId int, probeErr error, fastProbeLimit int, snapshots ...*Channel) error {
	if channelId <= 0 {
		return fmt.Errorf("invalid channel_id")
	}
	if fastProbeLimit < 1 {
		fastProbeLimit = 15
	}
	tx := DB.Begin()
	if tx.Error != nil {
		return tx.Error
	}
	var channel Channel
	if err := lockForUpdate(tx).First(&channel, "id = ?", channelId).Error; err != nil {
		tx.Rollback()
		return err
	}
	info, blocked := channel.GetMonitorBalance403Info()
	if len(snapshots) > 0 {
		prior := snapshots[0]
		old, _ := prior.GetMonitorBalance403Info()
		if old.NextProbeAt != info.NextProbeAt || old.ProbeFailures != info.ProbeFailures ||
			prior.Key != channel.Key || prior.GetBaseURL() != channel.GetBaseURL() ||
			prior.MonitorBalanceProtocol() != channel.MonitorBalanceProtocol() {
			tx.Rollback()
			return nil
		}
	}
	if !blocked || !info.Blocked || channel.Status != common.ChannelStatusEnabled || channel.IsMonitorManuallyBlocked() {
		tx.Rollback()
		return nil
	}
	if probeErr == nil {
		recoveredAt := time.Now().Unix()
		if channel.GetPriority() == -1 && channel.GetWeight() == 0 {
			channel.Priority = common.GetPointer(info.OriginalPriority)
			channel.Weight = common.GetPointer(info.OriginalWeight)
		}
		info.Blocked = false
		info.FailureAt = nil
		info.ProbeFailures = 0
		info.LongInterval = false
		info.NextProbeAt = 0
		info.RecoveredAt = recoveredAt
		channel.SetMonitorBalance403Info(info)
		if err := tx.Model(&Channel{}).Where("id = ?", channelId).Updates(map[string]interface{}{
			"priority":   channel.GetPriority(),
			"weight":     channel.GetWeight(),
			"other_info": channel.OtherInfo,
		}).Error; err != nil {
			tx.Rollback()
			return err
		}
		if err := channel.UpdateAbilities(tx); err != nil {
			tx.Rollback()
			return err
		}
		if err := tx.Commit().Error; err != nil {
			return err
		}
		InitChannelCache()
		ResetChannelDynamicPriorityCache()
		ResetGroupMonitorCache()
		NotifyChannelMonitorLogChanged(channelId)
		common.SysLog(fmt.Sprintf("channel #%d recovered after successful balance-403 probe", channelId))
		return nil
	}
	info.ProbeFailures++
	info.LastFailure = common.LocalLogPreview(strings.TrimSpace(probeErr.Error()))
	if info.ProbeFailures > fastProbeLimit {
		info.LongInterval = true
	}
	interval := int64(5)
	if channel.MonitorBalanceProtocol() != "" {
		interval = 60
	}
	if info.LongInterval {
		interval = 600
	}
	info.NextProbeAt = time.Now().Unix() + interval
	channel.SetMonitorBalance403Info(info)
	if err := tx.Model(&Channel{}).Where("id = ?", channelId).Update("other_info", channel.OtherInfo).Error; err != nil {
		tx.Rollback()
		return err
	}
	return tx.Commit().Error
}

func GetChannelMonitor429TemporaryBlock(channelId int) (ChannelMonitorTempBlockInfo, bool) {
	if channelId <= 0 {
		return ChannelMonitorTempBlockInfo{}, false
	}
	channel, err := GetChannelById(channelId, true)
	if err != nil {
		return ChannelMonitorTempBlockInfo{}, false
	}
	return channel.GetMonitorTempBlockInfo()
}

func IsChannelMonitor429TemporarilyBlocked(channelId int) bool {
	_, ok := GetChannelMonitor429TemporaryBlock(channelId)
	return ok
}

func GetChannelsWithChannelMonitor429TemporaryBlock() ([]*Channel, error) {
	if !operation_setting.GetChannelMonitorSetting().RateLimit429TemporaryBlockEnabled {
		return []*Channel{}, nil
	}
	var channels []*Channel
	if err := DB.Find(&channels).Error; err != nil {
		return nil, err
	}
	result := make([]*Channel, 0, len(channels))
	for _, channel := range channels {
		if _, ok := channel.GetMonitorTempBlockInfo(); ok {
			result = append(result, channel)
		}
	}
	return result, nil
}

func UpdateChannelMonitor429TemporaryBlock(channelId int, statusCode int, errorText string) error {
	if statusCode == 429 && operation_setting.GetChannelMonitorSetting().RateLimit429TemporaryBlockEnabled {
		return markChannelMonitor429TemporaryBlock(channelId, errorText)
	}
	return restoreChannelMonitor429TemporaryBlock(channelId, statusCode, errorText)
}

func markChannelMonitor429TemporaryBlock(channelId int, errorText string) error {
	if channelId <= 0 {
		return fmt.Errorf("invalid channel_id")
	}
	tx := DB.Begin()
	if tx.Error != nil {
		return tx.Error
	}
	var channel Channel
	if err := lockForUpdate(tx).First(&channel, "id = ?", channelId).Error; err != nil {
		tx.Rollback()
		return err
	}
	info, blocked := channel.GetMonitorTempBlockInfo()
	if !blocked {
		if channel.GetPriority() < 0 {
			tx.Rollback()
			return nil
		}
		info = ChannelMonitorTempBlockInfo{
			Blocked:          true,
			BlockedAt:        common.GetTimestamp(),
			OriginalPriority: channel.GetPriority(),
			OriginalWeight:   uint(channel.GetWeight()),
		}
	}
	info.LastTestAt = common.GetTimestamp()
	info.LastTestStatus = 429
	info.LastTestError = common.LocalLogPreview(strings.TrimSpace(errorText))
	channel.SetMonitorTempBlockInfo(info)
	otherInfo := channel.OtherInfo
	if err := tx.Model(&Channel{}).Where("id = ?", channelId).Updates(map[string]interface{}{
		"priority":   int64(-1),
		"weight":     uint(0),
		"other_info": otherInfo,
	}).Error; err != nil {
		tx.Rollback()
		return err
	}
	if err := tx.Commit().Error; err != nil {
		return err
	}
	InitChannelCache()
	return nil
}

func channelMonitor429AvailabilityGuard(tx *gorm.DB, channel *Channel) (bool, map[int]struct{}, error) {
	targetGroups := channelMonitor429GroupNames(channel)
	targetGroupSet := make(map[string]struct{}, len(targetGroups))
	for _, group := range targetGroups {
		if group != "" {
			targetGroupSet[group] = struct{}{}
		}
	}

	var channels []Channel
	if err := lockForUpdate(tx).
		Where("status = ?", common.ChannelStatusEnabled).
		Find(&channels).Error; err != nil {
		return false, nil, err
	}

	groupTotal := make(map[string]int, len(targetGroupSet))
	groupAvailable := make(map[string]int, len(targetGroupSet))
	tempBlocked := make(map[int]Channel, len(channels))
	for _, peer := range channels {
		peerGroups := channelMonitor429GroupNames(&peer)
		shared := false
		for _, group := range peerGroups {
			if _, ok := targetGroupSet[group]; !ok {
				continue
			}
			shared = true
			groupTotal[group]++
		}
		if !shared {
			continue
		}
		if _, blocked := peer.GetMonitorTempBlockInfo(); blocked {
			tempBlocked[peer.Id] = peer
			continue
		}
		if peer.Id != channel.Id && peer.GetPriority() >= 0 {
			for _, group := range peerGroups {
				if _, ok := targetGroupSet[group]; ok {
					groupAvailable[group]++
				}
			}
		}
	}

	affectedGroups := make(map[string]struct{})
	for group := range targetGroupSet {
		if groupTotal[group] <= 1 || groupAvailable[group] == 0 {
			affectedGroups[group] = struct{}{}
		}
	}
	if len(affectedGroups) == 0 {
		return false, nil, nil
	}

	restoreIDs := make(map[int]struct{})
	for id, peer := range tempBlocked {
		for _, group := range channelMonitor429GroupNames(&peer) {
			if _, affected := affectedGroups[group]; affected {
				restoreIDs[id] = struct{}{}
				break
			}
		}
	}
	return true, restoreIDs, nil
}

func channelMonitor429GroupNames(channel *Channel) []string {
	groups := channel.GetGroups()
	if len(groups) == 0 {
		return []string{"default"}
	}
	return groups
}

func restoreChannelMonitor429TemporaryBlockInTx(tx *gorm.DB, channelId int) error {
	var channel Channel
	if err := lockForUpdate(tx).First(&channel, "id = ?", channelId).Error; err != nil {
		return err
	}
	info, blocked := channel.GetMonitorTempBlockInfo()
	if !blocked || channel.IsMonitorManuallyBlocked() {
		return nil
	}
	updates := map[string]interface{}{}
	if channel.GetPriority() == -1 && channel.GetWeight() == 0 {
		updates["priority"] = info.OriginalPriority
		updates["weight"] = info.OriginalWeight
	}
	channel.ClearMonitorTempBlockInfo()
	updates["other_info"] = channel.OtherInfo
	return tx.Model(&Channel{}).Where("id = ?", channelId).Updates(updates).Error
}

func restoreChannelMonitor429TemporaryBlock(channelId int, statusCode int, errorText string) error {
	if channelId <= 0 {
		return fmt.Errorf("invalid channel_id")
	}
	tx := DB.Begin()
	if tx.Error != nil {
		return tx.Error
	}
	var channel Channel
	if err := lockForUpdate(tx).First(&channel, "id = ?", channelId).Error; err != nil {
		tx.Rollback()
		return err
	}
	info, blocked := channel.GetMonitorTempBlockInfo()
	if !blocked || channel.IsMonitorManuallyBlocked() {
		tx.Rollback()
		return nil
	}

	channelWasStillTemporarilyBlocked := channel.GetPriority() == -1 && channel.GetWeight() == 0
	updates := map[string]interface{}{}
	if channelWasStillTemporarilyBlocked {
		updates["priority"] = info.OriginalPriority
		updates["weight"] = info.OriginalWeight
	}
	channel.ClearMonitorTempBlockInfo()
	updates["other_info"] = channel.OtherInfo
	if err := tx.Model(&Channel{}).Where("id = ?", channelId).Updates(updates).Error; err != nil {
		tx.Rollback()
		return err
	}
	if err := tx.Commit().Error; err != nil {
		return err
	}
	InitChannelCache()
	common.SysLog(fmt.Sprintf("channel #%d 429 temporary block recovered by status %d: %s", channelId, statusCode, common.LocalLogPreview(errorText)))
	return nil
}

func channelMonitorApplyResetCutoff(since int64) int64 {
	return since
}

func channelMonitorChannelResetMapAfter(since int64) map[int]int64 {
	setting := operation_setting.GetChannelMonitorSetting()
	result := map[int]int64{}
	for key, resetAt := range setting.DynamicPriorityChannelResetAt {
		if resetAt <= since {
			continue
		}
		channelId, err := strconv.Atoi(strings.TrimSpace(key))
		if err != nil || channelId <= 0 {
			continue
		}
		result[channelId] = resetAt
	}
	return result
}

func applyChannelMonitorChannelResetWhere(db *gorm.DB, since int64) *gorm.DB {
	for channelId, resetAt := range channelMonitorChannelResetMapAfter(since) {
		db = db.Where("NOT (channel_id = ? AND created_at < ?)", channelId, resetAt)
	}
	return db
}

func channelMonitorResetRawWhere(since int64) (string, []any) {
	resetMap := channelMonitorChannelResetMapAfter(since)
	if len(resetMap) == 0 {
		return "", nil
	}
	parts := make([]string, 0, len(resetMap))
	args := make([]any, 0, len(resetMap)*2)
	channelIds := make([]int, 0, len(resetMap))
	for channelId := range resetMap {
		channelIds = append(channelIds, channelId)
	}
	sort.Ints(channelIds)
	for _, channelId := range channelIds {
		parts = append(parts, "NOT (channel_id = ? AND created_at < ?)")
		args = append(args, channelId, resetMap[channelId])
	}
	return " AND " + strings.Join(parts, " AND "), args
}

func refreshDynamicPriorityCacheIfNeeded(force bool) {
	setting := operation_setting.GetChannelMonitorSetting()
	if !operation_setting.ChannelMonitorUseStabilityPriority() && !operation_setting.ChannelMonitorUseMainFlow() {
		dynamicPriorityMu.Lock()
		dynamicPriorityCache = map[int]ChannelDynamicPriorityStat{}
		dynamicPriorityUpdatedAt = time.Now().Unix()
		dynamicPriorityMu.Unlock()
		return
	}
	now := time.Now().Unix()
	maxAge := int64(30)
	if setting.DynamicPriorityWindowMinutes > 0 {
		maxAge = int64(setting.DynamicPriorityWindowMinutes * 60 / 2)
		if maxAge < 10 {
			maxAge = 10
		}
		if maxAge > 60 {
			maxAge = 60
		}
	}
	dynamicPriorityMu.RLock()
	updatedAt := dynamicPriorityUpdatedAt
	dynamicPriorityMu.RUnlock()
	if !force && updatedAt > 0 && now-updatedAt < maxAge {
		return
	}

	window := time.Duration(setting.DynamicPriorityWindowMinutes) * time.Minute
	if window <= 0 {
		window = 5 * time.Minute
	}
	since := channelMonitorApplyResetCutoff(time.Now().Add(-window).Unix())
	refreshChannelModelHealthCacheIfNeeded(force)
	channelModelHealthMu.RLock()
	channelHealth := make(map[int]channelModelHealthStat)
	for key, stat := range channelModelHealthCache {
		if key.ModelName == "" {
			channelHealth[key.ChannelId] = stat
		}
	}
	channelModelHealthMu.RUnlock()
	latencyByChannel := getRecentChannelLatencyMs(since)
	immediateFailures := getChannelMonitorImmediateFailureChannels(since)
	next := make(map[int]ChannelDynamicPriorityStat, len(channelHealth))
	for channelId, health := range channelHealth {
		total := health.SuccessCount + health.ErrorCount
		failureRate := float64(0)
		if total > 0 {
			failureRate = float64(health.ErrorCount) / float64(total)
		}
		avgUseTimeMs := 0
		if latencyMs, ok := latencyByChannel[channelId]; ok && latencyMs > 0 {
			avgUseTimeMs = latencyMs
		}
		_, immediateFailure := immediateFailures[channelId]
		effectiveSuccessRate, failureStatsMatured := channelMonitorEffectiveSuccessRate(
			health.SuccessCount,
			health.ErrorCount,
			immediateFailure,
		)
		score := int64(math.Round(channelMonitorMinScore(effectiveSuccessRate, channelMonitorLatencyScore(avgUseTimeMs))))
		if score < 0 {
			score = 0
		}
		if score > 100 {
			score = 100
		}
		penalty := int64(100) - score
		next[channelId] = ChannelDynamicPriorityStat{
			ChannelId:            channelId,
			SuccessCount:         health.SuccessCount,
			ErrorCount:           health.ErrorCount,
			TotalCount:           total,
			FailureRate:          failureRate,
			FailureStatsMatured:  failureStatsMatured,
			ImmediateFailure:     immediateFailure,
			EffectiveSuccessRate: effectiveSuccessRate,
			Penalty:              penalty,
			EffectivePriority:    score,
			AvgUseTimeMs:         avgUseTimeMs,
		}
	}
	dynamicPriorityMu.Lock()
	dynamicPriorityCache = next
	dynamicPriorityUpdatedAt = now
	dynamicPriorityMu.Unlock()
}

func refreshChannelModelHealthCacheIfNeeded(force bool) {
	setting := operation_setting.GetChannelMonitorSetting()
	if LOG_DB == nil {
		return
	}
	if !setting.DynamicPriorityEnabled {
		channelModelHealthMu.Lock()
		channelModelHealthCache = map[channelModelHealthKey]channelModelHealthStat{}
		channelModelHealthUpdatedAt = time.Now().Unix()
		channelModelHealthMu.Unlock()
		return
	}

	now := time.Now().Unix()
	maxAge := int64(30)
	if setting.DynamicPriorityWindowMinutes > 0 {
		maxAge = int64(setting.DynamicPriorityWindowMinutes * 60 / 2)
		if maxAge < 10 {
			maxAge = 10
		}
		if maxAge > 60 {
			maxAge = 60
		}
	}
	channelModelHealthMu.RLock()
	updatedAt := channelModelHealthUpdatedAt
	channelModelHealthMu.RUnlock()
	if !force && updatedAt > 0 && now-updatedAt < maxAge {
		return
	}

	window := time.Duration(setting.DynamicPriorityWindowMinutes) * time.Minute
	if window <= 0 {
		window = 5 * time.Minute
	}
	since := channelMonitorApplyResetCutoff(time.Now().Add(-window).Unix())
	var logs []Log
	query := LOG_DB.Model(&Log{}).
		Select("channel_id, model_name, type, use_time, created_at, content, other").
		Where("created_at >= ? AND channel_id > 0 AND type IN ?", since, []int{LogTypeConsume, LogTypeError})
	err := applyChannelMonitorChannelResetWhere(query, since).
		Order("created_at ASC, id ASC").
		Find(&logs).Error
	if err != nil {
		common.SysError("failed to refresh channel model health cache: " + err.Error())
		return
	}

	accumulators := make(map[channelModelHealthKey]*channelModelHealthAccumulator)
	channelTotals := make(map[int]*channelModelHealthAccumulator)
	for i := range logs {
		item := &logs[i]
		key := channelModelHealthKey{ChannelId: item.ChannelId, ModelName: strings.TrimSpace(item.ModelName)}
		acc := accumulators[key]
		if acc == nil {
			acc = &channelModelHealthAccumulator{}
			accumulators[key] = acc
		}
		totalAcc := channelTotals[item.ChannelId]
		if totalAcc == nil {
			totalAcc = &channelModelHealthAccumulator{}
			channelTotals[item.ChannelId] = totalAcc
		}
		decay := channelMonitorTimeDecay(now - item.CreatedAt)
		if item.Type == LogTypeConsume {
			channelMonitorApplyHealthSuccess(acc, item, decay)
			channelMonitorApplyHealthSuccess(totalAcc, item, decay)
			continue
		}
		weight, emptyResponse := channelMonitorFailureWeight(item)
		if weight <= 0 {
			continue
		}
		channelMonitorApplyHealthFailure(acc, item, weight*decay, emptyResponse)
		channelMonitorApplyHealthFailure(totalAcc, item, weight*decay, emptyResponse)
	}

	next := make(map[channelModelHealthKey]channelModelHealthStat, len(accumulators)+len(channelTotals))
	for key, acc := range accumulators {
		next[key] = channelMonitorFinalizeHealthAccumulator(acc)
	}
	for channelId, acc := range channelTotals {
		stat := channelMonitorFinalizeHealthAccumulator(acc)
		// Empty-response circuit breaking is model-scoped. The channel aggregate
		// remains a fallback health signal and must not hide unrelated models.
		stat.HealthState = "normal"
		stat.ConsecutiveEmptyResponses = 0
		next[channelModelHealthKey{ChannelId: channelId}] = stat
	}

	channelModelHealthMu.Lock()
	channelModelHealthCache = next
	channelModelHealthUpdatedAt = now
	channelModelHealthMu.Unlock()
}

func channelMonitorTimeDecay(ageSeconds int64) float64 {
	switch {
	case ageSeconds <= 60:
		return 1
	case ageSeconds <= 180:
		return 0.6
	default:
		return 0.3
	}
}

func channelMonitorLogMetadata(item *Log) map[string]any {
	values := map[string]any{}
	if item != nil && strings.TrimSpace(item.Other) != "" {
		_ = common.UnmarshalJsonStr(item.Other, &values)
	}
	return values
}

func channelMonitorAdminMetadata(values map[string]any) map[string]any {
	admin, _ := values["admin_info"].(map[string]any)
	return admin
}

func channelMonitorMetadataInt(values map[string]any, key string) int {
	switch value := values[key].(type) {
	case float64:
		return int(value)
	case int:
		return value
	case string:
		parsed, _ := strconv.Atoi(strings.TrimSpace(value))
		return parsed
	default:
		return 0
	}
}

func ChannelRequestRejection(code, message string) string {
	message = strings.ToLower(message)
	switch strings.ToLower(code) {
	case "content_policy_violation", "content_filter", "prompt_blocked", "cyber_policy":
		return "content_policy_violation"
	}
	if strings.Contains(message, "content_policy_violation") || strings.Contains(message, "该分组已拦截高风险请求") {
		return "content_policy_violation"
	}
	if strings.Contains(message, "function_call_output requires call_id") {
		return "missing_call_id"
	}
	return ""
}

func channelMonitorFailureWeight(item *Log) (float64, bool) {
	if item == nil {
		return 0, false
	}
	values := channelMonitorLogMetadata(item)
	errorCode := strings.ToLower(strings.TrimSpace(fmt.Sprint(values["error_code"])))
	statusCode := channelMonitorMetadataInt(values, "status_code")
	if statusCode == 0 {
		statusCode = channelMonitorMetadataInt(channelMonitorAdminMetadata(values), "upstream_status_code")
	}
	content := strings.ToLower(item.Content)
	if ChannelRequestRejection(errorCode, content) != "" {
		return 0, false
	}
	if errorCode == "empty_response" || strings.Contains(content, "empty response") || strings.Contains(content, "empty_response") {
		return 2, true
	}
	if strings.Contains(errorCode, "insufficient_user_quota") ||
		strings.Contains(errorCode, "pre_consume_token_quota_failed") ||
		strings.Contains(errorCode, "invalid_request") ||
		strings.Contains(errorCode, "read_request_body_failed") ||
		strings.Contains(content, "context canceled") ||
		strings.Contains(content, "client disconnected") {
		return 0, false
	}
	switch statusCode {
	case 401, 403:
		return 5, false
	case 429:
		return 1.5, false
	case 500, 502, 503:
		return 1.5, false
	case 504, 524:
		return 1.2, false
	}
	if strings.Contains(content, "timeout") || strings.Contains(content, "timed out") || strings.Contains(content, "deadline exceeded") {
		return 1.2, false
	}
	if errorCode == "bad_response" || errorCode == "bad_response_body" || errorCode == "read_response_body_failed" {
		return 1.5, false
	}
	return 1, false
}

func channelMonitorApplyHealthSuccess(acc *channelModelHealthAccumulator, item *Log, decay float64) {
	acc.SuccessCount++
	acc.TotalCount++
	acc.WeightedSuccess += decay
	acc.useTimeSum += int64(item.UseTime)
	acc.ConsecutiveFailures = 0
	acc.ConsecutiveEmptyResponses = 0
	acc.ConsecutiveSuccesses++
	acc.LastSuccessAt = item.CreatedAt
	acc.emptyStreak = 0
	if !acc.circuitTriggered {
		return
	}
	values := channelMonitorLogMetadata(item)
	isTest, _ := values["channel_test"].(bool)
	if !isTest {
		isTest, _ = channelMonitorAdminMetadata(values)["channel_test"].(bool)
	}
	if isTest {
		acc.probeSuccessesAfterTrip++
		return
	}
	acc.realSuccessesAfterTrip++
}

func channelMonitorApplyHealthFailure(acc *channelModelHealthAccumulator, item *Log, weight float64, emptyResponse bool) {
	acc.ErrorCount++
	acc.TotalCount++
	acc.WeightedFailure += weight
	acc.ConsecutiveFailures++
	acc.ConsecutiveSuccesses = 0
	acc.LastFailureAt = item.CreatedAt
	if !emptyResponse {
		acc.emptyStreak = 0
		acc.ConsecutiveEmptyResponses = 0
		return
	}
	acc.emptyStreak++
	acc.ConsecutiveEmptyResponses = acc.emptyStreak
	if acc.emptyStreak >= 3 {
		acc.circuitTriggered = true
		acc.realSuccessesAfterTrip = 0
		acc.probeSuccessesAfterTrip = 0
	}
}

func channelMonitorFinalizeHealthAccumulator(acc *channelModelHealthAccumulator) channelModelHealthStat {
	stat := acc.channelModelHealthStat
	stat.WeightedSuccess = acc.WeightedSuccess
	stat.WeightedFailure = acc.WeightedFailure
	stat.SuccessRate = (acc.WeightedSuccess + 18) / (acc.WeightedSuccess + acc.WeightedFailure + 20) * 100
	if acc.SuccessCount > 0 {
		stat.AvgUseTimeMs = int(acc.useTimeSum * 1000 / acc.SuccessCount)
	}
	stat.HealthState = "normal"
	if acc.circuitTriggered {
		switch {
		case acc.realSuccessesAfterTrip >= 2:
			stat.HealthState = "normal"
		case acc.realSuccessesAfterTrip == 1:
			stat.HealthState = "recovering"
		case acc.probeSuccessesAfterTrip > 0:
			stat.HealthState = "half_open"
		default:
			stat.HealthState = "empty_circuit"
		}
	} else if stat.ConsecutiveEmptyResponses >= 2 {
		stat.HealthState = "empty_degraded"
	} else if stat.ConsecutiveEmptyResponses == 1 {
		stat.HealthState = "empty_penalty"
	}
	return stat
}

func channelMonitorSmoothedSuccessRate(successCount int64, errorCount int64) float64 {
	if successCount < 0 {
		successCount = 0
	}
	if errorCount < 0 {
		errorCount = 0
	}
	return float64(successCount+18) / float64(successCount+errorCount+20) * 100
}

func getChannelModelHealthStat(channelId int, modelName string) channelModelHealthStat {
	refreshChannelModelHealthCacheIfNeeded(false)
	modelName = strings.TrimSpace(modelName)
	channelModelHealthMu.RLock()
	defer channelModelHealthMu.RUnlock()
	if stat, ok := channelModelHealthCache[channelModelHealthKey{ChannelId: channelId, ModelName: modelName}]; ok {
		return stat
	}
	normalizedModel := strings.TrimSpace(ratio_setting.RoutingMatchModelName(modelName))
	if normalizedModel != "" && normalizedModel != modelName {
		if stat, ok := channelModelHealthCache[channelModelHealthKey{ChannelId: channelId, ModelName: normalizedModel}]; ok {
			return stat
		}
	}
	if stat, ok := channelModelHealthCache[channelModelHealthKey{ChannelId: channelId}]; ok {
		return stat
	}
	return channelModelHealthStat{SuccessRate: 90}
}

func channelMonitorUnifiedDispatchScore(stat channelModelHealthStat, responseTimeMs int, modelName string) float64 {
	successRate := stat.SuccessRate
	if successRate <= 0 && stat.TotalCount == 0 {
		successRate = 90
	}
	switch stat.HealthState {
	case "empty_circuit":
		return 0
	case "half_open":
		successRate = math.Min(successRate, 20)
	case "recovering":
		successRate = math.Min(successRate, 60)
	case "empty_degraded":
		return 1
	case "empty_penalty":
		successRate *= 0.3
	}
	if operation_setting.ChannelMonitorIsLatencyExemptModel(modelName) {
		return successRate
	}
	latencyMs := stat.AvgUseTimeMs
	if latencyMs <= 0 {
		latencyMs = responseTimeMs
	}
	return successRate*0.9 + channelMonitorLatencyScore(latencyMs)*0.1
}

func channelMonitorUnifiedDispatchWeight(candidate MainFlowDispatchCandidate, stat channelModelHealthStat) int {
	score := channelMonitorUnifiedDispatchScore(stat, candidate.ResponseTimeMs, candidate.ModelName)
	healthFactor := score / 100
	baseWeight := candidate.Weight + 10
	if baseWeight < 1 {
		baseWeight = 1
	}
	weight := int(math.Round(float64(baseWeight) * healthFactor * healthFactor))
	if weight < 1 {
		return 1
	}
	return weight
}

func IsChannelMonitorModelCircuitOpen(channelId int, modelName string) bool {
	if channelId <= 0 || strings.TrimSpace(modelName) == "" {
		return false
	}
	return ChannelMonitorModelDispatchEndpoint(channelId, modelName) != "" || getChannelModelHealthStat(channelId, modelName).HealthState == "empty_circuit"
}

func GetChannelMonitorProbe(channelId int) (modelName, endpoint string) {
	if name, path := getChannelMonitorDispatchProbe(channelId); name != "" {
		return name, path
	}
	refreshChannelModelHealthCacheIfNeeded(false)
	channelModelHealthMu.RLock()
	defer channelModelHealthMu.RUnlock()
	for key, stat := range channelModelHealthCache {
		if key.ChannelId == channelId && key.ModelName != "" && stat.HealthState == "empty_circuit" {
			return key.ModelName, ""
		}
	}
	return "", ""
}

func GetChannelMonitorProbeModel(channelId int) string {
	name, _ := GetChannelMonitorProbe(channelId)
	return name
}

func GetChannelDynamicPriorityPenalty(channelId int) int64 {
	if !operation_setting.ChannelMonitorUseStabilityPriority() || channelId <= 0 {
		return 0
	}
	refreshDynamicPriorityCacheIfNeeded(false)
	dynamicPriorityMu.RLock()
	defer dynamicPriorityMu.RUnlock()
	return dynamicPriorityCache[channelId].Penalty
}

func ResetChannelDynamicPriorityCache() {
	dynamicPriorityMu.Lock()
	dynamicPriorityCache = map[int]ChannelDynamicPriorityStat{}
	dynamicPriorityUpdatedAt = 0
	dynamicPriorityMu.Unlock()
	channelModelHealthMu.Lock()
	channelModelHealthCache = map[channelModelHealthKey]channelModelHealthStat{}
	channelModelHealthUpdatedAt = 0
	channelModelHealthMu.Unlock()
	balanceBlockMu.Lock()
	balanceBlockCache = map[int]channelMonitorBalanceBlockInfo{}
	balanceBlockUpdatedAt = 0
	balanceBlockMu.Unlock()
	recoveryStatMu.Lock()
	recoveryStatCache = map[int]channelMonitorRecoveryStat{}
	recoveryStatUpdatedAt = 0
	recoveryStatMu.Unlock()
	stabilityPrioritySyncMu.Lock()
	stabilityPrioritySyncedAt = 0
	stabilityPrioritySyncMu.Unlock()
}

func NotifyChannelMonitorLogChanged(channelId int) {
	if channelId <= 0 {
		return
	}
	if !operation_setting.ChannelMonitorUseStabilityPriority() &&
		!operation_setting.ChannelMonitorUseMainFlow() &&
		!operation_setting.GetChannelMonitorSetting().BalanceInsufficientBlockEnabled &&
		!operation_setting.ChannelMonitorHasBlockingUpstreamErrorRule() {
		return
	}
	dynamicPriorityMu.Lock()
	dynamicPriorityUpdatedAt = 0
	dynamicPriorityMu.Unlock()
	channelModelHealthMu.Lock()
	channelModelHealthUpdatedAt = 0
	channelModelHealthMu.Unlock()
	balanceBlockMu.Lock()
	balanceBlockUpdatedAt = 0
	balanceBlockMu.Unlock()
	recoveryStatMu.Lock()
	recoveryStatUpdatedAt = 0
	recoveryStatMu.Unlock()
}

func SyncChannelStabilityPrioritiesToDB(force bool) error {
	if !operation_setting.ChannelMonitorUseStabilityPriority() {
		return nil
	}

	stabilityPrioritySyncMu.Lock()
	defer stabilityPrioritySyncMu.Unlock()

	now := time.Now().Unix()
	if !force && stabilityPrioritySyncedAt > 0 && now-stabilityPrioritySyncedAt < 10 {
		return nil
	}

	refreshDynamicPriorityCacheIfNeeded(force)

	dynamicPriorityMu.RLock()
	scores := make(map[int]int64, len(dynamicPriorityCache))
	for channelId, stat := range dynamicPriorityCache {
		if channelId <= 0 || stat.TotalCount <= 0 {
			continue
		}
		score := stat.EffectivePriority
		if score < 0 {
			score = 0
		}
		if score > 100 {
			score = 100
		}
		scores[channelId] = score
	}
	dynamicPriorityMu.RUnlock()

	if len(scores) == 0 {
		stabilityPrioritySyncedAt = now
		return nil
	}

	tx := DB.Begin()
	if tx.Error != nil {
		return tx.Error
	}

	changed := int64(0)
	for channelId, score := range scores {
		weight := channelMonitorWeightForPriority(score)
		result := tx.Model(&Channel{}).
			Where("id = ? AND (priority IS NULL OR priority >= 0) AND ((priority IS NULL OR priority <> ?) OR weight <> ?)", channelId, score, weight).
			Updates(map[string]interface{}{"priority": score, "weight": weight})
		if result.Error != nil {
			tx.Rollback()
			return result.Error
		}
		changed += result.RowsAffected

		result = tx.Model(&Ability{}).
			Where("channel_id = ? AND (priority IS NULL OR priority >= 0) AND ((priority IS NULL OR priority <> ?) OR weight <> ?)", channelId, score, weight).
			Updates(map[string]interface{}{"priority": score, "weight": weight})
		if result.Error != nil {
			tx.Rollback()
			return result.Error
		}
		changed += result.RowsAffected
	}

	if err := tx.Commit().Error; err != nil {
		return err
	}
	stabilityPrioritySyncedAt = now
	if changed > 0 {
		InitChannelCache()
	}
	return nil
}

func ResetChannelStabilityPrioritiesTo100() error {
	tx := DB.Begin()
	if tx.Error != nil {
		return tx.Error
	}
	if err := tx.Session(&gorm.Session{AllowGlobalUpdate: true}).Model(&Channel{}).
		Where("priority IS NULL OR priority >= 0").
		Updates(map[string]interface{}{"priority": int64(100), "weight": uint(100)}).Error; err != nil {
		tx.Rollback()
		return err
	}
	if err := tx.Session(&gorm.Session{AllowGlobalUpdate: true}).Model(&Ability{}).
		Where("priority IS NULL OR priority >= 0").
		Updates(map[string]interface{}{"priority": int64(100), "weight": uint(100)}).Error; err != nil {
		tx.Rollback()
		return err
	}
	if err := tx.Commit().Error; err != nil {
		return err
	}
	InitChannelCache()
	return nil
}

func ResetChannelStabilityPriorityTo100(channelId int) error {
	if channelId <= 0 {
		return fmt.Errorf("invalid channel_id")
	}
	tx := DB.Begin()
	if tx.Error != nil {
		return tx.Error
	}
	if err := tx.Model(&Channel{}).
		Where("id = ? AND (priority IS NULL OR priority >= 0)", channelId).
		Updates(map[string]interface{}{"priority": int64(100), "weight": uint(100)}).Error; err != nil {
		tx.Rollback()
		return err
	}
	if err := tx.Model(&Ability{}).
		Where("channel_id = ? AND (priority IS NULL OR priority >= 0)", channelId).
		Updates(map[string]interface{}{"priority": int64(100), "weight": uint(100)}).Error; err != nil {
		tx.Rollback()
		return err
	}
	if err := tx.Commit().Error; err != nil {
		return err
	}
	InitChannelCache()
	return nil
}

func syncChannelMonitorWindowPrioritiesToDB(scores map[int]int64) error {
	if !operation_setting.ChannelMonitorUseStabilityPriority() || len(scores) == 0 {
		return nil
	}
	tx := DB.Begin()
	if tx.Error != nil {
		return tx.Error
	}
	changed := int64(0)
	for channelId, score := range scores {
		if channelId <= 0 {
			continue
		}
		if score < 0 {
			score = 0
		}
		if score > 100 {
			score = 100
		}
		weight := channelMonitorWeightForPriority(score)
		result := tx.Model(&Channel{}).
			Where("id = ? AND (priority IS NULL OR priority >= 0) AND ((priority IS NULL OR priority <> ?) OR weight <> ?)", channelId, score, weight).
			Updates(map[string]interface{}{"priority": score, "weight": weight})
		if result.Error != nil {
			tx.Rollback()
			return result.Error
		}
		changed += result.RowsAffected
		result = tx.Model(&Ability{}).
			Where("channel_id = ? AND (priority IS NULL OR priority >= 0) AND ((priority IS NULL OR priority <> ?) OR weight <> ?)", channelId, score, weight).
			Updates(map[string]interface{}{"priority": score, "weight": weight})
		if result.Error != nil {
			tx.Rollback()
			return result.Error
		}
		changed += result.RowsAffected
	}
	if err := tx.Commit().Error; err != nil {
		return err
	}
	if changed > 0 {
		InitChannelCache()
	}
	return nil
}

func GetChannelEffectivePriority(channelId int, configured int64) int64 {
	if configured < 0 {
		return -1
	}
	if operation_setting.ChannelMonitorUseStabilityPriority() && channelId > 0 {
		refreshDynamicPriorityCacheIfNeeded(false)
		dynamicPriorityMu.RLock()
		stat, ok := dynamicPriorityCache[channelId]
		dynamicPriorityMu.RUnlock()
		if ok && stat.TotalCount > 0 {
			if stat.ImmediateFailure {
				return -1
			}
			if stat.EffectivePriority < 0 {
				return 0
			}
			return stat.EffectivePriority
		}
	}
	return configured
}

func applyMainFlowPriorityDowngrade(channelId int, priority int64) int64 {
	if priority < 0 || channelId <= 0 || !operation_setting.ChannelMonitorUseMainFlow() {
		return priority
	}
	mainSet := operation_setting.ChannelMonitorMainFlowChannelSet()
	if _, ok := mainSet[channelId]; !ok {
		return priority
	}
	info := GetChannelMainFlowScheduleInfo(channelId, 0)
	if info.DispatchMode == "primary" || info.DispatchMode == "primary_waiting" {
		return priority
	}
	capPriority := int64(channelMonitorPrimaryRetentionShare(info))
	if capPriority < 0 {
		capPriority = 0
	}
	if capPriority > 100 {
		capPriority = 100
	}
	if capPriority < priority {
		return capPriority
	}
	return priority
}

func getChannelDynamicPriorityStat(channelId int) (ChannelDynamicPriorityStat, bool) {
	if channelId <= 0 {
		return ChannelDynamicPriorityStat{}, false
	}
	refreshDynamicPriorityCacheIfNeeded(false)
	dynamicPriorityMu.RLock()
	stat, ok := dynamicPriorityCache[channelId]
	dynamicPriorityMu.RUnlock()
	return stat, ok
}

func clampTrafficShare(value int) int {
	if value < 0 {
		return 0
	}
	if value > 100 {
		return 100
	}
	return value
}

func channelMonitorLatencyScore(latencyMs int) float64 {
	setting := operation_setting.GetChannelMonitorSetting()
	level := channelMonitorSlowLevel(latencyMs, setting)
	switch {
	case latencyMs <= 0:
		return 100
	case level <= 0:
		return 100
	case level == 1:
		return 95
	case level == 2:
		return 80
	case level == 3:
		return 45
	case level == 4:
		return 30
	default:
		return 0
	}
}

func channelMonitorSlowLevel(latencyMs int, setting *operation_setting.ChannelMonitorSetting) int {
	if latencyMs <= 0 {
		return 0
	}
	if setting == nil {
		setting = operation_setting.GetChannelMonitorSetting()
	}
	switch {
	case setting.MainFlowSlowBlockMs > 0 && latencyMs >= setting.MainFlowSlowBlockMs:
		return 5
	case setting.MainFlowSlowLevel4Ms > 0 && latencyMs >= setting.MainFlowSlowLevel4Ms:
		return 4
	case setting.MainFlowSlowLevel3Ms > 0 && latencyMs >= setting.MainFlowSlowLevel3Ms:
		return 3
	case setting.MainFlowSlowLevel2Ms > 0 && latencyMs >= setting.MainFlowSlowLevel2Ms:
		return 2
	case setting.MainFlowSlowLevel1Ms > 0 && latencyMs >= setting.MainFlowSlowLevel1Ms:
		return 1
	default:
		return 0
	}
}

func channelMonitorSlowLevelLabel(level int) string {
	switch level {
	case 1:
		return "慢速降权Ⅰ"
	case 2:
		return "慢速降权Ⅱ"
	case 3:
		return "慢速降权Ⅲ"
	case 4, 5:
		return "慢速降权Ⅳ"
	default:
		return ""
	}
}

func channelMonitorSlowLevelMode(level int) string {
	switch level {
	case 1:
		return "slow_divert_l1"
	case 2:
		return "slow_divert_l2"
	case 3:
		return "slow_divert_l3"
	case 4:
		return "slow_divert_l4"
	case 5:
		return "slow_block"
	default:
		return ""
	}
}

func channelMonitorSlowRetentionShare(level int) int {
	switch level {
	case 1:
		return 95
	case 2:
		return 80
	case 3:
		return 10
	case 4:
		share := clampTrafficShare(operation_setting.GetChannelMonitorSetting().MainFlowCriticalShare)
		if share <= 0 {
			return 1
		}
		return share
	case 5:
		return 0
	default:
		return 100
	}
}

func channelMonitorApplySlowDispatch(info *ChannelMainFlowScheduleInfo, latencyMs int, level int) bool {
	if info == nil || level <= 0 {
		return false
	}
	label := channelMonitorSlowLevelLabel(level)
	mode := channelMonitorSlowLevelMode(level)
	if label == "" || mode == "" {
		return false
	}
	retention := channelMonitorSlowRetentionShare(level)
	info.DispatchMode = mode
	info.DispatchModeLabel = label
	info.TrafficShare = retention
	if level >= 5 {
		info.DispatchReason = fmt.Sprintf("首字/用时 %dms 达到超时阈值，正常调度不分流；若全组进入灾备，仍参与灾备共流恢复", latencyMs)
	} else {
		released := 100 - retention
		if released < 0 {
			released = 0
		}
		info.DispatchReason = fmt.Sprintf("首字/用时 %dms 触发%s，释放原本流量约 %d%% 给其他主力/副力/接力", latencyMs, label, released)
	}
	return true
}

func channelMonitorMinScore(values ...float64) float64 {
	score := float64(100)
	for _, value := range values {
		if value < score {
			score = value
		}
	}
	if score < 0 {
		return 0
	}
	if score > 100 {
		return 100
	}
	return score
}

func GetChannelMainFlowScheduleInfo(channelId int, responseTimeMs int) ChannelMainFlowScheduleInfo {
	return GetChannelMainFlowScheduleInfoForModel(channelId, responseTimeMs, "")
}

func GetChannelMainFlowScheduleInfoForModel(channelId int, responseTimeMs int, modelName string) ChannelMainFlowScheduleInfo {
	setting := operation_setting.GetChannelMonitorSetting()
	flowRole := operation_setting.ChannelMonitorFlowRole(channelId)
	info := ChannelMainFlowScheduleInfo{
		ChannelId:         channelId,
		FlowRole:          flowRole,
		DispatchMode:      "normal",
		DispatchModeLabel: "正常调度",
		TrafficShare:      100,
		ScheduleScore:     100,
		LatencyScore:      100,
		SuccessRate:       100,
		AvgUseTimeMs:      responseTimeMs,
	}
	isMainFlow := flowRole == operation_setting.ChannelMonitorFlowRolePrimary
	info.MainFlow = isMainFlow
	if recovery, ok := getChannelMonitorRecoveryStat(channelId); ok {
		setChannelMainFlowRecoveryStat(&info, recovery)
	}
	if block, ok := GetChannelMonitorBalanceBlockInfo(channelId); ok {
		setChannelMainFlowBalanceBlocked(&info, block)
		return info
	}
	if ChannelMonitorModelDispatchEndpoint(channelId, modelName) != "" {
		info.DispatchMode = "request_error_circuit"
		info.DispatchModeLabel = "上游错误暂停调度"
		info.TrafficShare = 0
		info.ScheduleScore = 0
		info.DispatchReason = "上游请求协议不兼容，暂时停止该模型调度；原模型探测成功或冷却结束后恢复"
		return info
	}
	if !operation_setting.ChannelMonitorUseMainFlow() {
		return info
	}

	stat, ok := getChannelDynamicPriorityStat(channelId)
	modelHealth := getChannelModelHealthStat(channelId, modelName)
	successRate := float64(100)
	if strings.TrimSpace(modelName) != "" && modelHealth.TotalCount > 0 {
		successRate = modelHealth.SuccessRate
	} else if ok && stat.TotalCount > 0 {
		successRate = stat.EffectiveSuccessRate
		if successRate <= 0 && stat.SuccessCount > 0 {
			successRate = float64(stat.SuccessCount) / float64(stat.TotalCount) * 100
		}
	}
	info.HasStats = modelHealth.TotalCount > 0 || ok && stat.TotalCount > 0
	if strings.TrimSpace(modelName) != "" && modelHealth.TotalCount > 0 {
		info.SuccessCount = modelHealth.SuccessCount
		info.ErrorCount = modelHealth.ErrorCount
		info.TotalCount = modelHealth.TotalCount
	} else if ok {
		info.SuccessCount = stat.SuccessCount
		info.ErrorCount = stat.ErrorCount
		info.TotalCount = stat.TotalCount
	}
	latencyMs := 0
	if strings.TrimSpace(modelName) != "" && modelHealth.AvgUseTimeMs > 0 {
		latencyMs = modelHealth.AvgUseTimeMs
	} else if ok && stat.AvgUseTimeMs > 0 {
		latencyMs = stat.AvgUseTimeMs
	}
	if latencyMs <= 0 {
		latencyMs = responseTimeMs
	}
	latencyExempt := operation_setting.ChannelMonitorIsLatencyExemptModel(modelName)
	latencyScore := float64(100)
	if !latencyExempt {
		latencyScore = channelMonitorLatencyScore(latencyMs)
	}
	info.SuccessRate = successRate
	info.AvgUseTimeMs = latencyMs
	info.LatencyScore = latencyScore
	switch modelHealth.HealthState {
	case "empty_circuit":
		info.DispatchMode = "empty_circuit"
		info.DispatchModeLabel = "空响应熔断"
		info.TrafficShare = 0
		info.ScheduleScore = 0
		info.DispatchReason = fmt.Sprintf("当前模型连续空响应 %d 次，已停止普通流量，仅允许使用原模型进行后台健康探测", modelHealth.ConsecutiveEmptyResponses)
		return info
	case "half_open":
		successRate = math.Min(successRate, 20)
		info.SuccessRate = successRate
		info.DispatchMode = "half_open"
		info.DispatchModeLabel = "空响应半开探测"
		info.TrafficShare = 20
		info.ScheduleScore = channelMonitorMinScore(successRate, latencyScore)
		info.DispatchReason = "后台原模型探测成功，暂以半开状态保留 20% 流量"
		return info
	case "recovering":
		successRate = math.Min(successRate, 60)
		info.SuccessRate = successRate
		info.DispatchMode = "recovering"
		info.DispatchModeLabel = "空响应逐级恢复"
		info.TrafficShare = 60
		info.ScheduleScore = channelMonitorMinScore(successRate, latencyScore)
		info.DispatchReason = "真实请求已恢复 1 次，当前最多恢复 60% 流量"
		return info
	case "empty_degraded":
		successRate = math.Min(successRate, 1)
		info.SuccessRate = successRate
		info.DispatchMode = "empty_degraded"
		info.DispatchModeLabel = "空响应最低探索"
		info.TrafficShare = 1
		info.ScheduleScore = 1
		info.DispatchReason = fmt.Sprintf("当前模型连续空响应 %d 次，降至最低探索流量", modelHealth.ConsecutiveEmptyResponses)
		return info
	case "empty_penalty":
		successRate *= 0.3
		info.SuccessRate = successRate
		info.DispatchMode = "empty_penalty"
		info.DispatchModeLabel = "空响应降权"
		info.TrafficShare = 30
		info.ScheduleScore = channelMonitorMinScore(successRate, latencyScore)
		info.DispatchReason = "当前模型首次空响应，权重降至约 30% 并切换其他渠道重试"
		return info
	}
	if !info.HasStats {
		info.ScheduleScore = 0
		switch flowRole {
		case operation_setting.ChannelMonitorFlowRolePrimary:
			info.DispatchMode = "primary_waiting"
			info.DispatchModeLabel = "主力调度中"
			info.DispatchReason = "当前窗口暂无成功/失败统计；无数据不算异常，不做后台主动探活，由真实请求按主力优先级进入采样"
		case operation_setting.ChannelMonitorFlowRoleSecondary:
			info.DispatchMode = "secondary_waiting"
			info.DispatchModeLabel = "副力承接中"
			info.DispatchReason = "当前窗口暂无成功/失败统计；只在主力正常池之外承接保底流量，或主力全部异常后接管"
		default:
			info.DispatchMode = "relay_waiting"
			info.DispatchModeLabel = "接力承接中"
			info.DispatchReason = "当前窗口暂无成功/失败统计；只承接保底/兜底流量，不做后台主动探活"
		}
		info.TrafficShare = 0
		return info
	}

	if !isMainFlow {
		info.ScheduleScore = channelMonitorMinScore(successRate, latencyScore)
		if info.ScheduleScore >= setting.MainFlowSuccessThreshold {
			if flowRole == operation_setting.ChannelMonitorFlowRoleSecondary {
				info.DispatchMode = "secondary"
				info.DispatchModeLabel = "副力待命"
				info.DispatchReason = fmt.Sprintf("调度分 %.1f%%，作为副力流承接小比例保底或主力全异常后的承接流量", info.ScheduleScore)
			} else {
				info.DispatchMode = "relay"
				info.DispatchModeLabel = "接力待命"
				info.DispatchReason = fmt.Sprintf("调度分 %.1f%%，作为接力流保底承接和兜底恢复", info.ScheduleScore)
			}
		} else {
			info.DispatchMode = "standby_blocked"
			info.DispatchModeLabel = "异常待命"
			info.DispatchReason = fmt.Sprintf("调度分 %.1f%% 低于 %.1f%%，不承接正常流量；若全流都异常，则由真实请求按错误少优先恢复", info.ScheduleScore, setting.MainFlowSuccessThreshold)
			info.TrafficShare = 0
		}
		return info
	}

	scheduleScore := channelMonitorMinScore(successRate, latencyScore)
	if ok && stat.TotalCount > 0 && stat.EffectivePriority >= 0 && float64(stat.EffectivePriority) < scheduleScore {
		scheduleScore = float64(stat.EffectivePriority)
	}
	info.ScheduleScore = scheduleScore

	errorMode := "primary"
	errorLabel := "主力调度中"
	errorShare := 100
	errorReason := fmt.Sprintf("成功率 %.1f%%，主力流承接约 %d%% 流量，少量给其他渠道", successRate, clampTrafficShare(setting.MainFlowHealthyShare))
	switch {
	case successRate < 40:
		errorMode = "relay_downgrade"
		errorLabel = "降为接力"
		errorShare = clampTrafficShare(setting.MainFlowCriticalShare)
		errorReason = fmt.Sprintf("成功率 %.1f%% 低于 40%%，该主力临时按接力级别保留约 %d%%，直到恢复到健康阈值", successRate, errorShare)
	case successRate <= setting.MainFlowCriticalThreshold:
		errorMode = "heavy_divert"
		errorLabel = "重度分流中"
		errorShare = clampTrafficShare(setting.MainFlowCriticalShare)
		errorReason = fmt.Sprintf("成功率 %.1f%% 不高于 %.1f%%，主力流仅保留约 %d%% 流量", successRate, setting.MainFlowCriticalThreshold, errorShare)
	case successRate < setting.MainFlowSuccessThreshold:
		errorMode = "diverting"
		errorLabel = "分流中"
		errorShare = clampTrafficShare(setting.MainFlowDegradedShare)
		errorReason = fmt.Sprintf("成功率 %.1f%% 低于 %.1f%%，临时分流给其他渠道", successRate, setting.MainFlowSuccessThreshold)
	}

	slowLevel := 0
	if !latencyExempt {
		slowLevel = channelMonitorSlowLevel(latencyMs, setting)
	}
	slowShare := 100
	if slowLevel > 0 {
		slowShare = channelMonitorSlowRetentionShare(slowLevel)
	}

	if slowLevel > 0 && slowShare <= errorShare {
		channelMonitorApplySlowDispatch(&info, latencyMs, slowLevel)
	} else {
		info.DispatchMode = errorMode
		info.DispatchModeLabel = errorLabel
		info.TrafficShare = clampTrafficShare(errorShare)
		info.DispatchReason = errorReason
	}
	if successRate < 40 && slowLevel > 0 && slowShare == info.TrafficShare {
		info.DispatchMode = "relay_downgrade"
		info.DispatchModeLabel = "降为接力"
		info.TrafficShare = clampTrafficShare(setting.MainFlowCriticalShare)
		info.DispatchReason = fmt.Sprintf("成功率 %.1f%% 低于 40%%，且首字/用时 %dms 也偏慢；按更严重的错误降权保留约 %d%%", successRate, latencyMs, info.TrafficShare)
	}
	return info
}

func setDynamicPriorityDispatchExcluded(stat *ChannelDynamicPriorityStat) {
	if stat == nil {
		return
	}
	stat.DispatchMode = "excluded"
	stat.DispatchModeLabel = "人工禁流"
	stat.TrafficShare = 0
	stat.DispatchScore = 0
	stat.DispatchReason = "管理员将优先级设为 -1，已从调度池移除，不参与普通分流"
}

func setChannelStatsDispatchExcluded(stats *ChannelMonitorChannelStats) {
	if stats == nil {
		return
	}
	stats.DispatchMode = "excluded"
	stats.DispatchModeLabel = "人工禁流"
	stats.TrafficShare = 0
	stats.DispatchScore = 0
	stats.DispatchReason = "管理员将优先级设为 -1，已从调度池移除，不参与普通分流"
}

func channelMonitorDisabledLabel(channel *Channel) (string, string, string) {
	if channel == nil {
		return "manual_block", "人工禁流", "渠道已由管理员停用"
	}
	if channel.Status == common.ChannelStatusManuallyDisabled {
		return "manual_block", "人工禁流", "渠道已由管理员停用"
	}
	info, ok := channel.GetAutoDisableInfo()
	if !ok {
		return "automatic_block", "自动识别禁流", "渠道已被系统自动停用；未找到结构化原因"
	}
	label := "自动识别禁流"
	switch {
	case info.Source == "http_status" && info.StatusCode > 0:
		label = fmt.Sprintf("%d禁流", info.StatusCode)
	case info.Source == "keyword":
		label = "关键词禁流"
	case info.Source == "channel_error":
		label = "渠道错误禁流"
	}
	parts := []string{fmt.Sprintf("系统自动识别：%s", info.Reason)}
	if info.BlockedAt > 0 {
		parts = append(parts, "禁流时间："+time.Unix(info.BlockedAt, 0).Format("2006-01-02 15:04:05"))
	}
	if info.ModelName != "" {
		parts = append(parts, "触发模型："+info.ModelName)
	}
	parts = append(parts, "恢复方式：自动健康测试")
	if info.Sample != "" {
		parts = append(parts, "错误样本："+info.Sample)
	}
	return "automatic_block", label, strings.Join(parts, "；")
}

func setChannelStatsDisabled(stats *ChannelMonitorChannelStats, channel *Channel) {
	if stats == nil || channel == nil || channel.Status == common.ChannelStatusEnabled {
		return
	}
	stats.DispatchMode, stats.DispatchModeLabel, stats.DispatchReason = channelMonitorDisabledLabel(channel)
	stats.TrafficShare = 0
	stats.DispatchScore = 0
	stats.Status = "red"
}

func setDynamicPriorityDisabled(stat *ChannelDynamicPriorityStat, channel *Channel) {
	if stat == nil || channel == nil || channel.Status == common.ChannelStatusEnabled {
		return
	}
	stat.DispatchMode, stat.DispatchModeLabel, stat.DispatchReason = channelMonitorDisabledLabel(channel)
	stat.TrafficShare = 0
	stat.DispatchScore = 0
}

type mainFlowScopeState struct {
	mainShare          int
	bestMainScore      float64
	hasMain            bool
	hasStandby         bool
	hasEligibleStandby bool
}

func getMainFlowScopeState(scopes map[string]*mainFlowScopeState, group string) *mainFlowScopeState {
	if group == "" {
		group = "default"
	}
	state := scopes[group]
	if state == nil {
		state = &mainFlowScopeState{mainShare: 100}
		scopes[group] = state
	}
	return state
}

func canJoinMainFlowScope(channelStatus int, configPriority int64, effectivePriority int64, dispatchMode string) bool {
	if channelStatus != common.ChannelStatusEnabled {
		return false
	}
	if configPriority < 0 || effectivePriority < 0 {
		return false
	}
	return dispatchMode != "manual_fuse" && dispatchMode != "excluded" && dispatchMode != "balance_insufficient" && dispatchMode != "matched_block" && dispatchMode != "rate_limit_429" && dispatchMode != "request_error_circuit"
}

func canStandbyReceiveMainFlowTraffic(standbyScore float64, bestMainScore float64) bool {
	if standbyScore < 40 {
		return false
	}
	if bestMainScore >= 90 {
		return standbyScore >= 70
	}
	return standbyScore > bestMainScore
}

type flowWeightedCandidate struct {
	channelId int
	weight    int
	score     float64
	role      string
}

func channelMonitorHealthyFlowScoreThreshold() float64 {
	setting := operation_setting.GetChannelMonitorSetting()
	if setting.MainFlowSuccessThreshold <= 0 {
		return 90
	}
	return setting.MainFlowSuccessThreshold
}

func channelMonitorHealthyFlowMinSamples() int64 {
	setting := operation_setting.GetChannelMonitorSetting()
	if setting.DynamicPriorityMinSamples <= 0 {
		return 10
	}
	return setting.DynamicPriorityMinSamples
}

func channelMonitorIsHealthyFlowCandidate(info ChannelMainFlowScheduleInfo) bool {
	if !info.HasStats {
		return false
	}
	if info.FlowRole == operation_setting.ChannelMonitorFlowRolePrimary && info.DispatchMode != "primary" {
		return false
	}
	threshold := channelMonitorHealthyFlowScoreThreshold()
	if info.ScheduleScore < threshold {
		return false
	}
	minSamples := channelMonitorHealthyFlowMinSamples()
	if info.TotalCount >= minSamples {
		return true
	}
	// ???????????????????????/?????????????????
	// ?????????? 100% ??????????
	return info.TotalCount > 0 && info.SuccessRate >= threshold
}

func channelMonitorIsColdStartFlowCandidate(info ChannelMainFlowScheduleInfo) bool {
	if info.HasStats {
		return false
	}
	switch info.FlowRole {
	case operation_setting.ChannelMonitorFlowRolePrimary:
		return info.DispatchMode == "primary_waiting"
	case operation_setting.ChannelMonitorFlowRoleSecondary:
		return info.DispatchMode == "secondary_waiting"
	default:
		return info.DispatchMode == "relay_waiting"
	}
}

func channelMonitorIsActiveFlowCandidate(info ChannelMainFlowScheduleInfo) bool {
	return channelMonitorIsHealthyFlowCandidate(info) || channelMonitorIsColdStartFlowCandidate(info)
}

func channelMonitorPrimaryRetentionShare(info ChannelMainFlowScheduleInfo) int {
	if info.FlowRole != operation_setting.ChannelMonitorFlowRolePrimary {
		return 100
	}
	if channelMonitorIsColdStartFlowCandidate(info) || info.DispatchMode == "primary" {
		return 100
	}
	switch info.DispatchMode {
	case "slow_block":
		return 0
	case "slow_divert_l1", "slow_divert_l2", "slow_divert_l3", "slow_divert_l4":
		return clampTrafficShare(info.TrafficShare)
	case "relay_downgrade", "heavy_divert":
		share := clampTrafficShare(info.TrafficShare)
		if share <= 0 {
			share = clampTrafficShare(operation_setting.GetChannelMonitorSetting().MainFlowCriticalShare)
		}
		return share
	case "diverting", "slow_divert":
		share := clampTrafficShare(info.TrafficShare)
		if share <= 0 {
			share = clampTrafficShare(operation_setting.GetChannelMonitorSetting().MainFlowDegradedShare)
		}
		return share
	default:
		share := clampTrafficShare(info.TrafficShare)
		if share > 0 && share < 100 {
			return share
		}
	}
	return 0
}

func channelMonitorCanReceiveReleasedPrimaryFlow(info ChannelMainFlowScheduleInfo, allowDegraded bool) bool {
	if info.FlowRole != operation_setting.ChannelMonitorFlowRolePrimary {
		return false
	}
	if channelMonitorIsHealthyFlowCandidate(info) || channelMonitorIsColdStartFlowCandidate(info) || info.DispatchMode == "primary" {
		return true
	}
	if !allowDegraded {
		return false
	}
	retention := channelMonitorPrimaryRetentionShare(info)
	switch info.DispatchMode {
	case "relay_downgrade", "heavy_divert", "slow_divert_l3", "slow_divert_l4", "slow_block":
		return false
	}
	return retention >= 10
}

func channelMonitorFlowManualWeight(value int) int {
	if value < 0 {
		value = 0
	}
	return value + 100
}

func channelMonitorFlowScoreWeight(score float64) int {
	if score < 1 {
		return 1
	}
	if score > 100 {
		score = 100
	}
	return int(math.Round(score))
}

func channelMonitorFlowRawWeight(state mainFlowDispatchState) int64 {
	scoreWeight := channelMonitorFlowScoreWeight(state.info.ScheduleScore)
	if channelMonitorIsColdStartFlowCandidate(state.info) {
		// ?????????????????????????????????????
		scoreWeight = 100
	}
	// 主力/副力/接力调度以“角色池 + 健康分”分流；渠道 ID/手工 Weight 不再把同等健康的同角色渠道拉偏。
	manualWeight := 100
	retention := 100
	if state.info.HasStats && state.info.FlowRole == operation_setting.ChannelMonitorFlowRolePrimary && state.info.DispatchMode != "primary" {
		retention = channelMonitorPrimaryRetentionShare(state.info)
	}
	if retention <= 0 {
		return 0
	}
	weight := int64(scoreWeight) * int64(manualWeight) * int64(retention) / 100
	if weight <= 0 {
		weight = 1
	}
	return weight
}

func channelMonitorAddPrimaryFlowPool(options *[]flowWeightedCandidate, states []mainFlowDispatchState, share int, allowDegradedReceive bool) int {
	share = clampTrafficShare(share)
	if share <= 0 || len(states) == 0 {
		return 0
	}
	totalUnits := share * 1000
	baseUnits := float64(totalUnits) / float64(len(states))
	type primaryUnit struct {
		state          mainFlowDispatchState
		retainedUnits  float64
		extraUnits     float64
		receiverWeight float64
	}
	items := make([]primaryUnit, 0, len(states))
	for _, state := range states {
		retention := channelMonitorPrimaryRetentionShare(state.info)
		if retention < 0 {
			retention = 0
		}
		if retention > 100 {
			retention = 100
		}
		retainedUnits := baseUnits * float64(retention) / 100
		receiverWeight := float64(0)
		if channelMonitorCanReceiveReleasedPrimaryFlow(state.info, allowDegradedReceive) {
			receiverWeight = float64(channelMonitorFlowScoreWeight(state.info.ScheduleScore))
			if retention > 0 && retention < 100 {
				receiverWeight *= float64(retention) / 100
			}
			if receiverWeight < 1 {
				receiverWeight = 1
			}
		}
		items = append(items, primaryUnit{state: state, retainedUnits: retainedUnits, receiverWeight: receiverWeight})
	}
	unusedUnits := float64(0)
	for i := range items {
		released := baseUnits - items[i].retainedUnits
		if released <= 0 {
			continue
		}
		receiverTotal := float64(0)
		for j := range items {
			if i == j || items[j].receiverWeight <= 0 {
				continue
			}
			receiverTotal += items[j].receiverWeight
		}
		if receiverTotal <= 0 {
			unusedUnits += released
			continue
		}
		for j := range items {
			if i == j || items[j].receiverWeight <= 0 {
				continue
			}
			items[j].extraUnits += released * items[j].receiverWeight / receiverTotal
		}
	}
	usedInt := 0
	for _, item := range items {
		weight := int(math.Round(item.retainedUnits + item.extraUnits))
		if weight <= 0 && channelMonitorPrimaryRetentionShare(item.state.info) > 0 {
			weight = 1
		}
		if weight <= 0 {
			continue
		}
		*options = append(*options, flowWeightedCandidate{
			channelId: item.state.candidate.ChannelId,
			weight:    weight,
			score:     item.state.info.ScheduleScore,
			role:      item.state.info.FlowRole,
		})
		usedInt += weight
	}
	unused := int(math.Round(unusedUnits))
	if unused <= 0 {
		unused = totalUnits - usedInt
	}
	if unused <= 0 {
		return 0
	}
	return int(math.Round(float64(unused) / 1000))
}

func channelMonitorAddFlowPool(options *[]flowWeightedCandidate, states []mainFlowDispatchState, share int) {
	share = clampTrafficShare(share)
	if share <= 0 || len(states) == 0 {
		return
	}
	rawWeights := make([]int64, len(states))
	totalRawWeight := int64(0)
	for i, state := range states {
		rawWeights[i] = channelMonitorFlowRawWeight(state)
		totalRawWeight += rawWeights[i]
	}
	if totalRawWeight <= 0 {
		return
	}
	for i, state := range states {
		// 先保证不同流池之间严格按 share 分配，再在池内按成功分/人工权重/保留比例细分。
		weight := int(int64(share) * 1000 * rawWeights[i] / totalRawWeight)
		if weight <= 0 {
			weight = 1
		}
		*options = append(*options, flowWeightedCandidate{
			channelId: state.candidate.ChannelId,
			weight:    weight,
			score:     state.info.ScheduleScore,
			role:      state.info.FlowRole,
		})
	}
}

func channelMonitorAddFixedFlowPool(options *[]flowWeightedCandidate, states []mainFlowDispatchState, shareEach int, maxTotal int) int {
	shareEach = clampTrafficShare(shareEach)
	maxTotal = clampTrafficShare(maxTotal)
	if shareEach <= 0 || maxTotal <= 0 || len(states) == 0 {
		return 0
	}
	used := 0
	for _, state := range states {
		if used+shareEach > maxTotal {
			break
		}
		*options = append(*options, flowWeightedCandidate{
			channelId: state.candidate.ChannelId,
			weight:    shareEach * 1000,
			score:     state.info.ScheduleScore,
			role:      state.info.FlowRole,
		})
		used += shareEach
	}
	return used
}

func channelMonitorAddRetainedPrimaryFixedPool(options *[]flowWeightedCandidate, states []mainFlowDispatchState, maxTotal int) int {
	maxTotal = clampTrafficShare(maxTotal)
	if maxTotal <= 0 || len(states) == 0 {
		return 0
	}
	used := 0
	for _, state := range states {
		if state.info.FlowRole != operation_setting.ChannelMonitorFlowRolePrimary {
			continue
		}
		share := channelMonitorPrimaryRetentionShare(state.info)
		if share <= 0 {
			continue
		}
		share = clampTrafficShare(share)
		if share > maxTotal-used {
			share = maxTotal - used
		}
		if share <= 0 {
			break
		}
		*options = append(*options, flowWeightedCandidate{
			channelId: state.candidate.ChannelId,
			weight:    share * 1000,
			score:     state.info.ScheduleScore,
			role:      state.info.FlowRole,
		})
		used += share
		if used >= maxTotal {
			break
		}
	}
	return used
}

func channelMonitorSupportShares(remainder int, hasSecondary bool, hasRelay bool) (int, int) {
	remainder = clampTrafficShare(remainder)
	switch {
	case hasSecondary && hasRelay:
		// 正常状态下主力池外的福利/接力池合计为 remainder：
		// 副力优先承接约 2/3，接力固定拿剩余约 1/3；默认 85/15 时就是副力 10%、接力 5%。
		secondaryShare := int(math.Round(float64(remainder) * 2 / 3))
		if secondaryShare < 0 {
			secondaryShare = 0
		}
		if secondaryShare > remainder {
			secondaryShare = remainder
		}
		return secondaryShare, remainder - secondaryShare
	case hasSecondary:
		return remainder, 0
	case hasRelay:
		return 0, remainder
	default:
		return 0, 0
	}
}

func channelMonitorIsCriticalPrimaryDowngrade(info ChannelMainFlowScheduleInfo) bool {
	if !info.HasStats || info.FlowRole != operation_setting.ChannelMonitorFlowRolePrimary {
		return false
	}
	switch info.DispatchMode {
	case "relay_downgrade", "heavy_divert":
		return true
	}
	return info.SuccessRate < 40 || info.ScheduleScore < 40
}

func channelMonitorIsRetainedPrimaryCandidate(info ChannelMainFlowScheduleInfo) bool {
	if !info.HasStats || info.FlowRole != operation_setting.ChannelMonitorFlowRolePrimary {
		return false
	}
	return info.DispatchMode != "primary"
}

func channelMonitorRecoverBlockErrorThreshold() int64 {
	setting := operation_setting.GetChannelMonitorSetting()
	if setting.FailureThreshold <= 0 {
		return 3
	}
	return setting.FailureThreshold
}

func channelMonitorDisasterCoFlowWeight(state mainFlowDispatchState) int {
	if !state.info.HasStats {
		return 0
	}
	if state.info.RecoverySuccessCount <= 0 {
		return 0
	}
	rate := state.info.RecoverySuccessRate
	if rate <= 0 && state.info.RecoveryTotalCount > 0 {
		rate = float64(state.info.RecoverySuccessCount) / float64(state.info.RecoveryTotalCount) * 100
	}
	if rate <= 0 {
		rate = 1
	}
	if rate > 100 {
		rate = 100
	}
	latencyMs := state.info.RecoveryAvgUseTimeMs
	if latencyMs <= 0 {
		latencyMs = state.info.AvgUseTimeMs
	}
	latencyFactor := channelMonitorDisasterRecoveryLatencyFactor(latencyMs)
	errorPenalty := float64(state.info.RecoveryErrorCount + 1)
	if errorPenalty < 1 {
		errorPenalty = 1
	}
	// 灾备接管只看最近 1 分钟的真实请求是否打通：成功次数越多、1 分钟成功率越高、延迟越低，权重越高。
	weight := int(math.Round(float64(state.info.RecoverySuccessCount) * 100000 * (rate / 100) * latencyFactor / errorPenalty))
	if weight <= 0 {
		return 1
	}
	return weight
}

func channelMonitorDisasterRecoveryLatencyFactor(latencyMs int) float64 {
	level := channelMonitorSlowLevel(latencyMs, operation_setting.GetChannelMonitorSetting())
	switch level {
	case 0, 1:
		return 1
	case 2:
		return 0.6
	case 3:
		return 0.2
	case 4:
		return 0.05
	default:
		return 0.02
	}
}

func channelMonitorDisasterFallbackWeight(state mainFlowDispatchState) int {
	errorCount := state.info.ErrorCount
	if state.info.RecoveryErrorCount > errorCount {
		errorCount = state.info.RecoveryErrorCount
	}
	score := state.info.ScheduleScore
	if state.info.SuccessRate > score {
		score = state.info.SuccessRate
	}
	if score < 1 {
		score = 1
	}
	weight := int(math.Round((score + 1) * 100 / float64(errorCount+1)))
	if weight <= 0 {
		return 1
	}
	return weight
}

func channelMonitorAddDisasterWeightedPool(options *[]flowWeightedCandidate, states []mainFlowDispatchState, share int, weightFunc func(mainFlowDispatchState) int) {
	share = clampTrafficShare(share)
	if share <= 0 || len(states) == 0 {
		return
	}
	rawWeights := make([]int, len(states))
	totalRawWeight := 0
	for i, state := range states {
		rawWeights[i] = weightFunc(state)
		if rawWeights[i] <= 0 {
			rawWeights[i] = 1
		}
		totalRawWeight += rawWeights[i]
	}
	if totalRawWeight <= 0 {
		return
	}
	for i, state := range states {
		weight := share * 1000 * rawWeights[i] / totalRawWeight
		if weight <= 0 {
			weight = 1
		}
		*options = append(*options, flowWeightedCandidate{
			channelId: state.candidate.ChannelId,
			weight:    weight,
			score:     state.info.ScheduleScore,
			role:      state.info.FlowRole,
		})
	}
}

func channelMonitorBuildDisasterCoFlowOptions(disasterStates []mainFlowDispatchState) ([]flowWeightedCandidate, bool) {
	if len(disasterStates) == 0 {
		return nil, false
	}
	recoveredStates := make([]mainFlowDispatchState, 0, len(disasterStates))
	fallbackStates := make([]mainFlowDispatchState, 0, len(disasterStates))
	bestLatencyFactor := float64(0)
	for _, state := range disasterStates {
		if state.info.RecoverySuccessCount > 0 {
			recoveredStates = append(recoveredStates, state)
			latencyMs := state.info.RecoveryAvgUseTimeMs
			if latencyMs <= 0 {
				latencyMs = state.info.AvgUseTimeMs
			}
			if factor := channelMonitorDisasterRecoveryLatencyFactor(latencyMs); factor > bestLatencyFactor {
				bestLatencyFactor = factor
			}
		} else {
			fallbackStates = append(fallbackStates, state)
		}
	}
	options := make([]flowWeightedCandidate, 0, len(disasterStates))
	if len(recoveredStates) == 0 {
		for _, state := range disasterStates {
			options = append(options, flowWeightedCandidate{
				channelId: state.candidate.ChannelId,
				weight:    1,
				score:     state.info.ScheduleScore,
				role:      state.info.FlowRole,
			})
		}
		return options, true
	}

	criticalShare := clampTrafficShare(operation_setting.GetChannelMonitorSetting().MainFlowCriticalShare)
	if criticalShare <= 0 {
		criticalShare = 1
	}
	fallbackShare := 0
	if len(fallbackStates) > 0 {
		fallbackShare = criticalShare * len(fallbackStates)
		if fallbackShare > 95 {
			fallbackShare = 95
		}
	}
	recoveredShare := 100 - fallbackShare
	_ = bestLatencyFactor
	channelMonitorAddDisasterWeightedPool(&options, recoveredStates, recoveredShare, channelMonitorDisasterCoFlowWeight)
	if len(fallbackStates) > 0 {
		minFallbackShare := criticalShare * len(fallbackStates)
		if fallbackShare == minFallbackShare && minFallbackShare <= 95 {
			channelMonitorAddFixedFlowPool(&options, fallbackStates, criticalShare, fallbackShare)
		} else {
			channelMonitorAddDisasterWeightedPool(&options, fallbackStates, fallbackShare, channelMonitorDisasterFallbackWeight)
		}
	}
	return options, false
}

func channelMonitorPickWeightedFlowCandidate(options []flowWeightedCandidate, key string, retry int, roundRobin bool) int {
	if len(options) == 0 {
		return 0
	}
	if len(options) == 1 {
		return options[0].channelId
	}
	sort.Slice(options, func(i, j int) bool {
		if options[i].weight != options[j].weight {
			return options[i].weight > options[j].weight
		}
		return options[i].channelId < options[j].channelId
	})
	if roundRobin {
		sort.Slice(options, func(i, j int) bool { return options[i].channelId < options[j].channelId })
		flowDispatchSelectMu.Lock()
		idx := flowDispatchSelectCursor[key] % len(options)
		flowDispatchSelectCursor[key] = idx + 1
		flowDispatchSelectMu.Unlock()
		return options[idx].channelId
	}
	totalWeight := 0
	for _, option := range options {
		if option.weight > 0 {
			totalWeight += option.weight
		}
	}
	if totalWeight <= 0 {
		return options[common.GetRandomInt(len(options))].channelId
	}
	target := common.GetRandomInt(totalWeight)
	for _, option := range options {
		if option.weight <= 0 {
			continue
		}
		if target < option.weight {
			return option.channelId
		}
		target -= option.weight
	}
	return options[len(options)-1].channelId
}

type mainFlowDispatchState struct {
	candidate MainFlowDispatchCandidate
	info      ChannelMainFlowScheduleInfo
}

type channelMonitorFlowDecision struct {
	share  int
	mode   string
	label  string
	reason string
}

type channelMonitorShareRemainder struct {
	channelId int
	weight    int
	remainder float64
}

func channelMonitorComputeOptionShares(options []flowWeightedCandidate) map[int]int {
	return channelMonitorAllocateOptionShares(options, 100)
}

func channelMonitorAllocateOptionShares(options []flowWeightedCandidate, totalShare int) map[int]int {
	shares := make(map[int]int, len(options))
	totalShare = clampTrafficShare(totalShare)
	if totalShare <= 0 {
		return shares
	}
	totalWeight := 0
	for _, option := range options {
		if option.weight > 0 {
			totalWeight += option.weight
		}
	}
	if totalWeight <= 0 {
		return shares
	}

	sum := 0
	remainders := make([]channelMonitorShareRemainder, 0, len(options))
	for _, option := range options {
		if option.weight <= 0 {
			continue
		}
		exact := float64(option.weight) * float64(totalShare) / float64(totalWeight)
		share := int(math.Floor(exact))
		shares[option.channelId] = share
		sum += share
		remainders = append(remainders, channelMonitorShareRemainder{
			channelId: option.channelId,
			weight:    option.weight,
			remainder: exact - float64(share),
		})
	}

	sort.Slice(remainders, func(i, j int) bool {
		if remainders[i].remainder != remainders[j].remainder {
			return remainders[i].remainder > remainders[j].remainder
		}
		if remainders[i].weight != remainders[j].weight {
			return remainders[i].weight > remainders[j].weight
		}
		return remainders[i].channelId < remainders[j].channelId
	})

	// 只要候选数不超过 100，正权重候选至少在看板/调度比例上保留 1%。
	// 这样严重异常/慢速Ⅳ的“1% 真实请求采样”不会因为四舍五入掉成 0%。
	if len(remainders) <= totalShare {
		for _, item := range remainders {
			if shares[item.channelId] != 0 {
				continue
			}
			shares[item.channelId] = 1
			sum++
		}
		if sum > totalShare {
			type donor struct {
				channelId int
				share     int
				weight    int
			}
			donors := make([]donor, 0, len(remainders))
			for _, item := range remainders {
				if share := shares[item.channelId]; share > 1 {
					donors = append(donors, donor{channelId: item.channelId, share: share, weight: item.weight})
				}
			}
			sort.Slice(donors, func(i, j int) bool {
				if donors[i].share != donors[j].share {
					return donors[i].share > donors[j].share
				}
				if donors[i].weight != donors[j].weight {
					return donors[i].weight > donors[j].weight
				}
				return donors[i].channelId < donors[j].channelId
			})
			need := sum - totalShare
			for need > 0 && len(donors) > 0 {
				changed := false
				for i := range donors {
					if need <= 0 {
						break
					}
					if shares[donors[i].channelId] <= 1 {
						continue
					}
					shares[donors[i].channelId]--
					need--
					changed = true
				}
				if !changed {
					break
				}
			}
			sum = totalShare - need
		}
	}

	remaining := totalShare - sum
	if remaining <= 0 || len(remainders) == 0 {
		return shares
	}
	for i := 0; i < remaining; i++ {
		item := remainders[i%len(remainders)]
		shares[item.channelId]++
	}
	return shares
}

func channelMonitorComputeRoleOptionShares(options []flowWeightedCandidate) map[int]int {
	result := make(map[int]int, len(options))
	roleOptions := map[string][]flowWeightedCandidate{}
	roleWeights := map[string]int{}
	roleOrder := []string{
		operation_setting.ChannelMonitorFlowRolePrimary,
		operation_setting.ChannelMonitorFlowRoleSecondary,
		operation_setting.ChannelMonitorFlowRoleRelay,
	}
	for _, option := range options {
		if option.weight <= 0 {
			continue
		}
		role := option.role
		if role != operation_setting.ChannelMonitorFlowRolePrimary && role != operation_setting.ChannelMonitorFlowRoleSecondary {
			role = operation_setting.ChannelMonitorFlowRoleRelay
		}
		option.role = role
		roleOptions[role] = append(roleOptions[role], option)
		roleWeights[role] += option.weight
	}
	roleCandidates := make([]flowWeightedCandidate, 0, len(roleOrder))
	for index, role := range roleOrder {
		if roleWeights[role] <= 0 {
			continue
		}
		roleCandidates = append(roleCandidates, flowWeightedCandidate{
			channelId: index + 1,
			weight:    roleWeights[role],
			role:      role,
		})
	}
	roleShares := channelMonitorComputeOptionShares(roleCandidates)
	for index, role := range roleOrder {
		share := roleShares[index+1]
		if share <= 0 {
			continue
		}
		for channelId, channelShare := range channelMonitorAllocateOptionShares(roleOptions[role], share) {
			result[channelId] = channelShare
		}
	}
	return result
}

func channelMonitorBuildFlowOptions(states []mainFlowDispatchState) ([]flowWeightedCandidate, bool, string) {
	if len(states) == 0 {
		return nil, false, ""
	}
	if len(states) == 1 {
		return []flowWeightedCandidate{{
			channelId: states[0].candidate.ChannelId,
			weight:    1,
			score:     states[0].info.ScheduleScore,
			role:      states[0].info.FlowRole,
		}}, false, "single_channel"
	}
	setting := operation_setting.GetChannelMonitorSetting()
	primaryStates := make([]mainFlowDispatchState, 0)
	activeSecondaries := make([]mainFlowDispatchState, 0)
	activeRelays := make([]mainFlowDispatchState, 0)
	for _, state := range states {
		switch state.info.FlowRole {
		case operation_setting.ChannelMonitorFlowRolePrimary:
			primaryStates = append(primaryStates, state)
		case operation_setting.ChannelMonitorFlowRoleSecondary:
			if channelMonitorIsActiveFlowCandidate(state.info) {
				activeSecondaries = append(activeSecondaries, state)
			}
		default:
			if channelMonitorIsActiveFlowCandidate(state.info) {
				activeRelays = append(activeRelays, state)
			}
		}
	}

	options := make([]flowWeightedCandidate, 0, len(states))
	hasPrimaryReceiver := false
	for _, state := range primaryStates {
		if channelMonitorCanReceiveReleasedPrimaryFlow(state.info, true) {
			hasPrimaryReceiver = true
			break
		}
	}

	if len(primaryStates) > 0 && hasPrimaryReceiver {
		primaryShare := clampTrafficShare(setting.MainFlowHealthyShare)
		if primaryShare <= 0 {
			primaryShare = 85
		}
		if len(activeSecondaries) == 0 && len(activeRelays) == 0 {
			primaryShare = 100
		}
		remainder := 100 - primaryShare
		remainder += channelMonitorAddPrimaryFlowPool(&options, primaryStates, primaryShare, true)
		remainder = clampTrafficShare(remainder)
		secondaryShare, relayShare := channelMonitorSupportShares(remainder, len(activeSecondaries) > 0, len(activeRelays) > 0)
		channelMonitorAddFlowPool(&options, activeSecondaries, secondaryShare)
		channelMonitorAddFlowPool(&options, activeRelays, relayShare)
		return options, false, "normal"
	}

	if len(activeSecondaries) > 0 {
		secondaryShare := clampTrafficShare(setting.MainFlowHealthyShare)
		if secondaryShare <= 0 {
			secondaryShare = 85
		}
		relayShare := 0
		if len(primaryStates) > 0 {
			primaryShare := clampTrafficShare(setting.MainFlowHealthyShare)
			if primaryShare <= 0 {
				primaryShare = 85
			}
			supportPool := 100 - primaryShare
			supportPool += channelMonitorAddPrimaryFlowPool(&options, primaryStates, primaryShare, false)
			supportPool = clampTrafficShare(supportPool)
			if secondaryShare > supportPool {
				secondaryShare = supportPool
			}
			relayShare = supportPool - secondaryShare
			if len(activeRelays) == 0 {
				secondaryShare += relayShare
				relayShare = 0
			}
		} else {
			remainder := 100 - secondaryShare
			relayShare = remainder
			if len(activeRelays) == 0 {
				secondaryShare += remainder
				relayShare = 0
			}
		}
		channelMonitorAddFlowPool(&options, activeSecondaries, secondaryShare)
		channelMonitorAddFlowPool(&options, activeRelays, relayShare)
		return options, false, "support_takeover"
	}
	if len(activeRelays) > 0 {
		relayShare := 100
		if len(primaryStates) > 0 {
			primaryShare := clampTrafficShare(setting.MainFlowHealthyShare)
			if primaryShare <= 0 {
				primaryShare = 85
			}
			relayShare = 100 - primaryShare
			relayShare += channelMonitorAddPrimaryFlowPool(&options, primaryStates, primaryShare, false)
			relayShare = clampTrafficShare(relayShare)
		}
		channelMonitorAddFlowPool(&options, activeRelays, relayShare)
		return options, false, "support_takeover"
	}

	disasterStates := make([]mainFlowDispatchState, 0, len(states))
	for _, state := range states {
		if !state.info.HasStats {
			continue
		}
		if state.info.ErrorCount > 0 || !channelMonitorIsHealthyFlowCandidate(state.info) {
			disasterStates = append(disasterStates, state)
		}
	}
	if len(disasterStates) == 0 {
		return nil, false, ""
	}

	disasterOptions, roundRobin := channelMonitorBuildDisasterCoFlowOptions(disasterStates)
	return disasterOptions, roundRobin, "disaster_coflow"
}

func channelMonitorComputeFlowDecisions(states []mainFlowDispatchState) map[int]channelMonitorFlowDecision {
	decisions := make(map[int]channelMonitorFlowDecision, len(states))
	if len(states) == 0 {
		return decisions
	}
	options, _, mode := channelMonitorBuildFlowOptions(states)
	optionMap := make(map[int]flowWeightedCandidate, len(options))
	totalWeight := 0
	for _, option := range options {
		if option.weight <= 0 {
			continue
		}
		optionMap[option.channelId] = option
		totalWeight += option.weight
	}
	shareMap := channelMonitorComputeOptionShares(options)
	if mode == "normal" || mode == "support_takeover" {
		shareMap = channelMonitorComputeRoleOptionShares(options)
	}
	for _, state := range states {
		info := state.info
		decision := channelMonitorFlowDecision{
			share:  0,
			mode:   info.DispatchMode,
			label:  info.DispatchModeLabel,
			reason: info.DispatchReason,
		}
		_, ok := optionMap[state.candidate.ChannelId]
		if ok && totalWeight > 0 {
			decision.share = shareMap[state.candidate.ChannelId]
			switch mode {
			case "normal":
				switch info.FlowRole {
				case operation_setting.ChannelMonitorFlowRolePrimary:
					if info.DispatchMode == "primary" || channelMonitorIsColdStartFlowCandidate(info) {
						decision.mode = "primary"
						decision.label = "主力调度中"
						if channelMonitorIsColdStartFlowCandidate(info) {
							decision.reason = fmt.Sprintf("该主力当前无数据但不算异常；真实请求优先进入主力池采样，当前约 %d%%", decision.share)
						} else {
							decision.reason = fmt.Sprintf("健康主力承接大头流量，异常主力释放的流量优先回流给健康主力，当前约 %d%%", decision.share)
						}
					} else {
						decision.mode = info.DispatchMode
						decision.label = info.DispatchModeLabel
						if decision.label == "" {
							decision.label = "保留分流中"
						}
						decision.reason = fmt.Sprintf("该主力未完全健康，仅按自身健康度保留流量；若成功率/调度分低于 40%% 则按接力级别约 1%% 保留，当前约 %d%%", decision.share)
					}
				case operation_setting.ChannelMonitorFlowRoleSecondary:
					decision.mode = "secondary"
					decision.label = "副力承接中"
					decision.reason = fmt.Sprintf("健康主力存在时，副力流只承接小比例福利/保底流量，当前约 %d%%", decision.share)
				default:
					decision.mode = "relay"
					decision.label = "接力承接中"
					decision.reason = fmt.Sprintf("健康主力存在时，接力流只承接小比例福利/兜底流量，当前约 %d%%", decision.share)
				}
			case "support_takeover":
				if info.FlowRole == operation_setting.ChannelMonitorFlowRolePrimary {
					decision.mode = info.DispatchMode
					decision.label = info.DispatchModeLabel
					if decision.label == "" {
						decision.label = "降为接力"
					}
					decision.reason = fmt.Sprintf("当前没有健康主力，该原主力异常过多，临时降为接力级别保留约 %d%%；副力/接力承接主流量直到主力恢复", decision.share)
				} else if info.FlowRole == operation_setting.ChannelMonitorFlowRoleSecondary {
					decision.mode = "secondary_takeover"
					decision.label = "副力接管中"
					decision.reason = fmt.Sprintf("当前没有健康主力，副力流优先接管主力流量，当前约 %d%%", decision.share)
				} else {
					decision.mode = "relay_takeover"
					decision.label = "接力兜底中"
					decision.reason = fmt.Sprintf("当前没有健康主力/副力，接力流兜底承接流量，当前约 %d%%", decision.share)
				}
			case "disaster_coflow":
				decision.mode = "disaster_coflow"
				decision.label = "灾备共流"
				if info.RecoverySuccessCount > 0 {
					decision.reason = fmt.Sprintf("当前健康流不可用，进入灾备共流；该渠道最近 1 分钟真实请求已打通 %d 次，按 1 分钟成功率 %.1f%% 和延迟 %dms 优先承接，其他灾备仍保留采样流量，当前约 %d%%", info.RecoverySuccessCount, info.RecoverySuccessRate, info.RecoveryAvgUseTimeMs, decision.share)
				} else {
					decision.reason = fmt.Sprintf("当前健康流不可用，进入灾备共流；该渠道最近 1 分钟暂未打通，保留少量真实请求采样，当前约 %d%%", decision.share)
				}
			}
		} else if !info.HasStats {
			switch info.FlowRole {
			case operation_setting.ChannelMonitorFlowRolePrimary:
				decision.mode = "primary_waiting"
				decision.label = "主力调度中"
				decision.reason = "该主力当前无数据但不算异常；等待真实请求按主力优先级进入采样"
			case operation_setting.ChannelMonitorFlowRoleSecondary:
				decision.mode = "secondary_waiting"
				decision.label = "副力承接中"
				decision.reason = "该副力当前无数据；按保底流量或主力异常接管时进入采样"
			default:
				decision.mode = "relay_waiting"
				decision.label = "接力承接中"
				decision.reason = "该接力当前无数据；按保底/兜底流量进入采样"
			}
		}
		decisions[state.candidate.ChannelId] = decision
	}
	return decisions
}

type channelMonitorPartialProbeCandidate struct {
	channelId int
	score     float64
	role      string
}

type channelMonitorPartialProbeScope struct {
	hasHealthy bool
	abnormal   []channelMonitorPartialProbeCandidate
}

func channelMonitorNeedsPartialProbe(info ChannelMainFlowScheduleInfo) bool {
	if !info.HasStats || info.TotalCount <= 0 {
		return false
	}
	if channelMonitorIsHealthyFlowCandidate(info) {
		return false
	}
	switch info.DispatchMode {
	case "heavy_divert", "slow_divert", "diverting", "standby_blocked":
		return true
	}
	return info.ScheduleScore < channelMonitorHealthyFlowScoreThreshold()
}

// GetChannelMonitorPartialProbeCandidateIDs returns only abnormal channels that
// already have real request samples and still have at least one healthy peer in
// the same scheduling group. If a whole group is unhealthy, it intentionally
// returns nothing; real user requests will drive disaster co-flow recovery for
// that case.
func GetChannelMonitorPartialProbeCandidateIDs(limit int) []int {
	if limit <= 0 {
		limit = 1
	}
	if !operation_setting.ChannelMonitorUseMainFlow() {
		return nil
	}

	refreshDynamicPriorityCacheIfNeeded(true)
	var channels []*Channel
	if err := DB.Model(&Channel{}).Omit("key").Find(&channels).Error; err != nil {
		common.SysError("failed to load channels for partial flow probe: " + err.Error())
		return nil
	}

	scopes := make(map[string]*channelMonitorPartialProbeScope)
	for _, channel := range channels {
		if channel == nil {
			continue
		}
		configPriority := channel.GetPriority()
		if configPriority < 0 {
			continue
		}
		if _, fused := GetChannelManualFuseState(channel.Id); fused {
			continue
		}
		info := GetChannelMainFlowScheduleInfo(channel.Id, channel.ResponseTime)
		effectivePriority := GetChannelEffectivePriorityWithPriceBoost(channel.Id, configPriority, 0)
		if !canJoinMainFlowScope(channel.Status, configPriority, effectivePriority, info.DispatchMode) {
			continue
		}

		groups := channelMonitorScopedGroups(channel.Group, "")
		if len(groups) == 0 {
			continue
		}
		isHealthy := channelMonitorIsHealthyFlowCandidate(info)
		needsProbe := channelMonitorNeedsPartialProbe(info)
		if !isHealthy && !needsProbe {
			continue
		}
		for _, group := range groups {
			scope := scopes[group]
			if scope == nil {
				scope = &channelMonitorPartialProbeScope{}
				scopes[group] = scope
			}
			if isHealthy {
				scope.hasHealthy = true
			}
			if needsProbe {
				scope.abnormal = append(scope.abnormal, channelMonitorPartialProbeCandidate{
					channelId: channel.Id,
					score:     info.ScheduleScore,
					role:      info.FlowRole,
				})
			}
		}
	}

	byId := make(map[int]channelMonitorPartialProbeCandidate)
	for _, scope := range scopes {
		if scope == nil || !scope.hasHealthy || len(scope.abnormal) == 0 {
			continue
		}
		for _, candidate := range scope.abnormal {
			existing, ok := byId[candidate.channelId]
			if !ok || candidate.score < existing.score {
				byId[candidate.channelId] = candidate
			}
		}
	}
	if len(byId) == 0 {
		return nil
	}

	candidates := make([]channelMonitorPartialProbeCandidate, 0, len(byId))
	for _, candidate := range byId {
		candidates = append(candidates, candidate)
	}
	sort.Slice(candidates, func(i, j int) bool {
		if candidates[i].score != candidates[j].score {
			return candidates[i].score < candidates[j].score
		}
		if candidates[i].role != candidates[j].role {
			return candidates[i].role < candidates[j].role
		}
		return candidates[i].channelId < candidates[j].channelId
	})
	if limit > len(candidates) {
		limit = len(candidates)
	}

	partialProbeSelectMu.Lock()
	start := partialProbeSelectCursor
	if len(candidates) > 0 {
		start %= len(candidates)
		partialProbeSelectCursor = (partialProbeSelectCursor + limit) % len(candidates)
	}
	partialProbeSelectMu.Unlock()

	result := make([]int, 0, limit)
	for i := 0; i < limit; i++ {
		result = append(result, candidates[(start+i)%len(candidates)].channelId)
	}
	return result
}

func applyDynamicMainFlowStandbyShares(stats []ChannelDynamicPriorityStat, channelMap map[int]*Channel, requestedGroup string) {
	if !operation_setting.ChannelMonitorUseMainFlow() {
		return
	}
	scopeIndexes := make(map[string][]int)
	for i := range stats {
		channel := channelMap[stats[i].ChannelId]
		if channel == nil || !canJoinMainFlowScope(channel.Status, stats[i].ConfigPriority, stats[i].EffectivePriority, stats[i].DispatchMode) {
			continue
		}
		for _, group := range channelMonitorScopedGroups(channel.Group, requestedGroup) {
			scopeIndexes[group] = append(scopeIndexes[group], i)
		}
	}
	bestDecisions := map[int]channelMonitorFlowDecision{}
	for group, indexes := range scopeIndexes {
		states := make([]mainFlowDispatchState, 0, len(indexes))
		for _, idx := range indexes {
			channel := channelMap[stats[idx].ChannelId]
			if channel == nil {
				continue
			}
			states = append(states, mainFlowDispatchState{
				candidate: MainFlowDispatchCandidate{ChannelId: stats[idx].ChannelId, Group: group, ResponseTimeMs: stats[idx].AvgUseTimeMs, Weight: channel.GetWeight()},
				info:      ChannelMainFlowScheduleInfo{ChannelId: stats[idx].ChannelId, MainFlow: stats[idx].MainFlow, FlowRole: stats[idx].FlowRole, DispatchMode: stats[idx].DispatchMode, DispatchModeLabel: stats[idx].DispatchModeLabel, TrafficShare: stats[idx].TrafficShare, DispatchReason: stats[idx].DispatchReason, ScheduleScore: stats[idx].DispatchScore, SuccessRate: stats[idx].EffectiveSuccessRate, AvgUseTimeMs: stats[idx].AvgUseTimeMs, SuccessCount: stats[idx].SuccessCount, ErrorCount: stats[idx].ErrorCount, TotalCount: stats[idx].TotalCount, HasStats: stats[idx].TotalCount > 0, RecoverySuccessCount: stats[idx].RecoverySuccessCount, RecoveryErrorCount: stats[idx].RecoveryErrorCount, RecoveryTotalCount: stats[idx].RecoveryTotalCount, RecoverySuccessRate: stats[idx].RecoverySuccessRate, RecoveryAvgUseTimeMs: stats[idx].RecoveryAvgUseTimeMs},
			})
		}
		for channelId, decision := range channelMonitorComputeFlowDecisions(states) {
			if existing, ok := bestDecisions[channelId]; !ok || decision.share > existing.share {
				bestDecisions[channelId] = decision
			}
		}
	}
	for i := range stats {
		if decision, ok := bestDecisions[stats[i].ChannelId]; ok {
			stats[i].TrafficShare = decision.share
			stats[i].DispatchMode = decision.mode
			stats[i].DispatchModeLabel = decision.label
			stats[i].DispatchReason = decision.reason
		}
	}
}

func applyChannelMonitorMainFlowStandbyShares(channelStats map[int]*ChannelMonitorChannelStats, requestedGroup string) {
	if !operation_setting.ChannelMonitorUseMainFlow() {
		return
	}
	scopeStates := make(map[string][]mainFlowDispatchState)
	for _, stats := range channelStats {
		if stats == nil || !canJoinMainFlowScope(stats.ChannelStatus, stats.ConfigPriority, stats.EffectivePriority, stats.DispatchMode) {
			continue
		}
		for _, group := range channelMonitorScopedGroups(stats.Group, requestedGroup) {
			scopeStates[group] = append(scopeStates[group], mainFlowDispatchState{
				candidate: MainFlowDispatchCandidate{ChannelId: stats.ChannelId, Group: group, ResponseTimeMs: stats.DispatchAvgUseTimeMs, Weight: 0},
				info:      ChannelMainFlowScheduleInfo{ChannelId: stats.ChannelId, MainFlow: stats.MainFlow, FlowRole: stats.FlowRole, DispatchMode: stats.DispatchMode, DispatchModeLabel: stats.DispatchModeLabel, TrafficShare: stats.TrafficShare, DispatchReason: stats.DispatchReason, ScheduleScore: stats.DispatchScore, SuccessRate: stats.DispatchSuccessRate, AvgUseTimeMs: stats.DispatchAvgUseTimeMs, SuccessCount: stats.SuccessCount, ErrorCount: stats.ErrorCount, TotalCount: stats.TotalCount, HasStats: stats.TotalCount > 0, RecoverySuccessCount: stats.RecoverySuccessCount, RecoveryErrorCount: stats.RecoveryErrorCount, RecoveryTotalCount: stats.RecoveryTotalCount, RecoverySuccessRate: stats.RecoverySuccessRate, RecoveryAvgUseTimeMs: stats.RecoveryAvgUseTimeMs},
			})
		}
	}
	bestDecisions := map[int]channelMonitorFlowDecision{}
	for _, states := range scopeStates {
		for channelId, decision := range channelMonitorComputeFlowDecisions(states) {
			if existing, ok := bestDecisions[channelId]; !ok || decision.share > existing.share {
				bestDecisions[channelId] = decision
			}
		}
	}
	for channelId, decision := range bestDecisions {
		if stats := channelStats[channelId]; stats != nil {
			stats.TrafficShare = decision.share
			stats.DispatchMode = decision.mode
			stats.DispatchModeLabel = decision.label
			stats.DispatchReason = decision.reason
		}
	}
}

func SelectMainFlowDispatchChannelIDs(candidates []MainFlowDispatchCandidate, retry int) map[int]struct{} {
	if !operation_setting.GetChannelMonitorSetting().DynamicPriorityEnabled || len(candidates) < 2 {
		return nil
	}
	type weightedCandidate struct {
		channelId int
		weight    int
	}
	weighted := make([]weightedCandidate, 0, len(candidates))
	totalWeight := 0
	for _, candidate := range candidates {
		if candidate.ChannelId <= 0 || candidate.EffectivePriority < 0 || IsChannelMonitorChannelFused(candidate.ChannelId) || IsChannelMonitorBalanceBlocked(candidate.ChannelId) || IsChannelMonitorModelCircuitOpen(candidate.ChannelId, candidate.ModelName) {
			continue
		}
		weight := channelMonitorUnifiedDispatchWeight(candidate, getChannelModelHealthStat(candidate.ChannelId, candidate.ModelName))
		weighted = append(weighted, weightedCandidate{channelId: candidate.ChannelId, weight: weight})
		totalWeight += weight
	}
	if len(weighted) == 1 {
		return map[int]struct{}{weighted[0].channelId: {}}
	}
	if len(weighted) == 0 || totalWeight <= 0 {
		return nil
	}
	pick := common.GetRandomInt(totalWeight)
	selectedId := weighted[0].channelId
	for _, candidate := range weighted {
		pick -= candidate.weight
		if pick < 0 {
			selectedId = candidate.channelId
			break
		}
	}
	return map[int]struct{}{
		selectedId: {},
	}
}

func GetChannelDynamicPriorityStatsForRequest(group string, modelName string) []ChannelDynamicPriorityStat {
	refreshDynamicPriorityCacheIfNeeded(true)
	var channels []*Channel
	_ = DB.Model(&Channel{}).Omit("key").Find(&channels).Error
	filteredChannels := make([]*Channel, 0, len(channels))
	for _, channel := range channels {
		if channel == nil {
			continue
		}
		if group != "" && group != "null" && !channelMonitorHasGroup(channel.Group, group) {
			continue
		}
		if modelName != "" && !strings.Contains(strings.ToLower(channel.Models), strings.ToLower(modelName)) {
			continue
		}
		filteredChannels = append(filteredChannels, channel)
	}
	channelMap := make(map[int]*Channel, len(channels))
	for _, channel := range channels {
		channelMap[channel.Id] = channel
	}
	priceBoosts := calculateChannelPricePriorityBoosts(filteredChannels, group, modelName)
	dynamicPriorityMu.RLock()
	cacheCopy := make(map[int]ChannelDynamicPriorityStat, len(dynamicPriorityCache))
	for id, stat := range dynamicPriorityCache {
		cacheCopy[id] = stat
	}
	dynamicPriorityMu.RUnlock()
	stats := make([]ChannelDynamicPriorityStat, 0, len(filteredChannels))
	for _, channel := range filteredChannels {
		configPriority := channel.GetPriority()
		stat := cacheCopy[channel.Id]
		stat.ChannelId = channel.Id
		stat.ChannelName = channel.Name
		stat.BaseURL = channel.GetBaseURL()
		stat.ConfigPriority = configPriority
		stat.PriceBoost = priceBoosts[channel.Id]
		stat.EffectivePriority = GetChannelEffectivePriorityWithPriceBoost(channel.Id, configPriority, stat.PriceBoost)
		pricing := getChannelMonitorPricingInfo(channel, group, modelName)
		stat.PricingModel = pricing.PricingModel
		stat.CostMode = pricing.CostMode
		stat.UpstreamCostSource = pricing.Source
		stat.EffectiveCost = pricing.EffectiveCost
		pausedModels, allPaused := channelMonitorPausedModels(channel, modelName)
		scheduleModel := strings.TrimSpace(modelName)
		if len(pausedModels) > 0 && !allPaused {
			scheduleModel = ""
		} else if scheduleModel == "" {
			scheduleModel = channelMonitorAllLatencyExemptModelName(channel.Models)
		}
		dispatchInfo := GetChannelMainFlowScheduleInfoForModel(channel.Id, channel.ResponseTime, scheduleModel)
		stat.MainFlow = dispatchInfo.MainFlow
		stat.FlowRole = dispatchInfo.FlowRole
		stat.DispatchMode = dispatchInfo.DispatchMode
		stat.DispatchModeLabel = dispatchInfo.DispatchModeLabel
		stat.TrafficShare = dispatchInfo.TrafficShare
		stat.DispatchReason = dispatchInfo.DispatchReason
		stat.DispatchScore = dispatchInfo.ScheduleScore
		stat.PausedModels = pausedModels
		if allPaused {
			stat.DispatchMode = "request_error_circuit"
			stat.DispatchModeLabel = "上游错误暂停调度"
			stat.TrafficShare = 0
			stat.DispatchScore = 0
			stat.DispatchReason = "当前视图内模型因上游协议错误暂停调度；原模型探测成功或冷却结束后恢复"
		} else if len(pausedModels) > 0 {
			stat.DispatchReason = fmt.Sprintf("当前视图内部分模型因上游协议错误暂停调度：%s", strings.Join(pausedModels, ", "))
		}
		setDynamicPriorityRecoveryStat(&stat, channelMonitorRecoveryStat{
			SuccessCount: dispatchInfo.RecoverySuccessCount,
			ErrorCount:   dispatchInfo.RecoveryErrorCount,
			TotalCount:   dispatchInfo.RecoveryTotalCount,
			SuccessRate:  dispatchInfo.RecoverySuccessRate,
			AvgUseTimeMs: dispatchInfo.RecoveryAvgUseTimeMs,
		})
		if channel.IsMonitorManuallyBlocked() {
			setDynamicPriorityDispatchExcluded(&stat)
		} else if block, ok := channelMonitor429BlockInfo(channel.Id); ok {
			setDynamicPriorityBalanceBlocked(&stat, block)
		} else if block, ok := GetChannelMonitorBalanceBlockInfo(channel.Id); ok {
			setDynamicPriorityBalanceBlocked(&stat, block)
		} else if channel.Status != common.ChannelStatusEnabled {
			setDynamicPriorityDisabled(&stat, channel)
		}
		if channel.Status == common.ChannelStatusEnabled && stat.DispatchMode != "balance_insufficient" && stat.DispatchMode != "matched_block" && stat.DispatchMode != "rate_limit_429" && (stat.ConfigPriority < 0 || stat.EffectivePriority < 0) {
			setDynamicPriorityDispatchExcluded(&stat)
		}
		stat.ManualFuseUntil, stat.ManualFused = GetChannelManualFuseState(channel.Id)
		if stat.ManualFused {
			stat.DispatchMode = "manual_fuse"
			stat.DispatchModeLabel = "手动熔断"
			stat.TrafficShare = 0
			stat.DispatchScore = 0
			stat.DispatchReason = fmt.Sprintf("已手动暂停调用，恢复时间 %s", time.Unix(stat.ManualFuseUntil, 0).Format("2006-01-02 15:04:05"))
		}
		stats = append(stats, stat)
	}
	applyDynamicMainFlowStandbyShares(stats, channelMap, group)
	sort.Slice(stats, func(i, j int) bool {
		if stats[i].EffectivePriority != stats[j].EffectivePriority {
			return stats[i].EffectivePriority > stats[j].EffectivePriority
		}
		return stats[i].ChannelId < stats[j].ChannelId
	})
	return stats
}

func GetChannelDynamicPriorityStats() []ChannelDynamicPriorityStat {
	return GetChannelDynamicPriorityStatsForRequest("", "")
}

func BuildChannelMonitorStatus(query ChannelMonitorQuery) (*ChannelMonitorStatus, error) {
	query = normalizeChannelMonitorQuery(query)
	_, _, lookback := windowParams(query.Window)
	now := time.Now()
	since := channelMonitorApplyResetCutoff(now.Add(-lookback).Unix())
	todayStart := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location()).Unix()

	var rows []channelMonitorAggRow
	rowQuery := LOG_DB.Table("logs").
		Select(fmt.Sprintf(
			"channel_id, model_name, "+
				"COUNT(CASE WHEN type = %d THEN 1 END) AS success_count, "+
				"COUNT(CASE WHEN type = %d THEN 1 END) AS error_count, "+
				"COALESCE(SUM(CASE WHEN type = %d THEN quota ELSE 0 END), 0) AS quota_sum, "+
				"COALESCE(SUM(CASE WHEN type = %d THEN use_time ELSE 0 END), 0) AS use_time_sum, "+
				"COALESCE(MAX(CASE WHEN type = %d THEN created_at ELSE 0 END), 0) AS last_error_at, "+
				"COALESCE(MAX(created_at), 0) AS last_seen_at",
			LogTypeConsume, LogTypeError, LogTypeConsume, LogTypeConsume, LogTypeError,
		)).
		Where("created_at >= ? AND channel_id > 0 AND type IN ?", since, []int{LogTypeConsume, LogTypeError})
	err := applyChannelMonitorChannelResetWhere(rowQuery, since).
		Group("channel_id, model_name").
		Scan(&rows).Error
	if err != nil {
		return nil, err
	}

	var todayRows []channelMonitorTodayRow
	err = LOG_DB.Table("logs").
		Select("channel_id, COUNT(*) AS today_count, COALESCE(SUM(quota), 0) AS today_quota").
		Where("created_at >= ? AND channel_id > 0 AND type = ?", todayStart, LogTypeConsume).
		Group("channel_id").
		Scan(&todayRows).Error
	if err != nil {
		return nil, err
	}

	monitorSetting := operation_setting.GetChannelMonitorSetting()
	recentWindow := time.Duration(monitorSetting.DynamicPriorityWindowMinutes) * time.Minute
	if recentWindow <= 0 {
		recentWindow = 5 * time.Minute
	}
	recentSince := channelMonitorApplyResetCutoff(now.Add(-recentWindow).Unix())
	var recentRows []channelMonitorRecentRow
	recentQuery := LOG_DB.Table("logs").
		Select(fmt.Sprintf(
			"channel_id, "+
				"COUNT(CASE WHEN type = %d THEN 1 END) AS success_count, "+
				"COUNT(CASE WHEN type = %d THEN 1 END) AS error_count, "+
				"COALESCE(SUM(CASE WHEN type = %d THEN use_time ELSE 0 END), 0) AS use_time_sum",
			LogTypeConsume, LogTypeError, LogTypeConsume,
		)).
		Where("created_at >= ? AND channel_id > 0 AND type IN ?", recentSince, []int{LogTypeConsume, LogTypeError})
	err = applyChannelMonitorChannelResetWhere(recentQuery, recentSince).
		Group("channel_id").
		Scan(&recentRows).Error
	if err != nil {
		return nil, err
	}
	recentLatencyMsByChannel := getRecentChannelLatencyMs(recentSince)

	trendStart := now.Add(-60 * time.Minute).Unix()
	trendSince := channelMonitorApplyResetCutoff(trendStart)
	const trendBucketSecs int64 = 300
	var bucketExpr string
	if common.UsingLogDatabase(common.DatabaseTypeMySQL) {
		bucketExpr = fmt.Sprintf("CAST((created_at - %d) / %d AS SIGNED)", trendStart, trendBucketSecs)
	} else {
		bucketExpr = fmt.Sprintf("(created_at - %d) / %d", trendStart, trendBucketSecs)
	}
	var trendRows []channelMonitorTrendRow
	trendResetWhere, trendResetArgs := channelMonitorResetRawWhere(trendSince)
	err = LOG_DB.Raw(fmt.Sprintf(
		`SELECT channel_id, %s AS bucket_idx,`+
			` COUNT(CASE WHEN type = %d THEN 1 END) AS success_count,`+
			` COUNT(CASE WHEN type = %d THEN 1 END) AS error_count`+
			` FROM logs`+
			` WHERE created_at >= %d AND channel_id > 0 AND type IN (%d,%d)%s`+
			` GROUP BY channel_id, %s`,
		bucketExpr,
		LogTypeConsume,
		LogTypeError,
		trendSince,
		LogTypeConsume,
		LogTypeError,
		trendResetWhere,
		bucketExpr,
	), trendResetArgs...).Scan(&trendRows).Error
	if err != nil {
		return nil, err
	}

	var channels []*Channel
	if err = DB.Model(&Channel{}).Omit("key").Find(&channels).Error; err != nil {
		return nil, err
	}
	priceBoosts := calculateChannelPricePriorityBoosts(channels, query.Group, query.Model)

	abilityEnabled := getAbilityEnabledMap()
	lastErrorByModel, lastErrorByChannel := getLatestChannelMonitorErrors(since)

	channelsById := make(map[int]*Channel, len(channels))
	channelStats := make(map[int]*ChannelMonitorChannelStats, len(channels))
	var summary ChannelMonitorSummary
	summary.Window = query.Window
	summary.UpdatedAt = now.Unix()
	summary.SlowThresholdSeconds = query.SlowThresholdSeconds
	summary.FailureThreshold = query.FailureThreshold

	for _, channel := range channels {
		channelsById[channel.Id] = channel
		pricing := getChannelMonitorPricingInfo(channel, query.Group, query.Model)
		priceBoost := priceBoosts[channel.Id]
		manualFuseUntil, manualFused := GetChannelManualFuseState(channel.Id)
		if channel.Status == common.ChannelStatusEnabled {
			summary.EnabledCount++
		}
		stats := &ChannelMonitorChannelStats{
			ChannelId:          channel.Id,
			ChannelName:        channel.Name,
			ChannelType:        channel.Type,
			ChannelStatus:      channel.Status,
			BaseURL:            channel.GetBaseURL(),
			Group:              channel.Group,
			Models:             channel.Models,
			Tag:                channel.GetTag(),
			UsedQuota:          channel.UsedQuota,
			ResponseTime:       channel.ResponseTime,
			TestTime:           channel.TestTime,
			SuccessRate:        100,
			RecentSuccessRate:  100,
			Status:             "green",
			ErrorModels:        []string{},
			Trend:              newGreenBuckets(12),
			ConfigPriority:     channel.GetPriority(),
			EffectivePriority:  GetChannelEffectivePriorityWithPriceBoost(channel.Id, channel.GetPriority(), priceBoost),
			PriorityPenalty:    GetChannelDynamicPriorityPenalty(channel.Id),
			PricePriorityBoost: priceBoost,
			PricingModel:       pricing.PricingModel,
			CostMode:           pricing.CostMode,
			UpstreamCostSource: pricing.Source,
			ModelRatio:         pricing.ModelRatio,
			GroupRatio:         pricing.GroupRatio,
			EffectiveCost:      pricing.EffectiveCost,
			ManualFuseUntil:    manualFuseUntil,
			ManualFused:        manualFused,
		}
		channelStats[channel.Id] = stats
		summary.ChannelCount++
	}

	todayByChannel := make(map[int]channelMonitorTodayRow, len(todayRows))
	for _, row := range todayRows {
		todayByChannel[row.ChannelId] = row
		summary.TodayCount += row.TodayCount
		summary.TodayQuota += row.TodayQuota
	}
	for channelId, row := range todayByChannel {
		if stats, ok := channelStats[channelId]; ok {
			stats.TodayCount = row.TodayCount
			stats.TodayQuota = row.TodayQuota
		}
	}

	for _, row := range recentRows {
		if stats, ok := channelStats[row.ChannelId]; ok {
			stats.RecentSuccessCount = row.SuccessCount
			stats.RecentErrorCount = row.ErrorCount
			stats.RecentTotalCount = row.SuccessCount + row.ErrorCount
			if stats.RecentTotalCount > 0 {
				stats.RecentSuccessRate = float64(row.SuccessCount) / float64(stats.RecentTotalCount) * 100
			}
		}
	}

	for _, row := range trendRows {
		if row.BucketIdx < 0 || row.BucketIdx >= 12 {
			continue
		}
		stats, ok := channelStats[row.ChannelId]
		if !ok {
			continue
		}
		total := row.SuccessCount + row.ErrorCount
		rate := float64(100)
		if total > 0 {
			rate = float64(row.SuccessCount) / float64(total) * 100
		}
		stats.Trend[row.BucketIdx] = BucketStat{
			Index:        row.BucketIdx,
			SuccessCount: row.SuccessCount,
			ErrorCount:   row.ErrorCount,
			TotalCount:   total,
			SuccessRate:  rate,
			Status:       gmStatus(rate, total),
		}
	}

	modelAggByKey := make(map[string]*ChannelMonitorFailedModel)
	for _, row := range rows {
		stats, ok := channelStats[row.ChannelId]
		if !ok {
			channel := &Channel{
				Id:     row.ChannelId,
				Name:   fmt.Sprintf("已删除渠道 #%d", row.ChannelId),
				Status: common.ChannelStatusUnknown,
			}
			channelsById[row.ChannelId] = channel
			stats = &ChannelMonitorChannelStats{
				ChannelId:     channel.Id,
				ChannelName:   channel.Name,
				ChannelStatus: channel.Status,
				SuccessRate:   100,
				Status:        "red",
				ErrorModels:   []string{},
			}
			channelStats[row.ChannelId] = stats
		}

		total := row.SuccessCount + row.ErrorCount
		stats.SuccessCount += row.SuccessCount
		stats.ErrorCount += row.ErrorCount
		stats.TotalCount += total
		if row.LastSeenAt > stats.LastSeenAt {
			stats.LastSeenAt = row.LastSeenAt
		}
		if row.LastErrorAt > stats.LastErrorAt {
			stats.LastErrorAt = row.LastErrorAt
		}
		if row.ErrorCount > 0 && row.ModelName != "" {
			stats.ErrorModels = append(stats.ErrorModels, row.ModelName)
		}

		modelRate := float64(100)
		if total > 0 {
			modelRate = float64(row.SuccessCount) / float64(total) * 100
		}
		modelAvgUseTime := float64(0)
		if row.SuccessCount > 0 {
			modelAvgUseTime = float64(row.UseTimeSum) / float64(row.SuccessCount)
		}
		modelStatus := channelMonitorStatus(modelRate, total, row.ErrorCount, stats.ChannelStatus, false, query.FailureThreshold)
		modelKey := channelModelKey(row.ChannelId, row.ModelName)
		lastError := ""
		if item := lastErrorByModel[modelKey]; item != nil {
			lastError = item.Content
		}
		ch := channelsById[row.ChannelId]
		modelAggByKey[modelKey] = &ChannelMonitorFailedModel{
			ChannelId:      row.ChannelId,
			ChannelName:    stats.ChannelName,
			ChannelType:    ch.Type,
			ChannelStatus:  stats.ChannelStatus,
			BaseURL:        stats.BaseURL,
			ModelName:      row.ModelName,
			AbilityEnabled: abilityEnabled[modelKey],
			SuccessCount:   row.SuccessCount,
			ErrorCount:     row.ErrorCount,
			TotalCount:     total,
			SuccessRate:    modelRate,
			AvgUseTime:     modelAvgUseTime,
			LastErrorAt:    row.LastErrorAt,
			LastError:      lastError,
			Status:         modelStatus,
		}
	}

	// Request recency survives changes to the reporting window and monitor resets.
	// Only look up channels with no request already covered by the window.
	idleChannels := make([]int, 0)
	for id, stats := range channelStats {
		stats.LastRequestAt = stats.LastSeenAt
		if stats.LastSeenAt == 0 {
			idleChannels = append(idleChannels, id)
		}
	}
	for len(idleChannels) > 0 {
		batch := idleChannels[:min(len(idleChannels), 500)]
		var latest []channelMonitorAggRow
		if err := LOG_DB.Table("logs").
			Select("channel_id, MAX(created_at) AS last_seen_at").
			Where("channel_id IN ? AND type IN ?", batch, []int{LogTypeConsume, LogTypeError}).
			Group("channel_id").Scan(&latest).Error; err != nil {
			return nil, err
		}
		for _, row := range latest {
			channelStats[row.ChannelId].LastRequestAt = row.LastSeenAt
		}
		idleChannels = idleChannels[len(batch):]
	}

	filteredChannels := make([]*ChannelMonitorChannelStats, 0, len(channelStats))
	failedChannels := make([]*ChannelMonitorFailedChannel, 0)

	for channelId, stats := range channelStats {
		// Keep the selected reporting window independent of the short dispatch window.
		if stats.TotalCount > 0 {
			stats.SuccessRate = float64(stats.SuccessCount) / float64(stats.TotalCount) * 100
		} else {
			stats.SuccessRate = 100
		}
		if latencyMs, ok := recentLatencyMsByChannel[channelId]; ok && latencyMs > 0 {
			stats.AvgUseTime = float64(latencyMs) / 1000.0
		} else {
			stats.AvgUseTime = 0
		}
		summary.SuccessCount += stats.SuccessCount
		summary.ErrorCount += stats.ErrorCount
		sort.Strings(stats.ErrorModels)
		stats.ErrorModels = uniqueStrings(stats.ErrorModels)
		stats.FailedModelCount = len(stats.ErrorModels)
		latencyExemptModelName := strings.TrimSpace(query.Model)
		if latencyExemptModelName == "" {
			latencyExemptModelName = channelMonitorAllLatencyExemptModelName(stats.Models)
		}
		latencyExemptForView := operation_setting.ChannelMonitorIsLatencyExemptModel(latencyExemptModelName)
		isSlow := !latencyExemptForView && (stats.AvgUseTime >= query.SlowThresholdSeconds ||
			(stats.ResponseTime > 0 && float64(stats.ResponseTime)/1000.0 >= query.SlowThresholdSeconds))
		stats.Status = channelMonitorStatus(stats.SuccessRate, stats.TotalCount, stats.ErrorCount, stats.ChannelStatus, isSlow, query.FailureThreshold)
		healthStat := getChannelModelHealthStat(stats.ChannelId, query.Model)
		stats.HealthState = healthStat.HealthState
		stats.ConsecutiveFailures = healthStat.ConsecutiveFailures
		stats.ConsecutiveEmpty = healthStat.ConsecutiveEmptyResponses
		stats.ConsecutiveSuccesses = healthStat.ConsecutiveSuccesses
		stats.LastSuccessAt = healthStat.LastSuccessAt
		stats.MainFlow = false
		stats.FlowRole = "health"
		stats.DispatchMode = "health"
		stats.DispatchModeLabel = "统一健康调度"
		stats.TrafficShare = 0
		stats.DispatchScore = channelMonitorUnifiedDispatchScore(healthStat, stats.ResponseTime, latencyExemptModelName)
		stats.DispatchSuccessRate = healthStat.SuccessRate
		stats.DispatchAvgUseTimeMs = healthStat.AvgUseTimeMs
		if healthStat.TotalCount <= 0 {
			stats.DispatchMode = "cold_start"
			stats.DispatchModeLabel = "冷启动"
			stats.DispatchReason = "暂无当前模型样本，按 90% 初始成功率保留探索流量"
		} else {
			stats.DispatchReason = fmt.Sprintf("当前模型平滑成功率 %.1f%%，响应延迟 %dms", healthStat.SuccessRate, healthStat.AvgUseTimeMs)
		}
		pausedModels, allPaused := channelMonitorPausedModels(channelsById[stats.ChannelId], query.Model)
		stats.PausedModels = pausedModels
		if len(pausedModels) > 0 {
			stats.DispatchReason = fmt.Sprintf("上游协议错误已暂停模型调度：%s；原模型探测成功或冷却结束后恢复", strings.Join(pausedModels, ", "))
		}
		if allPaused {
			stats.HealthState = "request_error_circuit"
			stats.DispatchMode = "request_error_circuit"
			stats.DispatchModeLabel = "上游错误暂停调度"
			stats.TrafficShare = 0
			stats.DispatchScore = 0
			stats.Status = "red"
		} else if len(pausedModels) > 0 && stats.Status == "green" {
			stats.Status = "orange"
		}
		if channel := channelsById[stats.ChannelId]; channel.IsMonitorManuallyBlocked() {
			setChannelStatsDispatchExcluded(stats)
		} else if block, ok := channelMonitor429BlockInfo(stats.ChannelId); ok {
			setChannelStatsBalanceBlocked(stats, block)
		} else if block, ok := GetChannelMonitorBalanceBlockInfo(stats.ChannelId); ok {
			setChannelStatsBalanceBlocked(stats, block)
		} else if channel := channelsById[stats.ChannelId]; channel != nil && channel.Status != common.ChannelStatusEnabled {
			setChannelStatsDisabled(stats, channel)
		}
		if stats.ChannelStatus == common.ChannelStatusEnabled && stats.DispatchMode != "balance_insufficient" && stats.DispatchMode != "matched_block" && stats.DispatchMode != "rate_limit_429" && (stats.ConfigPriority < 0 || stats.EffectivePriority < 0) {
			setChannelStatsDispatchExcluded(stats)
		}
		if stats.ManualFused {
			stats.DispatchMode = "manual_fuse"
			stats.DispatchModeLabel = "手动熔断"
			stats.TrafficShare = 0
			stats.DispatchScore = 0
			stats.DispatchReason = fmt.Sprintf("已手动暂停调用，恢复时间 %s", time.Unix(stats.ManualFuseUntil, 0).Format("2006-01-02 15:04:05"))
			stats.Status = "red"
		}
		if stats.DispatchMode == "rate_limit_429" {
			stats.Status = "red"
		}
		if isSlow && stats.Status == "green" {
			stats.Status = "orange"
		}
		if errLog := lastErrorByChannel[channelId]; errLog != nil {
			stats.LastError = errLog.Content
		}
		hasFailedRequests := stats.ErrorCount > 0 || stats.DispatchMode == "rate_limit_429"
		if !channelMonitorManualState(stats) && (stats.Status != "green" || hasFailedRequests) && matchesChannelMonitorFilter(stats, query) {
			if stats.Status == "red" {
				summary.FailedChannelCount++
			}
			failedChannels = append(failedChannels, &ChannelMonitorFailedChannel{
				ChannelId:        stats.ChannelId,
				ChannelName:      stats.ChannelName,
				ChannelType:      stats.ChannelType,
				ChannelStatus:    stats.ChannelStatus,
				BaseURL:          stats.BaseURL,
				SuccessCount:     stats.SuccessCount,
				ErrorCount:       stats.ErrorCount,
				TotalCount:       stats.TotalCount,
				SuccessRate:      stats.SuccessRate,
				AvgUseTime:       stats.AvgUseTime,
				FailedModelCount: stats.FailedModelCount,
				ErrorModels:      stats.ErrorModels,
				LastErrorAt:      stats.LastErrorAt,
				LastError:        stats.LastError,
				Status:           stats.Status,
				DispatchMode:     stats.DispatchMode,
			})
		}
		if isSlow {
			summary.SlowChannelCount++
		}
		if matchesChannelMonitorFilter(stats, query) {
			filteredChannels = append(filteredChannels, stats)
		}
	}
	groupStats := buildChannelMonitorGroupStats(channelStats)

	summary.TotalCount = summary.SuccessCount + summary.ErrorCount
	if summary.TotalCount > 0 {
		summary.SuccessRate = float64(summary.SuccessCount) / float64(summary.TotalCount) * 100
	} else {
		summary.SuccessRate = 100
	}

	failedModels := make([]*ChannelMonitorFailedModel, 0)
	for _, item := range modelAggByKey {
		if item.ErrorCount <= 0 {
			continue
		}
		if query.Group != "" && query.Group != "null" {
			if stats, ok := channelStats[item.ChannelId]; !ok || !channelMonitorHasGroup(stats.Group, query.Group) {
				continue
			}
		}
		if query.Model != "" && !strings.Contains(strings.ToLower(item.ModelName), strings.ToLower(query.Model)) {
			continue
		}
		if query.Keyword != "" {
			keyword := strings.ToLower(query.Keyword)
			if !strings.Contains(strings.ToLower(item.ChannelName), keyword) &&
				!strings.Contains(strings.ToLower(fmt.Sprintf("%d", item.ChannelId)), keyword) &&
				!strings.Contains(strings.ToLower(item.ModelName), keyword) {
				continue
			}
		}
		failedModels = append(failedModels, item)
	}

	sort.Slice(filteredChannels, func(i, j int) bool {
		if filteredChannels[i].TotalCount != filteredChannels[j].TotalCount {
			return filteredChannels[i].TotalCount > filteredChannels[j].TotalCount
		}
		if filteredChannels[i].EffectivePriority != filteredChannels[j].EffectivePriority {
			return filteredChannels[i].EffectivePriority > filteredChannels[j].EffectivePriority
		}
		if filteredChannels[i].Status != filteredChannels[j].Status {
			return statusRank(filteredChannels[i].Status) > statusRank(filteredChannels[j].Status)
		}
		return filteredChannels[i].ChannelId < filteredChannels[j].ChannelId
	})
	sort.Slice(failedChannels, func(i, j int) bool {
		if failedChannels[i].ErrorCount != failedChannels[j].ErrorCount {
			return failedChannels[i].ErrorCount > failedChannels[j].ErrorCount
		}
		return failedChannels[i].ChannelId < failedChannels[j].ChannelId
	})
	sort.Slice(failedModels, func(i, j int) bool {
		if failedModels[i].ErrorCount != failedModels[j].ErrorCount {
			return failedModels[i].ErrorCount > failedModels[j].ErrorCount
		}
		if failedModels[i].ChannelId != failedModels[j].ChannelId {
			return failedModels[i].ChannelId < failedModels[j].ChannelId
		}
		return failedModels[i].ModelName < failedModels[j].ModelName
	})

	return &ChannelMonitorStatus{
		Summary:         summary,
		Channels:        filteredChannels,
		Groups:          groupStats,
		FailedChannels:  failedChannels,
		FailedModels:    failedModels,
		DynamicPriority: GetChannelDynamicPriorityStatsForRequest(query.Group, query.Model),
		ErrorReasons:    buildChannelMonitorErrorReasons(since, channelsById, query),
		Window:          query.Window,
		UpdatedAt:       now.Unix(),
	}, nil
}

func statusRank(status string) int {
	switch status {
	case "red":
		return 3
	case "orange":
		return 2
	default:
		return 1
	}
}

func uniqueStrings(items []string) []string {
	if len(items) == 0 {
		return []string{}
	}
	result := make([]string, 0, len(items))
	seen := make(map[string]struct{}, len(items))
	for _, item := range items {
		if item == "" {
			continue
		}
		if _, ok := seen[item]; ok {
			continue
		}
		seen[item] = struct{}{}
		result = append(result, item)
	}
	return result
}

func buildChannelMonitorGroupStats(channelStats map[int]*ChannelMonitorChannelStats) []*ChannelMonitorGroupStats {
	groupMap := make(map[string]*ChannelMonitorGroupStats)
	useTimeWeighted := make(map[string]float64)
	// Keep every enabled/user-selectable pricing group in the overview, including
	// groups that currently have no channel or no request sample. The channel
	// selector is independent from this overview and must not hide configured
	// groups when a single group is selected.
	for group := range setting.GetUserUsableGroupsCopy() {
		if !isChannelMonitorVisibleGroup(group) {
			continue
		}
		groupMap[group] = &ChannelMonitorGroupStats{
			Group:      group,
			GroupRatio: getChannelMonitorGroupRatio(group),
			Channels:   []*ChannelMonitorGroupChannel{},
		}
	}
	for _, stats := range channelStats {
		groups := splitCommaSeparatedValues(stats.Group)
		if len(groups) == 0 {
			groups = []string{"default"}
		}
		for _, group := range groups {
			if !isChannelMonitorVisibleGroup(group) {
				continue
			}
			item := groupMap[group]
			if item == nil {
				item = &ChannelMonitorGroupStats{
					Group:      group,
					GroupRatio: getChannelMonitorGroupRatio(group),
					Channels:   []*ChannelMonitorGroupChannel{},
				}
				groupMap[group] = item
			}
			item.ChannelCount++
			if stats.ChannelStatus == common.ChannelStatusEnabled {
				item.EnabledCount++
			}
			switch stats.Status {
			case "red":
				item.RedCount++
			case "orange":
				item.OrangeCount++
			default:
				item.GreenCount++
			}
			item.SuccessCount += stats.SuccessCount
			item.ErrorCount += stats.ErrorCount
			item.TotalCount += stats.TotalCount
			item.FailedModelCount += int64(stats.FailedModelCount)
			if stats.AvgUseTime > 0 && stats.SuccessCount > 0 {
				useTimeWeighted[group] += stats.AvgUseTime * float64(stats.SuccessCount)
			}
			item.Channels = append(item.Channels, &ChannelMonitorGroupChannel{
				ChannelId:         stats.ChannelId,
				ChannelName:       stats.ChannelName,
				ChannelStatus:     stats.ChannelStatus,
				Status:            stats.Status,
				SuccessRate:       stats.SuccessRate,
				TotalCount:        stats.TotalCount,
				ErrorCount:        stats.ErrorCount,
				EffectivePriority: stats.EffectivePriority,
			})
		}
	}
	groups := make([]*ChannelMonitorGroupStats, 0, len(groupMap))
	for _, item := range groupMap {
		if item.TotalCount > 0 {
			item.SuccessRate = float64(item.SuccessCount) / float64(item.TotalCount) * 100
		} else {
			item.SuccessRate = 100
		}
		if item.SuccessCount > 0 {
			item.AvgUseTime = useTimeWeighted[item.Group] / float64(item.SuccessCount)
		}
		sort.Slice(item.Channels, func(i, j int) bool {
			if item.Channels[i].TotalCount != item.Channels[j].TotalCount {
				return item.Channels[i].TotalCount > item.Channels[j].TotalCount
			}
			if item.Channels[i].EffectivePriority != item.Channels[j].EffectivePriority {
				return item.Channels[i].EffectivePriority > item.Channels[j].EffectivePriority
			}
			if item.Channels[i].Status != item.Channels[j].Status {
				return statusRank(item.Channels[i].Status) > statusRank(item.Channels[j].Status)
			}
			return item.Channels[i].ChannelId < item.Channels[j].ChannelId
		})
		groups = append(groups, item)
	}
	sort.Slice(groups, func(i, j int) bool {
		if groups[i].RedCount != groups[j].RedCount {
			return groups[i].RedCount > groups[j].RedCount
		}
		if groups[i].SuccessRate != groups[j].SuccessRate {
			return groups[i].SuccessRate < groups[j].SuccessRate
		}
		return groups[i].Group < groups[j].Group
	})
	return groups
}

func SetChannelModelAbilityEnabled(channelId int, modelName string, enabled bool) (int64, error) {
	modelName = strings.TrimSpace(modelName)
	if channelId <= 0 || modelName == "" {
		return 0, fmt.Errorf("invalid channel_id or model_name")
	}
	result := DB.Model(&Ability{}).
		Where("channel_id = ? AND model = ?", channelId, modelName).
		Select("enabled").
		Update("enabled", enabled)
	if result.Error != nil {
		return 0, result.Error
	}
	if err := applyChannelModelReviewAbilities(DB, channelId); err != nil {
		return result.RowsAffected, err
	}
	if common.MemoryCacheEnabled {
		InitChannelCache()
	}
	return result.RowsAffected, nil
}

func DisableChannelModelPairs(pairs []ChannelModelPair, dryRun bool) (int64, error) {
	if len(pairs) == 0 {
		return 0, nil
	}
	if dryRun {
		return 0, nil
	}
	tx := DB.Begin()
	if tx.Error != nil {
		return 0, tx.Error
	}
	var affected int64
	for _, pair := range pairs {
		modelName := strings.TrimSpace(pair.ModelName)
		if pair.ChannelId <= 0 || modelName == "" {
			continue
		}
		result := tx.Model(&Ability{}).
			Where("channel_id = ? AND model = ? AND enabled = ?", pair.ChannelId, modelName, true).
			Select("enabled").
			Update("enabled", false)
		if result.Error != nil {
			tx.Rollback()
			return affected, result.Error
		}
		affected += result.RowsAffected
	}
	if err := tx.Commit().Error; err != nil {
		return affected, err
	}
	if common.MemoryCacheEnabled {
		InitChannelCache()
	}
	return affected, nil
}

func DisableFailedChannelModels(query ChannelMonitorQuery, channelIds []int, dryRun bool) (*DisableFailedChannelModelsResult, error) {
	query = normalizeChannelMonitorQuery(query)
	status, err := BuildChannelMonitorStatus(query)
	if err != nil {
		return nil, err
	}
	channelFilter := make(map[int]struct{}, len(channelIds))
	for _, channelId := range channelIds {
		if channelId > 0 {
			channelFilter[channelId] = struct{}{}
		}
	}
	pairs := make([]ChannelModelPair, 0)
	seen := make(map[string]struct{})
	for _, item := range status.FailedModels {
		if item.ErrorCount < query.FailureThreshold || !item.AbilityEnabled {
			continue
		}
		if len(channelFilter) > 0 {
			if _, ok := channelFilter[item.ChannelId]; !ok {
				continue
			}
		}
		key := channelModelKey(item.ChannelId, item.ModelName)
		if _, ok := seen[key]; ok {
			continue
		}
		seen[key] = struct{}{}
		pairs = append(pairs, ChannelModelPair{
			ChannelId: item.ChannelId,
			ModelName: item.ModelName,
		})
	}
	affected, err := DisableChannelModelPairs(pairs, dryRun)
	if err != nil && err != gorm.ErrRecordNotFound {
		return nil, err
	}
	return &DisableFailedChannelModelsResult{
		Matched:          int64(len(pairs)),
		Disabled:         affected,
		Skipped:          int64(len(pairs)) - affected,
		DryRun:           dryRun,
		FailureThreshold: query.FailureThreshold,
		Window:           query.Window,
		Items:            pairs,
	}, nil
}

func UpdateChannelPriorityFromMonitor(channelId int, priority int64) error {
	return updateChannelPriorityFromMonitor(channelId, priority, false)
}

func RestoreChannelPriorityAutomatically(channelId int) error {
	return updateChannelPriorityFromMonitor(channelId, 100, true)
}

func updateChannelPriorityFromMonitor(channelId int, priority int64, automatic bool) error {
	if channelId <= 0 {
		return fmt.Errorf("invalid channel_id")
	}
	tx := DB.Begin()
	if tx.Error != nil {
		return tx.Error
	}
	var channel Channel
	if err := lockForUpdate(tx).First(&channel, "id = ?", channelId).Error; err != nil {
		tx.Rollback()
		return err
	}
	if automatic && channel.IsMonitorManuallyBlocked() {
		tx.Rollback()
		return nil
	}
	channel.ClearMonitorTempBlockInfo()
	channel.ClearMonitorBalance403Info()
	otherInfo := channel.GetOtherInfo()
	if priority < 0 {
		otherInfo["channel_monitor_manual_block"] = true
	} else {
		delete(otherInfo, "channel_monitor_manual_block")
	}
	channel.SetOtherInfo(otherInfo)
	weight := channelMonitorWeightForPriority(priority)
	updateFields := map[string]interface{}{
		"priority":   priority,
		"weight":     weight,
		"other_info": channel.OtherInfo,
	}
	if priority >= 0 {
		updateFields["status"] = common.ChannelStatusEnabled
	}
	result := tx.Model(&Channel{}).Where("id = ?", channelId).Updates(updateFields)
	if result.Error != nil {
		tx.Rollback()
		return result.Error
	}
	abilityUpdates := map[string]interface{}{
		"priority": priority,
		"weight":   weight,
		"enabled":  priority >= 0,
	}
	if err := tx.Model(&Ability{}).Where("channel_id = ?", channelId).Updates(abilityUpdates).Error; err != nil {
		tx.Rollback()
		return err
	}
	if err := tx.Commit().Error; err != nil {
		return err
	}
	InitChannelCache()
	ResetChannelDynamicPriorityCache()
	return nil
}

func channelMonitorWeightForPriority(priority int64) uint {
	if priority <= 0 {
		return 0
	}
	return uint(priority)
}

func UpdateChannelNameFromMonitor(channelId int, name string) error {
	if channelId <= 0 {
		return fmt.Errorf("invalid channel_id")
	}
	name = strings.TrimSpace(name)
	if name == "" {
		return fmt.Errorf("channel name cannot be empty")
	}
	result := DB.Model(&Channel{}).Where("id = ?", channelId).Update("name", name)
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return gorm.ErrRecordNotFound
	}
	InitChannelCache()
	ResetGroupMonitorCache()
	return nil
}

func channelMonitorStoredRatioMap(info map[string]interface{}) map[string]float64 {
	ratioMap := map[string]float64{}
	if raw, ok := info["channel_monitor_upstream_model_ratios"]; ok {
		switch value := raw.(type) {
		case map[string]interface{}:
			for key, item := range value {
				if parsed, ok := channelMonitorFloatValue(item); ok {
					ratioMap[key] = parsed
				}
			}
		case map[string]float64:
			for key, item := range value {
				ratioMap[key] = item
			}
		}
	}
	return ratioMap
}

func saveChannelMonitorUpstreamRatioInfo(channelId int, info map[string]interface{}) error {
	otherInfoBytes, err := common.Marshal(info)
	if err != nil {
		return err
	}
	if err = DB.Model(&Channel{}).Where("id = ?", channelId).Update("other_info", string(otherInfoBytes)).Error; err != nil {
		return err
	}
	InitChannelCache()
	return nil
}

func UpdateChannelMonitorUpstreamRatio(channelId int, modelName string, ratio float64) error {
	if channelId <= 0 {
		return fmt.Errorf("invalid channel_id")
	}
	var channel Channel
	if err := DB.First(&channel, "id = ?", channelId).Error; err != nil {
		return err
	}
	info := channel.GetOtherInfo()
	modelName = strings.TrimSpace(modelName)
	if modelName == "" {
		if ratio > 0 {
			info["channel_monitor_upstream_ratio"] = ratio
			info["channel_monitor_upstream_ratio_source"] = "manual"
			info["channel_monitor_upstream_ratio_updated_at"] = common.GetTimestamp()
		} else {
			delete(info, "channel_monitor_upstream_ratio")
		}
	} else {
		ratioMap := channelMonitorStoredRatioMap(info)
		if ratio > 0 {
			ratioMap[modelName] = ratio
			info["channel_monitor_upstream_ratio_source"] = "manual"
			info["channel_monitor_upstream_ratio_updated_at"] = common.GetTimestamp()
		} else {
			delete(ratioMap, modelName)
		}
		if len(ratioMap) == 0 {
			delete(info, "channel_monitor_upstream_model_ratios")
		} else {
			info["channel_monitor_upstream_model_ratios"] = ratioMap
		}
	}
	return saveChannelMonitorUpstreamRatioInfo(channelId, info)
}

func UpdateChannelMonitorUpstreamRatios(channelId int, ratios map[string]float64, source string) error {
	if channelId <= 0 {
		return fmt.Errorf("invalid channel_id")
	}
	var channel Channel
	if err := DB.First(&channel, "id = ?", channelId).Error; err != nil {
		return err
	}
	info := channel.GetOtherInfo()
	ratioMap := channelMonitorStoredRatioMap(info)
	for modelName, ratio := range ratios {
		modelName = strings.TrimSpace(modelName)
		if modelName == "" {
			continue
		}
		if ratio > 0 {
			ratioMap[modelName] = ratio
		} else {
			delete(ratioMap, modelName)
		}
	}
	if len(ratioMap) == 0 {
		delete(info, "channel_monitor_upstream_model_ratios")
	} else {
		info["channel_monitor_upstream_model_ratios"] = ratioMap
	}
	source = strings.TrimSpace(source)
	if source == "" {
		source = "upstream"
	}
	if len(ratios) > 0 {
		info["channel_monitor_upstream_ratio_source"] = source
		info["channel_monitor_upstream_ratio_updated_at"] = common.GetTimestamp()
	}
	return saveChannelMonitorUpstreamRatioInfo(channelId, info)
}

func BuildUserMonitorStatus(limit int, highBalanceUSD float64) (*UserMonitorStatus, error) {
	if limit <= 0 {
		limit = 200
	}
	if limit > 1000 {
		limit = 1000
	}
	if highBalanceUSD <= 0 {
		highBalanceUSD = operation_setting.GetChannelMonitorSetting().HighBalanceUSD
	}
	highBalanceQuota := int(highBalanceUSD * common.QuotaPerUnit)
	now := time.Now()
	since30 := now.Add(-30 * 24 * time.Hour).Unix()
	since15 := now.Add(-15 * 24 * time.Hour).Unix()

	type consumeRow struct {
		UserId        int   `gorm:"column:user_id"`
		LastConsumeAt int64 `gorm:"column:last_consume_at"`
	}
	var consumeRows []consumeRow
	if err := LOG_DB.Table("logs").
		Select("user_id, COALESCE(MAX(created_at), 0) AS last_consume_at").
		Where("created_at >= ? AND type = ? AND user_id > 0", since30, LogTypeConsume).
		Group("user_id").
		Scan(&consumeRows).Error; err != nil {
		return nil, err
	}
	lastConsumeMap := make(map[int]int64, len(consumeRows))
	for _, row := range consumeRows {
		lastConsumeMap[row.UserId] = row.LastConsumeAt
	}

	var users []User
	if err := DB.Model(&User{}).
		Select("id, username, display_name, email, " + commonGroupCol + ", quota, used_quota, status").
		Order("quota DESC").
		Limit(limit).
		Find(&users).Error; err != nil {
		return nil, err
	}
	var userCount int64
	_ = DB.Model(&User{}).Count(&userCount).Error
	var totalQuota struct {
		Total int64 `gorm:"column:total"`
	}
	_ = DB.Model(&User{}).Select("COALESCE(SUM(quota), 0) AS total").Scan(&totalQuota).Error

	allUsers := make([]UserMonitorUser, 0, len(users))
	highBalance := make([]UserMonitorUser, 0)
	inactive15 := make([]UserMonitorUser, 0)
	inactive30 := make([]UserMonitorUser, 0)
	for _, user := range users {
		item := UserMonitorUser{
			Id:            user.Id,
			Username:      user.Username,
			DisplayName:   user.DisplayName,
			Email:         user.Email,
			Group:         user.Group,
			Quota:         user.Quota,
			UsedQuota:     user.UsedQuota,
			Status:        user.Status,
			LastConsumeAt: lastConsumeMap[user.Id],
		}
		allUsers = append(allUsers, item)
		if user.Quota >= highBalanceQuota {
			highBalance = append(highBalance, item)
		}
		if item.LastConsumeAt == 0 || item.LastConsumeAt < since15 {
			inactive15 = append(inactive15, item)
		}
		if item.LastConsumeAt == 0 || item.LastConsumeAt < since30 {
			inactive30 = append(inactive30, item)
		}
	}
	sortUserMonitorUsers(highBalance)
	sortUserMonitorUsers(inactive15)
	sortUserMonitorUsers(inactive30)

	return &UserMonitorStatus{
		Summary: UserMonitorSummary{
			TotalQuota:       totalQuota.Total,
			HighBalanceCount: int64(len(highBalance)),
			Inactive15Count:  int64(len(inactive15)),
			Inactive30Count:  int64(len(inactive30)),
			UserCount:        userCount,
			HighBalanceQuota: highBalanceQuota,
		},
		AllUsers:       allUsers,
		HighBalance:    highBalance,
		Inactive15Days: inactive15,
		Inactive30Days: inactive30,
		UpdatedAt:      now.Unix(),
	}, nil
}

func sortUserMonitorUsers(items []UserMonitorUser) {
	sort.Slice(items, func(i, j int) bool {
		if items[i].Quota != items[j].Quota {
			return items[i].Quota > items[j].Quota
		}
		return items[i].Id < items[j].Id
	})
}
