package middleware

import (
	"net/http"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/gin-gonic/gin"
)

// IPRiskPageEnabled controls the management surface only. Hiding the page
// must never turn off protection on the login endpoint.
func IPRiskPageEnabled() bool {
	common.OptionMapRWMutex.RLock()
	raw := common.OptionMap["SidebarModulesAdmin"]
	common.OptionMapRWMutex.RUnlock()
	if strings.TrimSpace(raw) == "" {
		return true
	}
	var sidebar struct {
		Admin map[string]bool `json:"admin"`
	}
	if err := common.UnmarshalJsonStr(raw, &sidebar); err != nil {
		return false
	}
	enabled, hasSection := sidebar.Admin["enabled"]
	visible, hasModule := sidebar.Admin["ip_risk"]
	return (!hasSection || enabled) && (!hasModule || visible)
}

// IPRiskPageAccess runs alongside the administrative role check.
func IPRiskPageAccess() gin.HandlerFunc {
	return func(c *gin.Context) {
		if !IPRiskPageEnabled() {
			c.AbortWithStatusJSON(http.StatusNotFound, gin.H{"success": false, "message": "Not found"})
			return
		}
		c.Next()
	}
}
