package controller

import (
	"net/http"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
)

// ConsoleEvents shares one account-scoped stream across the console layout.
func ConsoleEvents(c *gin.Context) {
	identity, ok := middleware.GetSessionAuthIdentity(c)
	if !ok {
		c.AbortWithStatus(http.StatusUnauthorized)
		return
	}
	sub := common.SubscribeConsoleEvents(identity.UserID, c.GetInt("role") >= common.RoleAdminUser)
	if sub == nil {
		c.AbortWithStatus(http.StatusTooManyRequests)
		return
	}
	defer sub.Close()
	c.Header("Content-Type", "text/event-stream")
	c.Header("Cache-Control", "private, no-store, no-transform")
	c.Header("X-Accel-Buffering", "no")
	c.SSEvent("change", "ready")
	c.Writer.Flush()
	heartbeat := time.NewTicker(25 * time.Second)
	defer heartbeat.Stop()
	lifetime := time.NewTimer(service.AccessTokenTTL)
	defer lifetime.Stop()
	for {
		select {
		case <-c.Request.Context().Done():
			return
		case <-sub.Done():
			return
		case <-lifetime.C:
			// A normal authorization renewal does not require a full cache reload.
			c.SSEvent("change", "renew")
			c.Writer.Flush()
			return
		case <-heartbeat.C:
			if _, err := c.Writer.WriteString(": keepalive\n\n"); err != nil {
				return
			}
		case <-sub.Ready():
			for _, topic := range sub.Take() {
				c.SSEvent("change", string(topic))
			}
		}
		c.Writer.Flush()
	}
}
