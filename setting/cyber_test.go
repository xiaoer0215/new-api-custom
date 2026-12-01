package setting

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestCyberPolicyValidation(t *testing.T) {
	policy, err := ParseCyberPolicy(nil)
	require.NoError(t, err)
	assert.False(t, policy.Enabled)
	assert.Equal(t, 3600, policy.TTLSeconds)
	policy, err = ParseCyberPolicy(map[string]string{CyberSessionBlockEnabledOption: "true", CyberSessionBlockTTLSecondsOption: "60", CyberPolicyUserAllowlistOption: "1, 2\n3 2"})
	require.NoError(t, err)
	assert.True(t, policy.Enabled)
	assert.Equal(t, 60, policy.TTLSeconds)
	assert.Len(t, policy.AllowlistedUsers, 3)
	for _, values := range []map[string]string{
		{CyberSessionBlockEnabledOption: "yes"},
		{CyberSessionBlockTTLSecondsOption: "0"},
		{CyberSessionBlockTTLSecondsOption: "2592001"},
		{CyberSessionBlockTTLSecondsOption: "18446744073709551615"},
		{CyberPolicyUserAllowlistOption: "1,invalid,2"},
		{CyberPolicyUserAllowlistOption: "0"},
		{CyberPolicyUserAllowlistOption: "-2"},
		{CyberPolicyUserAllowlistOption: strings.Repeat("1 ", 8193)},
	} {
		_, err := ParseCyberPolicy(values)
		assert.Error(t, err, values)
	}
}
