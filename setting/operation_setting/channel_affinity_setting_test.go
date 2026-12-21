package operation_setting

import (
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestResolveBuiltinAffinityRules(t *testing.T) {
	legacy, err := common.Marshal(legacyAffinityRules())
	require.NoError(t, err)
	result, err := ResolveBuiltinAffinityRules(string(legacy))
	require.NoError(t, err)
	var rules []ChannelAffinityRule
	require.NoError(t, common.UnmarshalJsonStr(result, &rules))
	require.Len(t, rules, 3)
	for _, rule := range rules {
		assert.Equal(t, "inherit", rule.SessionMode)
		assert.False(t, rule.SkipRetryOnFailure)
		assert.True(t, rule.IncludeModelName)
		assert.Equal(t, "Thread-Id", rule.KeySources[0].Key)
	}
	for _, field := range []string{`"session_mode":"strict",`, `"session_mode":"off",`, `"future":true,`} {
		custom := strings.Replace(string(legacy), "{", "{"+field, 1)
		unchanged, err := ResolveBuiltinAffinityRules(custom)
		require.NoError(t, err)
		assert.Equal(t, custom, unchanged)
	}
}
