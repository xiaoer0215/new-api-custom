package middleware

import (
	"net/http"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/gin-gonic/gin"
)

type sidebarModuleAccess map[string]map[string]bool

func playgroundEnabledForRole(raw string, role int) bool {
	if strings.TrimSpace(raw) == "" {
		return true
	}

	var modules sidebarModuleAccess
	if err := common.UnmarshalJsonStr(raw, &modules); err != nil {
		return true
	}
	chat, exists := modules["chat"]
	if !exists {
		return true
	}
	if role >= common.RoleAdminUser && chat["playground_admin_visible"] {
		return true
	}
	if enabled, exists := chat["enabled"]; exists && !enabled {
		return false
	}
	if enabled, exists := chat["playground"]; exists && !enabled {
		return false
	}
	return true
}

func PlaygroundAccess() gin.HandlerFunc {
	return func(c *gin.Context) {
		common.OptionMapRWMutex.RLock()
		raw := common.OptionMap["SidebarModulesAdmin"]
		common.OptionMapRWMutex.RUnlock()

		if !playgroundEnabledForRole(raw, c.GetInt("role")) {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{
				"success": false,
				"message": "playground is disabled",
			})
			return
		}
		c.Next()
	}
}
