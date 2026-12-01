package service

import (
	"net"
	"strings"

	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
)

func isAllowedCallbackHost(host, whitelist string) bool {
	if whitelist == "" {
		return false
	}
	host = strings.TrimSpace(strings.ToLower(host))
	if strings.HasPrefix(host, "[") && strings.Contains(host, "]") {
		host = strings.TrimPrefix(host, "[")
		host = host[:strings.Index(host, "]")]
	} else if idx := strings.LastIndex(host, ":"); idx != -1 {
		if net.ParseIP(host) == nil {
			host = host[:idx]
		}
	}
	for _, entry := range strings.Split(whitelist, ",") {
		entry = strings.TrimSpace(strings.ToLower(entry))
		if entry == "" {
			continue
		}
		if strings.HasPrefix(entry, "*.") {
			if strings.HasSuffix(host, entry[1:]) {
				return true
			}
			continue
		}
		if host == entry {
			return true
		}
	}
	return false
}

func isLocalCallbackHost(host string) bool {
	host = strings.TrimSpace(host)
	if host == "" {
		return false
	}
	if strings.HasPrefix(host, "[") && strings.Contains(host, "]") {
		host = strings.TrimPrefix(host, "[")
		host = host[:strings.Index(host, "]")]
	} else if idx := strings.LastIndex(host, ":"); idx != -1 {
		if net.ParseIP(host) == nil {
			host = host[:idx]
		}
	}
	if strings.EqualFold(host, "localhost") {
		return true
	}
	ip := net.ParseIP(host)
	return ip != nil && (ip.IsLoopback() || ip.IsPrivate())
}

func requestOrigin(c *gin.Context) string {
	if c == nil || c.Request == nil || c.Request.Host == "" {
		return ""
	}
	scheme := "https"
	if c.Request.TLS == nil {
		if proto := strings.TrimSpace(c.GetHeader("X-Forwarded-Proto")); proto != "" {
			scheme = strings.Split(proto, ",")[0]
		} else {
			scheme = "http"
		}
	}
	return strings.TrimRight(scheme+"://"+c.Request.Host, "/")
}

func GetCallbackAddress(contexts ...*gin.Context) string {
	if len(contexts) > 0 {
		c := contexts[0]
		if c != nil && c.Request != nil {
			host := c.Request.Host
			if isAllowedCallbackHost(host, operation_setting.AllowedCallbackDomains) || isLocalCallbackHost(host) {
				return requestOrigin(c)
			}
		}
	}
	if operation_setting.CustomCallbackAddress != "" {
		return strings.TrimRight(operation_setting.CustomCallbackAddress, "/")
	}
	return strings.TrimRight(system_setting.ServerAddress, "/")
}
