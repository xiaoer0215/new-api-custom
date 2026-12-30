package router

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
)

func TestIPRiskPageVisibility(t *testing.T) {
	common.OptionMapRWMutex.Lock()
	previous := common.OptionMap
	common.OptionMap = make(map[string]string)
	common.OptionMapRWMutex.Unlock()
	t.Cleanup(func() {
		common.OptionMapRWMutex.Lock()
		common.OptionMap = previous
		common.OptionMapRWMutex.Unlock()
	})

	engine := gin.New()
	engine.GET("/api/admin/ip-risk", middleware.IPRiskPageAccess(), func(c *gin.Context) {
		c.Status(http.StatusOK)
	})
	SetWebRouter(engine, WebAssets{IndexPage: []byte("dashboard")}, nil)
	for _, tc := range []struct {
		config string
		want   int
	}{
		{`{"admin":{"enabled":true}}`, http.StatusOK},
		{`{"admin":{"ip_risk":false}}`, http.StatusNotFound},
		{`{"admin":{"enabled":false,"ip_risk":true}}`, http.StatusNotFound},
		{`{"admin":{"enabled":true,"ip_risk":true}}`, http.StatusOK},
	} {
		common.OptionMapRWMutex.Lock()
		common.OptionMap["SidebarModulesAdmin"] = tc.config
		common.OptionMapRWMutex.Unlock()
		for _, target := range []string{"/admin/ip-risk", "/zh/admin/ip-risk?tab=events", "/zh-TW/admin/ip-risk/", "/api/admin/ip-risk"} {
			rec := httptest.NewRecorder()
			engine.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, target, nil))
			assert.Equal(t, tc.want, rec.Code, "%s with %s", target, tc.config)
		}
		rec := httptest.NewRecorder()
		engine.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/zh/admin/risk-control", nil))
		assert.Equal(t, http.StatusOK, rec.Code)
	}
}
