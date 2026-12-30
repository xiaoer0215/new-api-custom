package controller

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestIPRiskAccountRestrictionPrecedesUserLookup(t *testing.T) {
	t.Setenv("TEST_SECURITY_DIALECT", "sqlite")
	setupSecurityEnrollmentTest(t)
	prev, enabled := common.OptionMap, common.PasswordLoginEnabled
	common.PasswordLoginEnabled = true
	common.OptionMap = map[string]string{
		system_setting.IPRiskOptionKey: `{"enabled":true,"observe_only":false,"account_failures":1,"login_failures":0}`,
	}
	t.Cleanup(func() {
		common.OptionMap, common.PasswordLoginEnabled = prev, enabled
		middleware.GetIPRiskSnapshot()
	})
	var lookups int
	require.NoError(t, model.DB.Callback().Query().Before("gorm:query").Register("ip_risk_login_lookup", func(tx *gorm.DB) {
		if tx.Statement.Table == "users" {
			lookups++
		}
	}))
	t.Cleanup(func() { _ = model.DB.Callback().Query().Remove("ip_risk_login_lookup") })
	engine := gin.New()
	engine.POST("/api/user/login", middleware.IPRiskProtection(), Login)
	submit := func(addr, password string) bool {
		body, err := common.Marshal(LoginRequest{Username: "enrollment-user", Password: password})
		require.NoError(t, err)
		req := httptest.NewRequest(http.MethodPost, "/api/user/login", strings.NewReader(string(body)))
		req.RemoteAddr = addr
		w := httptest.NewRecorder()
		engine.ServeHTTP(w, req)
		require.Equal(t, http.StatusOK, w.Code)
		var result struct {
			Success bool `json:"success"`
		}
		require.NoError(t, common.Unmarshal(w.Body.Bytes(), &result))
		return result.Success
	}
	require.False(t, submit("192.0.2.41:443", "wrong-test-password"))
	snapshot := middleware.GetIPRiskSnapshot()
	require.Len(t, snapshot.Bans, 1)
	require.Equal(t, "account", snapshot.Bans[0].Kind)
	require.Positive(t, lookups)
	before := lookups
	assert.False(t, submit("192.0.2.42:443", "enrollment-password"))
	assert.Equal(t, before, lookups)
	require.True(t, middleware.ReleaseIPRiskBan(snapshot.Bans[0].ID))
	assert.True(t, submit("192.0.2.42:443", "enrollment-password"))
}
