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
		`{"login_flood_threshold":0}`, `{"login_flood_window_seconds":601}`,
		`{"login_flood_ip_limit":0}`, `{"login_flood_recovery_seconds":0}`,
		`{"login_flood_excluded_hosts":["*.example.org"]}`,
		`{"login_flood_excluded_hosts":["site.example.org:443"]}`,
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

func TestLoginFloodLegacyConfigurationKeepsNormalLoginPolicy(t *testing.T) {
	config, err := ParseBotProtectionConfig(`{"login_register":false,"login_rate_limit_requests":42}`)
	require.NoError(t, err)
	assert.False(t, config.LoginRegister)
	assert.Equal(t, 42, config.LoginRateLimitRequests)
	assert.True(t, config.LoginFloodEnabled)
	assert.True(t, config.LoginFloodCrossIP)
	assert.True(t, config.LoginFloodAutoChallenge)
	assert.True(t, config.LoginFloodPerHost)
	assert.True(t, config.LoginFloodFastReject)
	assert.True(t, config.LoginFloodStatsEnabled)
	assert.Empty(t, config.LoginFloodExcludedHosts)
	assert.Equal(t, 120, config.LoginFloodThreshold)
	assert.Equal(t, 10, config.LoginFloodWindowSeconds)
	assert.Equal(t, 300, config.LoginFloodRecoverySeconds)
}
