package system_setting

import (
	"fmt"
	"net"
	"net/netip"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
)

const BotProtectionOptionKey = "BotProtectionConfig"

type BotProtectionConfig struct {
	LoginRegister             bool     `json:"login_register"`
	AccountSecurity           bool     `json:"account_security"`
	Checkin                   bool     `json:"checkin"`
	RateLimitEnabled          bool     `json:"rate_limit_enabled"`
	SameIPIntervalSeconds     int      `json:"same_ip_interval_seconds"`
	SameIPHourlyLimit         int      `json:"same_ip_hourly_limit"`
	ChangedIPIntervalSeconds  int      `json:"changed_ip_interval_seconds"`
	ChangedIPHourlyLimit      int      `json:"changed_ip_hourly_limit"`
	RecoveryGuardEnabled      bool     `json:"recovery_guard_enabled"`
	RecoveryAccountLimit      int      `json:"recovery_account_limit"`
	RecoveryWindowHours       int      `json:"recovery_window_hours"`
	RecoveryBlockHours        int      `json:"recovery_block_hours"`
	LoginRateLimitEnabled     bool     `json:"login_rate_limit_enabled"`
	LoginRateLimitRequests    int      `json:"login_rate_limit_requests"`
	LoginRateLimitSeconds     int      `json:"login_rate_limit_seconds"`
	LoginConcurrencyEnabled   bool     `json:"login_concurrency_enabled"`
	LoginMaxConcurrency       int      `json:"login_max_concurrency"`
	LoginFailureChallenge     bool     `json:"login_failure_challenge_enabled"`
	LoginFailureThreshold     int      `json:"login_failure_threshold"`
	LoginFailureWindowSecs    int      `json:"login_failure_window_seconds"`
	LoginFloodEnabled         bool     `json:"login_flood_enabled"`
	LoginFloodFastReject      bool     `json:"login_flood_fast_reject"`
	LoginFloodPerHost         bool     `json:"login_flood_per_host"`
	LoginFloodCrossIP         bool     `json:"login_flood_cross_ip"`
	LoginFloodAutoChallenge   bool     `json:"login_flood_auto_challenge"`
	LoginFloodStatsEnabled    bool     `json:"login_flood_stats_enabled"`
	LoginFloodThreshold       int      `json:"login_flood_threshold"`
	LoginFloodWindowSeconds   int      `json:"login_flood_window_seconds"`
	LoginFloodRecoverySeconds int      `json:"login_flood_recovery_seconds"`
	LoginFloodExcludedHosts   []string `json:"login_flood_excluded_hosts"`
	LoginFloodIPLimit         int      `json:"login_flood_ip_limit"`
	LoginFloodIPWindowSeconds int      `json:"login_flood_ip_window_seconds"`
}

func DefaultBotProtectionConfig() BotProtectionConfig {
	return BotProtectionConfig{
		LoginRegister: true, AccountSecurity: true, Checkin: true,
		SameIPIntervalSeconds: 60, SameIPHourlyLimit: 3,
		ChangedIPIntervalSeconds: 300, ChangedIPHourlyLimit: 2,
		RecoveryAccountLimit: 3, RecoveryWindowHours: 24, RecoveryBlockHours: 24,
		LoginRateLimitEnabled: true, LoginRateLimitRequests: 30, LoginRateLimitSeconds: 300,
		LoginConcurrencyEnabled: true, LoginMaxConcurrency: 8,
		LoginFailureChallenge: false, LoginFailureThreshold: 5, LoginFailureWindowSecs: 600,
		LoginFloodEnabled: true, LoginFloodFastReject: true, LoginFloodPerHost: true,
		LoginFloodCrossIP: true, LoginFloodAutoChallenge: true, LoginFloodStatsEnabled: true,
		LoginFloodThreshold: 120, LoginFloodWindowSeconds: 10, LoginFloodRecoverySeconds: 300,
		LoginFloodExcludedHosts: []string{}, LoginFloodIPLimit: 20, LoginFloodIPWindowSeconds: 60,
	}
}

func ParseBotProtectionConfig(raw string) (BotProtectionConfig, error) {
	config := DefaultBotProtectionConfig()
	if raw != "" {
		if len(raw) > 4096 {
			return config, fmt.Errorf("Bot protection configuration is too large")
		}
		if err := common.UnmarshalJsonStr(raw, &config); err != nil {
			return config, err
		}
	}
	for _, rule := range []struct{ value, maximum int }{
		{config.SameIPIntervalSeconds, 3600}, {config.SameIPHourlyLimit, 100},
		{config.ChangedIPIntervalSeconds, 3600}, {config.ChangedIPHourlyLimit, 100},
		{config.RecoveryAccountLimit, 20}, {config.RecoveryWindowHours, 168}, {config.RecoveryBlockHours, 168},
		{config.LoginRateLimitRequests, 1000}, {config.LoginRateLimitSeconds, 86400},
		{config.LoginMaxConcurrency, 256}, {config.LoginFailureThreshold, 100}, {config.LoginFailureWindowSecs, 86400},
		{config.LoginFloodThreshold, 10000}, {config.LoginFloodWindowSeconds, 600},
		{config.LoginFloodRecoverySeconds, 86400}, {config.LoginFloodIPLimit, 1000},
		{config.LoginFloodIPWindowSeconds, 3600},
	} {
		if rule.value < 1 || rule.value > rule.maximum {
			return config, fmt.Errorf("Bot protection limits are outside the allowed range")
		}
	}
	if config.ChangedIPIntervalSeconds < config.SameIPIntervalSeconds || config.ChangedIPHourlyLimit > config.SameIPHourlyLimit {
		return config, fmt.Errorf("Changed-IP limits must be at least as strict as same-IP limits")
	}
	if config.LoginFloodExcludedHosts == nil {
		config.LoginFloodExcludedHosts = []string{}
	}
	if len(config.LoginFloodExcludedHosts) > 32 {
		return config, fmt.Errorf("Invalid parameters")
	}
	total := 0
	for i, input := range config.LoginFloodExcludedHosts {
		host := NormalizeLoginHost(input)
		total += len(host)
		if host == "" || total > 2048 || host != strings.TrimSuffix(strings.ToLower(strings.TrimSpace(input)), ".") {
			return config, fmt.Errorf("Invalid parameters")
		}
		config.LoginFloodExcludedHosts[i] = host
	}
	return config, nil
}

// NormalizeLoginHost accepts a single HTTP authority, never a URL, wildcard or forwarded list.
func NormalizeLoginHost(input string) string {
	host := strings.TrimSpace(input)
	if host == "" || len(host) > 260 {
		return ""
	}
	if name, port, err := net.SplitHostPort(host); err == nil {
		if _, err := strconv.ParseUint(port, 10, 16); err != nil {
			return ""
		}
		host = name
	} else if strings.HasPrefix(host, "[") && strings.HasSuffix(host, "]") {
		host = host[1 : len(host)-1]
	}
	if addr, err := netip.ParseAddr(host); err == nil && addr.Zone() == "" {
		return addr.Unmap().String()
	}
	host = strings.TrimSuffix(strings.ToLower(host), ".")
	if len(host) > 253 {
		return ""
	}
	for label := range strings.SplitSeq(host, ".") {
		if len(label) == 0 || len(label) > 63 || label[0] == '-' || label[len(label)-1] == '-' {
			return ""
		}
		for _, ch := range label {
			if !(ch >= 'a' && ch <= 'z' || ch >= '0' && ch <= '9' || ch == '-') {
				return ""
			}
		}
	}
	return host
}

func GetBotProtectionConfig() BotProtectionConfig {
	common.OptionMapRWMutex.RLock()
	raw := common.OptionMap[BotProtectionOptionKey]
	common.OptionMapRWMutex.RUnlock()
	config, err := ParseBotProtectionConfig(raw)
	if err != nil {
		return DefaultBotProtectionConfig()
	}
	return config
}
