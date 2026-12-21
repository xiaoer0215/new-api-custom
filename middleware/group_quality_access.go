package middleware

import (
	"net/http"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
)

func GroupQualityAccess() gin.HandlerFunc {
	return func(c *gin.Context) {
		if c.GetInt("role") < common.RoleAdminUser {
			visible, consoleEnabled := model.GroupQualityVisibility()
			if !visible || !consoleEnabled {
				c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"success": false, "message": "Forbidden"})
				return
			}
		}
		c.Next()
	}
}
