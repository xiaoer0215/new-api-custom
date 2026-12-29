package operation_setting

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestDispatchPolicyGroupStrategyDefaultsAndValidation(t *testing.T) {
	policy := DefaultDispatchPolicy()
	assert.Equal(t, DispatchGroupStrategyValue, policy.StrategyForGroup("new-group"))

	policy.GroupStrategies["budget"] = DispatchGroupStrategyCost
	assert.Equal(t, DispatchGroupStrategyCost, policy.StrategyForGroup("budget"))
	require.NoError(t, policy.Validate())

	policy.GroupStrategies["budget"] = "cheapest"
	assert.Error(t, policy.Validate())
}
