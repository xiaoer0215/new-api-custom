package middleware

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
)

func TestPlaygroundEnabledForRole(t *testing.T) {
	tests := []struct {
		name    string
		raw     string
		role    int
		enabled bool
	}{
		{name: "empty config keeps playground enabled", enabled: true},
		{name: "malformed config keeps legacy behavior", raw: "{", enabled: true},
		{name: "missing chat section keeps playground enabled", raw: `{"console":{"enabled":true}}`, enabled: true},
		{name: "enabled for user", raw: `{"chat":{"enabled":true,"playground":true}}`, role: common.RoleCommonUser, enabled: true},
		{name: "disabled for user", raw: `{"chat":{"enabled":true,"playground":false,"playground_admin_visible":true}}`, role: common.RoleCommonUser, enabled: false},
		{name: "disabled for admin without override", raw: `{"chat":{"enabled":true,"playground":false}}`, role: common.RoleAdminUser, enabled: false},
		{name: "disabled module remains available to admin", raw: `{"chat":{"enabled":true,"playground":false,"playground_admin_visible":true}}`, role: common.RoleAdminUser, enabled: true},
		{name: "disabled section remains available to admin", raw: `{"chat":{"enabled":false,"playground":false,"playground_admin_visible":true}}`, role: common.RoleRootUser, enabled: true},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			assert.Equal(t, test.enabled, playgroundEnabledForRole(test.raw, test.role))
		})
	}
}
