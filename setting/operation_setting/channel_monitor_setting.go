package operation_setting

import (
	"maps"
	"strconv"
	"strings"
	"sync/atomic"
	"time"

	"github.com/QuantumNous/new-api/setting/config"
)

const (
	ChannelMonitorPriorityStrategyStability = "stability"
	ChannelMonitorPriorityStrategyManual    = "manual"

	ChannelMonitorFlowRolePrimary   = "primary"
	ChannelMonitorFlowRoleSecondary = "secondary"
	ChannelMonitorFlowRoleRelay     = "relay"
)

type UpstreamErrorMatchRule struct {
	Id             string   `json:"id"`
	Name           string   `json:"name"`
	Enabled        bool     `json:"enabled"`
	StatusCodes    []int    `json:"status_codes"`
	Keywords       []string `json:"keywords"`
	ReturnStatus   int      `json:"return_status"`
	ReturnMessage  string   `json:"return_message"`
	DisableChannel bool     `json:"disable_channel"`
}

type UpstreamErrorMatchDetail struct {
	Rule            UpstreamErrorMatchRule
	MatchedStatus   int
	MatchedKeywords []string
}

func DefaultUpstreamErrorMatchRules() []UpstreamErrorMatchRule {
	return []UpstreamErrorMatchRule{
		{
			Id:             "upstream-precharge-insufficient",
			Name:           "上游预扣费额度失败",
			Enabled:        true,
			StatusCodes:    []int{403},
			Keywords:       []string{"预扣费额度失败", "用户剩余额度", "需要预扣费额度"},
			ReturnStatus:   502,
			ReturnMessage:  "当前服务暂时不可用，请稍后重试",
			DisableChannel: true,
		},
	}
}

func defaultBalanceInsufficientKeywords() []string {
	rules := DefaultUpstreamErrorMatchRules()
	if len(rules) == 0 {
		return []string{}
	}
	return append([]string(nil), rules[0].Keywords...)
}

type ChannelMonitorSetting struct {
	PriorityStrategy                  string                   `json:"priority_strategy"`
	DynamicPriorityEnabled            bool                     `json:"dynamic_priority_enabled"`
	DynamicPriorityWindowMinutes      int                      `json:"dynamic_priority_window_minutes"`
	DynamicPriorityResetAt            int64                    `json:"dynamic_priority_reset_at"`
	DynamicPriorityChannelResetAt     map[string]int64         `json:"dynamic_priority_channel_reset_at"`
	DynamicPriorityFailureThreshold   float64                  `json:"dynamic_priority_failure_threshold"`
	DynamicPriorityMaxPenalty         int64                    `json:"dynamic_priority_max_penalty"`
	DynamicPriorityMinSamples         int64                    `json:"dynamic_priority_min_samples"`
	DynamicPriorityMinErrors          int64                    `json:"dynamic_priority_min_errors"`
	PricePriorityEnabled              bool                     `json:"price_priority_enabled"`
	PricePriorityMaxBoost             int64                    `json:"price_priority_max_boost"`
	SlowThresholdSeconds              float64                  `json:"slow_threshold_seconds"`
	FailureThreshold                  int64                    `json:"failure_threshold"`
	HighBalanceUSD                    float64                  `json:"high_balance_usd"`
	MainFlowEnabled                   bool                     `json:"main_flow_enabled"`
	MainFlowChannelIds                []int                    `json:"main_flow_channel_ids"`
	SecondaryFlowChannelIds           []int                    `json:"secondary_flow_channel_ids"`
	MainFlowHealthyShare              int                      `json:"main_flow_healthy_share"`
	MainFlowDegradedShare             int                      `json:"main_flow_degraded_share"`
	MainFlowCriticalShare             int                      `json:"main_flow_critical_share"`
	MainFlowSuccessThreshold          float64                  `json:"main_flow_success_threshold"`
	MainFlowCriticalThreshold         float64                  `json:"main_flow_critical_threshold"`
	MainFlowSlowResponseMs            int                      `json:"main_flow_slow_response_ms"`
	MainFlowSlowLevel1Ms              int                      `json:"main_flow_slow_level1_ms"`
	MainFlowSlowLevel2Ms              int                      `json:"main_flow_slow_level2_ms"`
	MainFlowSlowLevel3Ms              int                      `json:"main_flow_slow_level3_ms"`
	MainFlowSlowLevel4Ms              int                      `json:"main_flow_slow_level4_ms"`
	MainFlowSlowBlockMs               int                      `json:"main_flow_slow_block_ms"`
	BalanceInsufficientBlockEnabled   bool                     `json:"balance_insufficient_block_enabled"`
	BalanceInsufficientKeywords       []string                 `json:"balance_insufficient_keywords"`
	Balance403FailureThreshold        int                      `json:"balance_403_failure_threshold"`
	Balance403FailureWindowSeconds    int                      `json:"balance_403_failure_window_seconds"`
	Balance403FastProbeLimit          int                      `json:"balance_403_fast_probe_limit"`
	RateLimit429TemporaryBlockEnabled bool                     `json:"rate_limit_429_temporary_block_enabled"`
	UpstreamErrorMatchRules           []UpstreamErrorMatchRule `json:"upstream_error_match_rules"`
	LatencyExemptModels               []string                 `json:"latency_exempt_models"`
	ManualFuseChannelUntil            map[string]int64         `json:"manual_fuse_channel_until"`
}

func DefaultChannelMonitorSetting() ChannelMonitorSetting {
	return ChannelMonitorSetting{
		PriorityStrategy:                  ChannelMonitorPriorityStrategyStability,
		DynamicPriorityEnabled:            true,
		DynamicPriorityWindowMinutes:      5,
		DynamicPriorityResetAt:            0,
		DynamicPriorityChannelResetAt:     map[string]int64{},
		DynamicPriorityFailureThreshold:   0.5,
		DynamicPriorityMaxPenalty:         100,
		DynamicPriorityMinSamples:         50,
		DynamicPriorityMinErrors:          8,
		PricePriorityEnabled:              false,
		PricePriorityMaxBoost:             0,
		SlowThresholdSeconds:              20,
		FailureThreshold:                  3,
		HighBalanceUSD:                    55,
		MainFlowEnabled:                   false,
		MainFlowChannelIds:                []int{},
		SecondaryFlowChannelIds:           []int{},
		MainFlowHealthyShare:              85,
		MainFlowDegradedShare:             50,
		MainFlowCriticalShare:             1,
		MainFlowSuccessThreshold:          90,
		MainFlowCriticalThreshold:         40,
		MainFlowSlowResponseMs:            60000,
		MainFlowSlowLevel1Ms:              20000,
		MainFlowSlowLevel2Ms:              40000,
		MainFlowSlowLevel3Ms:              60000,
		MainFlowSlowLevel4Ms:              70000,
		MainFlowSlowBlockMs:               100000,
		BalanceInsufficientBlockEnabled:   false,
		BalanceInsufficientKeywords:       defaultBalanceInsufficientKeywords(),
		Balance403FailureThreshold:        3,
		Balance403FailureWindowSeconds:    60,
		Balance403FastProbeLimit:          15,
		RateLimit429TemporaryBlockEnabled: false,
		UpstreamErrorMatchRules:           DefaultUpstreamErrorMatchRules(),
		LatencyExemptModels:               []string{},
		ManualFuseChannelUntil:            map[string]int64{},
	}
}

// Reflection updates the registered options one field at a time. Publish a
// separate normalized snapshot so concurrent routing reads never rewrite the
// shared rule slices or the manual-fuse maps on the hot path.
var registeredChannelMonitor = DefaultChannelMonitorSetting()
var activeChannelMonitor atomic.Pointer[ChannelMonitorSetting]

func init() {
	config.GlobalConfig.Register("channel_monitor_setting", &registeredChannelMonitor)
	UpdateChannelMonitorSetting(registeredChannelMonitor)
}

func GetChannelMonitorSetting() *ChannelMonitorSetting {
	return activeChannelMonitor.Load()
}

func UpdateChannelMonitorSetting(channelMonitorSetting ChannelMonitorSetting) {
	channelMonitorSetting.DynamicPriorityChannelResetAt = maps.Clone(channelMonitorSetting.DynamicPriorityChannelResetAt)
	channelMonitorSetting.ManualFuseChannelUntil = maps.Clone(channelMonitorSetting.ManualFuseChannelUntil)
	if channelMonitorSetting.Balance403FailureThreshold < 1 {
		channelMonitorSetting.Balance403FailureThreshold = 3
	}
	if channelMonitorSetting.Balance403FailureThreshold > 1000 {
		channelMonitorSetting.Balance403FailureThreshold = 1000
	}
	if channelMonitorSetting.Balance403FailureWindowSeconds < 1 {
		channelMonitorSetting.Balance403FailureWindowSeconds = 60
	}
	if channelMonitorSetting.Balance403FailureWindowSeconds > 86400 {
		channelMonitorSetting.Balance403FailureWindowSeconds = 86400
	}
	if channelMonitorSetting.Balance403FastProbeLimit < 1 {
		channelMonitorSetting.Balance403FastProbeLimit = 15
	}
	if channelMonitorSetting.Balance403FastProbeLimit > 1000 {
		channelMonitorSetting.Balance403FastProbeLimit = 1000
	}
	switch channelMonitorSetting.PriorityStrategy {
	case ChannelMonitorPriorityStrategyStability, ChannelMonitorPriorityStrategyManual:
	default:
		channelMonitorSetting.PriorityStrategy = ChannelMonitorPriorityStrategyStability
	}
	switch channelMonitorSetting.DynamicPriorityWindowMinutes {
	case 5, 10, 30, 60:
	default:
		channelMonitorSetting.DynamicPriorityWindowMinutes = 5
	}
	if channelMonitorSetting.DynamicPriorityMaxPenalty < 0 {
		channelMonitorSetting.DynamicPriorityMaxPenalty = 0
	}
	if channelMonitorSetting.DynamicPriorityMinSamples <= 0 {
		channelMonitorSetting.DynamicPriorityMinSamples = 50
	}
	if channelMonitorSetting.DynamicPriorityMinErrors <= 0 {
		channelMonitorSetting.DynamicPriorityMinErrors = 8
	}
	if channelMonitorSetting.DynamicPriorityChannelResetAt == nil {
		channelMonitorSetting.DynamicPriorityChannelResetAt = map[string]int64{}
	}
	if channelMonitorSetting.PricePriorityMaxBoost < 0 {
		channelMonitorSetting.PricePriorityMaxBoost = 0
	}
	if channelMonitorSetting.SlowThresholdSeconds <= 0 {
		channelMonitorSetting.SlowThresholdSeconds = 20
	}
	if channelMonitorSetting.FailureThreshold <= 0 {
		channelMonitorSetting.FailureThreshold = 3
	}
	if channelMonitorSetting.HighBalanceUSD <= 0 {
		channelMonitorSetting.HighBalanceUSD = 55
	}
	if channelMonitorSetting.MainFlowChannelIds == nil {
		channelMonitorSetting.MainFlowChannelIds = []int{}
	}
	channelMonitorSetting.MainFlowChannelIds = normalizePositiveIds(channelMonitorSetting.MainFlowChannelIds)
	channelMonitorSetting.SecondaryFlowChannelIds = normalizePositiveIds(channelMonitorSetting.SecondaryFlowChannelIds)
	if len(channelMonitorSetting.MainFlowChannelIds) > 0 && len(channelMonitorSetting.SecondaryFlowChannelIds) > 0 {
		mainSet := make(map[int]struct{}, len(channelMonitorSetting.MainFlowChannelIds))
		for _, id := range channelMonitorSetting.MainFlowChannelIds {
			mainSet[id] = struct{}{}
		}
		filteredSecondary := make([]int, 0, len(channelMonitorSetting.SecondaryFlowChannelIds))
		for _, id := range channelMonitorSetting.SecondaryFlowChannelIds {
			if _, ok := mainSet[id]; ok {
				continue
			}
			filteredSecondary = append(filteredSecondary, id)
		}
		channelMonitorSetting.SecondaryFlowChannelIds = filteredSecondary
	}
	channelMonitorSetting.MainFlowHealthyShare = clampPercent(channelMonitorSetting.MainFlowHealthyShare, 85)
	if channelMonitorSetting.MainFlowHealthyShare > 85 {
		channelMonitorSetting.MainFlowHealthyShare = 85
	}
	channelMonitorSetting.MainFlowDegradedShare = clampPercent(channelMonitorSetting.MainFlowDegradedShare, 50)
	channelMonitorSetting.MainFlowCriticalShare = clampPercent(channelMonitorSetting.MainFlowCriticalShare, 1)
	if channelMonitorSetting.MainFlowCriticalShare > 1 {
		channelMonitorSetting.MainFlowCriticalShare = 1
	}
	if channelMonitorSetting.MainFlowSuccessThreshold <= 0 || channelMonitorSetting.MainFlowSuccessThreshold > 100 {
		channelMonitorSetting.MainFlowSuccessThreshold = 90
	}
	if channelMonitorSetting.MainFlowCriticalThreshold <= 0 || channelMonitorSetting.MainFlowCriticalThreshold > 40 {
		channelMonitorSetting.MainFlowCriticalThreshold = 40
	}
	if channelMonitorSetting.MainFlowSlowResponseMs <= 0 {
		channelMonitorSetting.MainFlowSlowResponseMs = 60000
	}
	normalizeMainFlowSlowThresholds(&channelMonitorSetting)
	if channelMonitorSetting.UpstreamErrorMatchRules == nil {
		channelMonitorSetting.UpstreamErrorMatchRules = DefaultUpstreamErrorMatchRules()
	}
	channelMonitorSetting.UpstreamErrorMatchRules = normalizeUpstreamErrorMatchRules(channelMonitorSetting.UpstreamErrorMatchRules)
	if channelMonitorSetting.BalanceInsufficientKeywords == nil {
		channelMonitorSetting.BalanceInsufficientKeywords = defaultBalanceInsufficientKeywords()
		for _, rule := range channelMonitorSetting.UpstreamErrorMatchRules {
			if rule.Id == "upstream-precharge-insufficient" {
				channelMonitorSetting.BalanceInsufficientKeywords = append([]string(nil), rule.Keywords...)
				break
			}
		}
	}
	channelMonitorSetting.BalanceInsufficientKeywords = normalizeStringList(channelMonitorSetting.BalanceInsufficientKeywords)
	channelMonitorSetting.LatencyExemptModels = normalizeLatencyExemptModels(channelMonitorSetting.LatencyExemptModels)
	if channelMonitorSetting.ManualFuseChannelUntil == nil {
		channelMonitorSetting.ManualFuseChannelUntil = map[string]int64{}
	}
	activeChannelMonitor.Store(&channelMonitorSetting)
}

func normalizeUpstreamErrorMatchRules(rules []UpstreamErrorMatchRule) []UpstreamErrorMatchRule {
	if rules == nil {
		return DefaultUpstreamErrorMatchRules()
	}
	result := make([]UpstreamErrorMatchRule, 0, len(rules))
	seenIds := map[string]struct{}{}
	for idx, rule := range rules {
		rule.Id = strings.TrimSpace(rule.Id)
		if rule.Id == "" {
			rule.Id = "upstream-error-rule-" + strconv.Itoa(idx+1)
		}
		if _, ok := seenIds[rule.Id]; ok {
			rule.Id = rule.Id + "-" + strconv.Itoa(idx+1)
		}
		seenIds[rule.Id] = struct{}{}
		rule.Name = strings.TrimSpace(rule.Name)
		if rule.Name == "" {
			rule.Name = "上游错误匹配规则"
		}
		rule.StatusCodes = normalizeStatusCodes(rule.StatusCodes)
		rule.Keywords = normalizeStringList(rule.Keywords)
		if rule.ReturnStatus < 400 || rule.ReturnStatus > 599 {
			rule.ReturnStatus = 502
		}
		rule.ReturnMessage = strings.TrimSpace(rule.ReturnMessage)
		if rule.ReturnMessage == "" {
			rule.ReturnMessage = "当前服务暂时不可用，请稍后重试"
		}
		result = append(result, rule)
	}
	return result
}

func normalizeStatusCodes(codes []int) []int {
	if len(codes) == 0 {
		return []int{}
	}
	seen := map[int]struct{}{}
	result := make([]int, 0, len(codes))
	for _, code := range codes {
		if code < 100 || code > 599 {
			continue
		}
		if _, ok := seen[code]; ok {
			continue
		}
		seen[code] = struct{}{}
		result = append(result, code)
	}
	return result
}

func normalizeStringList(items []string) []string {
	if len(items) == 0 {
		return []string{}
	}
	seen := map[string]struct{}{}
	result := make([]string, 0, len(items))
	for _, item := range items {
		item = strings.TrimSpace(item)
		if item == "" {
			continue
		}
		key := strings.ToLower(item)
		if _, ok := seen[key]; ok {
			continue
		}
		seen[key] = struct{}{}
		result = append(result, item)
	}
	return result
}

func GetChannelMonitorBalanceInsufficientKeywords() []string {
	setting := GetChannelMonitorSetting()
	keywords := append([]string(nil), setting.BalanceInsufficientKeywords...)
	for _, rule := range setting.UpstreamErrorMatchRules {
		if rule.Id != "upstream-precharge-insufficient" || !rule.Enabled {
			continue
		}
		for _, statusCode := range rule.StatusCodes {
			if statusCode == 403 {
				keywords = append(keywords, rule.Keywords...)
				break
			}
		}
	}
	return normalizeStringList(keywords)
}

func MatchUpstreamErrorRule(statusCode int, content string) (UpstreamErrorMatchRule, bool) {
	detail, ok := MatchUpstreamErrorRuleDetail(statusCode, content)
	return detail.Rule, ok
}

func MatchUpstreamErrorRuleDetail(statusCode int, content string) (UpstreamErrorMatchDetail, bool) {
	contentLower := strings.ToLower(content)
	for _, rule := range GetChannelMonitorSetting().UpstreamErrorMatchRules {
		if !rule.Enabled {
			continue
		}
		matchedStatus := 0
		if len(rule.StatusCodes) > 0 {
			matchedCode := false
			for _, code := range rule.StatusCodes {
				if code == statusCode {
					matchedCode = true
					matchedStatus = statusCode
					break
				}
			}
			if !matchedCode {
				continue
			}
		} else if statusCode > 0 {
			matchedStatus = statusCode
		}
		if len(rule.Keywords) == 0 {
			return UpstreamErrorMatchDetail{Rule: rule, MatchedStatus: matchedStatus, MatchedKeywords: []string{}}, true
		}
		matchedKeywords := make([]string, 0, len(rule.Keywords))
		for _, keyword := range rule.Keywords {
			if strings.Contains(contentLower, strings.ToLower(keyword)) {
				matchedKeywords = append(matchedKeywords, keyword)
			}
		}
		if len(matchedKeywords) > 0 {
			return UpstreamErrorMatchDetail{Rule: rule, MatchedStatus: matchedStatus, MatchedKeywords: matchedKeywords}, true
		}
	}
	return UpstreamErrorMatchDetail{}, false
}

func MatchUpstreamErrorRuleFromContent(content string) (UpstreamErrorMatchRule, bool) {
	return MatchUpstreamErrorRule(ExtractStatusCodeFromErrorText(content), content)
}

func MatchUpstreamErrorRuleDetailFromContent(content string) (UpstreamErrorMatchDetail, bool) {
	return MatchUpstreamErrorRuleDetail(ExtractStatusCodeFromErrorText(content), content)
}

func ChannelMonitorHasBlockingUpstreamErrorRule() bool {
	for _, rule := range GetChannelMonitorSetting().UpstreamErrorMatchRules {
		if rule.Enabled && rule.DisableChannel {
			return true
		}
	}
	return false
}

func ExtractStatusCodeFromErrorText(content string) int {
	lower := strings.ToLower(content)
	markers := []string{"status_code=", "status code:", "status code ", "http "}
	for _, marker := range markers {
		idx := strings.Index(lower, marker)
		if idx < 0 {
			continue
		}
		start := idx + len(marker)
		for start < len(lower) && (lower[start] < '0' || lower[start] > '9') {
			start++
		}
		end := start
		for end < len(lower) && lower[end] >= '0' && lower[end] <= '9' {
			end++
		}
		if end > start {
			if code, err := strconv.Atoi(lower[start:end]); err == nil {
				return code
			}
		}
	}
	return 0
}

func normalizeMainFlowSlowThresholds(setting *ChannelMonitorSetting) {
	if setting == nil {
		return
	}
	defaults := []int{20000, 40000, 60000, 70000}
	values := []*int{
		&setting.MainFlowSlowLevel1Ms,
		&setting.MainFlowSlowLevel2Ms,
		&setting.MainFlowSlowLevel3Ms,
		&setting.MainFlowSlowLevel4Ms,
	}
	for i, ptr := range values {
		if *ptr <= 0 {
			*ptr = defaults[i]
		}
		if *ptr < 1000 {
			*ptr = 1000
		}
		if i > 0 && *ptr <= *values[i-1] {
			*ptr = *values[i-1] + 1000
		}
	}
	if setting.MainFlowSlowBlockMs <= 0 {
		setting.MainFlowSlowBlockMs = 100000
	}
	if setting.MainFlowSlowBlockMs <= setting.MainFlowSlowLevel4Ms {
		setting.MainFlowSlowBlockMs = setting.MainFlowSlowLevel4Ms + 30000
	}
}

func ResetChannelMonitorSetting() *ChannelMonitorSetting {
	UpdateChannelMonitorSetting(DefaultChannelMonitorSetting())
	return GetChannelMonitorSetting()
}

func ChannelMonitorUseStabilityPriority() bool {
	setting := GetChannelMonitorSetting()
	return setting.PriorityStrategy == ChannelMonitorPriorityStrategyStability && setting.DynamicPriorityEnabled
}

func ChannelMonitorUsePricePriority() bool {
	return false
}

func ChannelMonitorUseRuntimePriority() bool {
	setting := GetChannelMonitorSetting()
	return setting.DynamicPriorityEnabled || ChannelMonitorUseManualFuse() || setting.BalanceInsufficientBlockEnabled || setting.RateLimit429TemporaryBlockEnabled || ChannelMonitorHasBlockingUpstreamErrorRule()
}

func ChannelMonitorBypassChannelAffinity() bool {
	setting := GetChannelMonitorSetting()
	return setting.PriorityStrategy == ChannelMonitorPriorityStrategyStability || setting.PriorityStrategy == ChannelMonitorPriorityStrategyManual
}

func ChannelMonitorUseMainFlow() bool {
	setting := GetChannelMonitorSetting()
	return setting.MainFlowEnabled && (len(setting.MainFlowChannelIds) > 0 || len(setting.SecondaryFlowChannelIds) > 0)
}

func ChannelMonitorUseManualFuse() bool {
	setting := GetChannelMonitorSetting()
	now := time.Now().Unix()
	for _, until := range setting.ManualFuseChannelUntil {
		if until > now {
			return true
		}
	}
	return false
}

func ChannelMonitorManualFuseUntil(channelId int) int64 {
	if channelId <= 0 {
		return 0
	}
	setting := GetChannelMonitorSetting()
	return setting.ManualFuseChannelUntil[itoa(channelId)]
}

func ChannelMonitorIsManualFused(channelId int, now int64) bool {
	until := ChannelMonitorManualFuseUntil(channelId)
	return until > now
}

func ChannelMonitorMainFlowChannelSet() map[int]struct{} {
	setting := GetChannelMonitorSetting()
	result := make(map[int]struct{}, len(setting.MainFlowChannelIds))
	for _, id := range setting.MainFlowChannelIds {
		if id > 0 {
			result[id] = struct{}{}
		}
	}
	return result
}

func ChannelMonitorSecondaryFlowChannelSet() map[int]struct{} {
	setting := GetChannelMonitorSetting()
	result := make(map[int]struct{}, len(setting.SecondaryFlowChannelIds))
	for _, id := range setting.SecondaryFlowChannelIds {
		if id > 0 {
			result[id] = struct{}{}
		}
	}
	return result
}

func ChannelMonitorFlowRole(channelId int) string {
	if channelId <= 0 {
		return ChannelMonitorFlowRoleRelay
	}
	if _, ok := ChannelMonitorMainFlowChannelSet()[channelId]; ok {
		return ChannelMonitorFlowRolePrimary
	}
	if _, ok := ChannelMonitorSecondaryFlowChannelSet()[channelId]; ok {
		return ChannelMonitorFlowRoleSecondary
	}
	return ChannelMonitorFlowRoleRelay
}

func ChannelMonitorIsLatencyExemptModel(modelName string) bool {
	modelName = strings.ToLower(strings.TrimSpace(modelName))
	if modelName == "" {
		return false
	}
	for _, pattern := range GetChannelMonitorSetting().LatencyExemptModels {
		if matchLatencyExemptModelPattern(strings.ToLower(strings.TrimSpace(pattern)), modelName) {
			return true
		}
	}
	return false
}

func normalizeLatencyExemptModels(models []string) []string {
	if len(models) == 0 {
		return []string{}
	}
	seen := map[string]struct{}{}
	result := make([]string, 0, len(models))
	for _, item := range models {
		model := strings.TrimSpace(item)
		if model == "" {
			continue
		}
		key := strings.ToLower(model)
		if _, ok := seen[key]; ok {
			continue
		}
		seen[key] = struct{}{}
		result = append(result, model)
	}
	return result
}

func normalizePositiveIds(ids []int) []int {
	if len(ids) == 0 {
		return []int{}
	}
	seen := map[int]struct{}{}
	result := make([]int, 0, len(ids))
	for _, id := range ids {
		if id <= 0 {
			continue
		}
		if _, ok := seen[id]; ok {
			continue
		}
		seen[id] = struct{}{}
		result = append(result, id)
	}
	return result
}

func matchLatencyExemptModelPattern(pattern string, modelName string) bool {
	if pattern == "" {
		return false
	}
	if pattern == modelName || pattern == "*" {
		return true
	}
	if !strings.Contains(pattern, "*") {
		return false
	}
	parts := strings.Split(pattern, "*")
	pos := 0
	if parts[0] != "" {
		if !strings.HasPrefix(modelName, parts[0]) {
			return false
		}
		pos = len(parts[0])
	}
	for i := 1; i < len(parts); i++ {
		part := parts[i]
		if part == "" {
			continue
		}
		idx := strings.Index(modelName[pos:], part)
		if idx < 0 {
			return false
		}
		pos += idx + len(part)
	}
	last := parts[len(parts)-1]
	return last == "" || strings.HasSuffix(modelName, last)
}

func clampPercent(value int, fallback int) int {
	if value < 0 || value > 100 {
		return fallback
	}
	return value
}

func itoa(value int) string {
	if value == 0 {
		return "0"
	}
	const digits = "0123456789"
	buf := [20]byte{}
	i := len(buf)
	v := value
	for v > 0 {
		i--
		buf[i] = digits[v%10]
		v /= 10
	}
	return string(buf[i:])
}
