package oauth

import (
	"strings"

	"github.com/gin-gonic/gin"
)

func requestOAuthHost(c *gin.Context) string {
	host := strings.TrimSpace(strings.Split(c.GetHeader("X-Forwarded-Host"), ",")[0])
	if host == "" {
		host = c.Request.Host
	}
	return host
}

func requestOAuthScheme(c *gin.Context) string {
	scheme := strings.TrimSpace(strings.Split(c.GetHeader("X-Forwarded-Proto"), ",")[0])
	if scheme != "" {
		return scheme
	}
	if c.Request.TLS != nil {
		return "https"
	}
	return "http"
}
