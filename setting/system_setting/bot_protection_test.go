package system_setting

import (
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"testing"
)

func TestBotProtectionConfigurationValidation(t *testing.T) {
	for _, raw := range []string{
		`{"same_ip_interval_seconds":0}`, `{"same_ip_hourly_limit":101}`,
		`{"changed_ip_interval_seconds":59}`, `{"changed_ip_hourly_limit":4}`,
		`{"recovery_account_limit":0}`, `{"recovery_block_hours":169}`, `invalid`,
	} {
		_, err := ParseBotProtectionConfig(raw)
		require.Error(t, err, raw)
	}
	config, err := ParseBotProtectionConfig(`{"account_security":false,"rate_limit_enabled":true}`)
	require.NoError(t, err)
	assert.False(t, config.AccountSecurity)
	assert.True(t, config.LoginRegister)
	assert.True(t, config.Checkin)
	assert.True(t, config.RateLimitEnabled)
	assert.Equal(t, 60, config.SameIPIntervalSeconds)
	assert.Equal(t, 300, config.ChangedIPIntervalSeconds)
}
