package system_setting

import (
	"fmt"
	"net/netip"
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/common"
)

// IPRiskConfig applies only to password sign-in. Existing authentication
// controls remain independent, including for addresses in the allowlist.
type IPRiskConfig struct {
	Enabled              bool     `json:"enabled"`
	ObserveOnly          bool     `json:"observe_only"`
	Allowlist            []string `json:"allowlist"`
	Blocklist            []string `json:"blocklist"`
	BlockedCountries     []string `json:"blocked_countries"`
	LoginAttempts        int      `json:"login_attempts"`
	AttemptWindowSeconds int      `json:"attempt_window_seconds"`
	LoginFailures        int      `json:"login_failures"`
	FailureWindowSeconds int      `json:"failure_window_seconds"`
	BanSeconds           int      `json:"ban_seconds"`
	AccountFailures      int      `json:"account_failures"`
	AccountWindowSeconds int      `json:"account_window_seconds"`
	AccountLockSeconds   int      `json:"account_lock_seconds"`
}

const IPRiskOptionKey = "IPRiskConfig"

func GetIPRiskConfig() IPRiskConfig {
	common.OptionMapRWMutex.RLock()
	raw := common.OptionMap[IPRiskOptionKey]
	common.OptionMapRWMutex.RUnlock()
	cfg, err := ParseIPRiskConfig(raw)
	if err != nil {
		return DefaultIPRiskConfig()
	}
	return cfg
}

func DefaultIPRiskConfig() IPRiskConfig {
	return IPRiskConfig{
		ObserveOnly: true, Allowlist: []string{}, Blocklist: []string{}, BlockedCountries: []string{},
		LoginAttempts: 60, AttemptWindowSeconds: 60, LoginFailures: 10, FailureWindowSeconds: 900,
		BanSeconds: 3600, AccountFailures: 10, AccountWindowSeconds: 900, AccountLockSeconds: 900,
	}
}

func ParseIPRiskConfig(raw string) (IPRiskConfig, error) {
	cfg := DefaultIPRiskConfig()
	if raw == "" {
		return cfg, nil
	}
	if len(raw) > 32768 || !strings.HasPrefix(strings.TrimSpace(raw), "{") {
		return cfg, fmt.Errorf("Invalid parameters")
	}
	if err := common.UnmarshalJsonStr(raw, &cfg); err != nil {
		return cfg, err
	}
	for _, limit := range []int{cfg.LoginAttempts, cfg.LoginFailures, cfg.AccountFailures} {
		if limit < 0 || limit > 10000 {
			return cfg, fmt.Errorf("Invalid parameters")
		}
	}
	for _, seconds := range []int{cfg.AttemptWindowSeconds, cfg.FailureWindowSeconds, cfg.AccountWindowSeconds, cfg.AccountLockSeconds, cfg.BanSeconds} {
		if seconds < 1 || seconds > 86400 {
			return cfg, fmt.Errorf("Invalid parameters")
		}
	}
	for _, rules := range []*[]string{&cfg.Allowlist, &cfg.Blocklist} {
		if len(*rules) > 256 {
			return cfg, fmt.Errorf("Invalid parameters")
		}
		normalized := make([]string, 0, len(*rules))
		for _, input := range *rules {
			rule := strings.TrimSpace(input)
			if addr, err := netip.ParseAddr(rule); err == nil && addr.Zone() == "" {
				normalized = append(normalized, addr.Unmap().String())
				continue
			}
			prefix, err := netip.ParsePrefix(rule)
			if err != nil || prefix.Addr().Is4In6() {
				return cfg, fmt.Errorf("Invalid parameters")
			}
			if prefix.Bits() == prefix.Addr().BitLen() {
				normalized = append(normalized, prefix.Addr().String())
				continue
			}
			normalized = append(normalized, prefix.Masked().String())
		}
		slices.Sort(normalized)
		*rules = slices.Compact(normalized)
	}
	for _, rule := range cfg.Allowlist {
		if _, found := slices.BinarySearch(cfg.Blocklist, rule); found {
			return cfg, fmt.Errorf("Invalid parameters")
		}
	}
	for _, country := range cfg.BlockedCountries {
		if len(strings.TrimSpace(country)) != 2 {
			return cfg, fmt.Errorf("Invalid parameters")
		}
	}
	countries, err := NormalizeWebRegionCountries(strings.Join(cfg.BlockedCountries, ","))
	if err != nil {
		return cfg, err
	}
	cfg.BlockedCountries = []string{}
	if countries != "" {
		cfg.BlockedCountries = strings.Split(countries, ",")
	}
	return cfg, nil
}
