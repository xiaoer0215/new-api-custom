package system_setting

import (
	"fmt"

	"github.com/QuantumNous/new-api/common"
)

const BotProtectionOptionKey = "BotProtectionConfig"

type BotProtectionConfig struct {
	LoginRegister            bool `json:"login_register"`
	AccountSecurity          bool `json:"account_security"`
	Checkin                  bool `json:"checkin"`
	RateLimitEnabled         bool `json:"rate_limit_enabled"`
	SameIPIntervalSeconds    int  `json:"same_ip_interval_seconds"`
	SameIPHourlyLimit        int  `json:"same_ip_hourly_limit"`
	ChangedIPIntervalSeconds int  `json:"changed_ip_interval_seconds"`
	ChangedIPHourlyLimit     int  `json:"changed_ip_hourly_limit"`
	RecoveryGuardEnabled     bool `json:"recovery_guard_enabled"`
	RecoveryAccountLimit     int  `json:"recovery_account_limit"`
	RecoveryWindowHours      int  `json:"recovery_window_hours"`
	RecoveryBlockHours       int  `json:"recovery_block_hours"`
}

func DefaultBotProtectionConfig() BotProtectionConfig {
	return BotProtectionConfig{
		LoginRegister: true, AccountSecurity: true, Checkin: true,
		SameIPIntervalSeconds: 60, SameIPHourlyLimit: 3,
		ChangedIPIntervalSeconds: 300, ChangedIPHourlyLimit: 2,
		RecoveryAccountLimit: 3, RecoveryWindowHours: 24, RecoveryBlockHours: 24,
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
	} {
		if rule.value < 1 || rule.value > rule.maximum {
			return config, fmt.Errorf("Bot protection limits are outside the allowed range")
		}
	}
	if config.ChangedIPIntervalSeconds < config.SameIPIntervalSeconds || config.ChangedIPHourlyLimit > config.SameIPHourlyLimit {
		return config, fmt.Errorf("Changed-IP limits must be at least as strict as same-IP limits")
	}
	return config, nil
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
