package system_setting

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestIPRiskPolicyValidation(t *testing.T) {
	defaults, err := ParseIPRiskConfig("")
	require.NoError(t, err)
	assert.False(t, defaults.Enabled)
	assert.True(t, defaults.ObserveOnly)
	cfg, err := ParseIPRiskConfig(`{
		"allowlist":[" 192.0.2.1 ","192.0.2.1/32","::ffff:192.0.2.1"],
		"blocklist":["2001:db8:1::2/64"],
		"blocked_countries":["us","CA","US"],"login_attempts":0
	}`)
	require.NoError(t, err)
	assert.Equal(t, []string{"192.0.2.1"}, cfg.Allowlist)
	assert.Equal(t, []string{"2001:db8:1::/64"}, cfg.Blocklist)
	assert.Equal(t, []string{"CA", "US"}, cfg.BlockedCountries)
	assert.Zero(t, cfg.LoginAttempts)
	for _, raw := range []string{
		`null`, `{"allowlist":["bad address"]}`, `{"blocklist":["fe80::1%eth0"]}`,
		`{"allowlist":["192.0.2.3"],"blocklist":["192.0.2.3/32"]}`,
		`{"blocked_countries":["ZZ"]}`, `{"login_failures":-1}`, `{"account_failures":10001}`,
		`{"ban_seconds":0}`, `{"account_window_seconds":86401}`,
	} {
		_, err = ParseIPRiskConfig(raw)
		assert.Error(t, err, raw)
	}
}
