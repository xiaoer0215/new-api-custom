package setting

import (
	"fmt"
	"strconv"
	"strings"
	"unicode"
)

const (
	CyberSessionBlockEnabledOption    = "cyber_session_block_enabled"
	CyberSessionBlockTTLSecondsOption = "cyber_session_block_ttl_seconds"
	CyberPolicyUserAllowlistOption    = "cyber_policy_user_allowlist"
	MaxCyberSessionBlockTTLSeconds    = 30 * 24 * 60 * 60
)

type CyberPolicy struct {
	Enabled          bool
	TTLSeconds       int
	AllowlistedUsers map[int]struct{}
}

func ParseCyberPolicy(options map[string]string) (CyberPolicy, error) {
	policy := CyberPolicy{TTLSeconds: 3600, AllowlistedUsers: make(map[int]struct{})}
	var err error
	if raw, ok := options[CyberSessionBlockEnabledOption]; ok {
		policy.Enabled, err = strconv.ParseBool(raw)
		if err != nil {
			return policy, fmt.Errorf("%s must be a boolean", CyberSessionBlockEnabledOption)
		}
	}
	if raw, ok := options[CyberSessionBlockTTLSecondsOption]; ok {
		policy.TTLSeconds, err = strconv.Atoi(raw)
		if err != nil || policy.TTLSeconds < 1 || policy.TTLSeconds > MaxCyberSessionBlockTTLSeconds {
			return policy, fmt.Errorf("%s must be between 1 and %d", CyberSessionBlockTTLSecondsOption, MaxCyberSessionBlockTTLSeconds)
		}
	}
	raw := options[CyberPolicyUserAllowlistOption]
	if len(raw) > 16384 {
		return policy, fmt.Errorf("%s must not exceed 16384 bytes", CyberPolicyUserAllowlistOption)
	}
	for _, field := range strings.FieldsFunc(raw, func(r rune) bool { return r == ',' || unicode.IsSpace(r) }) {
		id, err := strconv.Atoi(field)
		if err != nil || id <= 0 {
			return policy, fmt.Errorf("%s must contain positive user IDs separated by commas or whitespace", CyberPolicyUserAllowlistOption)
		}
		policy.AllowlistedUsers[id] = struct{}{}
	}
	return policy, nil
}
