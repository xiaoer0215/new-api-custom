package router

import (
	"encoding/xml"
	"net"
	"net/http"
	"net/url"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
)

type sitemapURL struct {
	Location string `xml:"loc"`
}

type sitemapDocument struct {
	XMLName xml.Name     `xml:"urlset"`
	XMLNS   string       `xml:"xmlns,attr"`
	URLs    []sitemapURL `xml:"url"`
}

// Match the header navigation's legacy boolean and current access settings.
func sitemapNavBool(value any, fallback bool) bool {
	switch v := value.(type) {
	case bool:
		return v
	case float64:
		if v == 1 || v == 0 {
			return v == 1
		}
	case string:
		switch strings.ToLower(strings.TrimSpace(v)) {
		case "true", "1":
			return true
		case "false", "0":
			return false
		}
	}
	return fallback
}

func serveSiteDiscovery() gin.HandlerFunc {
	return func(c *gin.Context) {
		requestPath := c.Request.URL.Path
		if requestPath != "/sitemap.php" && requestPath != "/sitemap.xml" && requestPath != "/robots.txt" {
			c.Next()
			return
		}
		c.Header("Cache-Control", "no-cache")
		common.OptionMapRWMutex.RLock()
		sitemapValue := common.OptionMap[system_setting.SitemapEnabledOptionKey]
		sitemapEnabled := sitemapValue == "true" || sitemapValue == "1"
		if (requestPath == "/sitemap.xml" || requestPath == "/sitemap.php") && !sitemapEnabled {
			common.OptionMapRWMutex.RUnlock()
			c.AbortWithStatus(http.StatusNotFound)
			return
		}
		if c.Request.Method != http.MethodGet && c.Request.Method != http.MethodHead {
			common.OptionMapRWMutex.RUnlock()
			c.Header("Allow", "GET, HEAD")
			c.AbortWithStatus(http.StatusMethodNotAllowed)
			return
		}

		address := strings.TrimSpace(common.OptionMap["ServerAddress"])
		navJSON := common.OptionMap["HeaderNavModules"]
		hasAbout := strings.TrimSpace(common.OptionMap["About"]) != ""
		legal := *system_setting.GetLegalSettings()
		common.OptionMapRWMutex.RUnlock()

		base, err := url.Parse(address)
		validBase := err == nil && base.Host != "" && base.User == nil && (base.Scheme == "http" || base.Scheme == "https")
		// A local development callback address must not become a public sitemap origin.
		if validBase {
			ip := net.ParseIP(base.Hostname())
			validBase = !strings.EqualFold(base.Hostname(), "localhost") && (ip == nil || !ip.IsLoopback())
		}
		if !validBase {
			scheme := "http"
			if c.Request.TLS != nil || strings.EqualFold(strings.TrimSpace(strings.Split(c.GetHeader("X-Forwarded-Proto"), ",")[0]), "https") {
				scheme = "https"
			}
			base, err = url.Parse(scheme + "://" + c.Request.Host)
			if err != nil || base.Host == "" || base.User != nil {
				c.AbortWithStatus(http.StatusBadRequest)
				return
			}
		}
		origin := base.Scheme + "://" + base.Host
		var body []byte
		contentType := "application/xml; charset=utf-8"
		if requestPath == "/robots.txt" {
			contentType = "text/plain; charset=utf-8"
			robots := "User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /v1/\nDisallow: /admin/\nDisallow: /system-settings/\nDisallow: /console/\n"
			if sitemapEnabled {
				robots += "\nSitemap: " + origin + "/sitemap.xml\n"
			}
			body = []byte(robots)
		} else {
			var nav map[string]any
			if common.UnmarshalJsonStr(navJSON, &nav) != nil {
				nav = nil
			}
			paths := []string{"/"}
			for _, module := range []string{"pricing", "rankings"} {
				enabled, requireAuth := true, false
				if access, ok := nav[module].(map[string]any); ok {
					enabled = sitemapNavBool(access["enabled"], true)
					requireAuth = sitemapNavBool(access["requireAuth"], false)
				} else {
					enabled = sitemapNavBool(nav[module], true)
				}
				if enabled && !requireAuth {
					paths = append(paths, "/"+module)
				}
			}
			if hasAbout && sitemapNavBool(nav["about"], true) {
				paths = append(paths, "/about")
			}
			if strings.TrimSpace(legal.UserAgreement) != "" {
				paths = append(paths, "/user-agreement")
			}
			if strings.TrimSpace(legal.PrivacyPolicy) != "" {
				paths = append(paths, "/privacy-policy")
			}
			if strings.TrimSpace(legal.TopupRefundPolicy) != "" {
				paths = append(paths, "/topup-refund-policy")
			}
			paths = append(paths, "/status-board", "/status-board/history")
			document := sitemapDocument{XMLNS: "http://www.sitemaps.org/schemas/sitemap/0.9"}
			for _, route := range paths {
				document.URLs = append(document.URLs, sitemapURL{Location: origin + route})
			}
			body, err = xml.MarshalIndent(document, "", "  ")
			if err != nil {
				c.AbortWithStatus(http.StatusInternalServerError)
				return
			}
			body = append([]byte(xml.Header), body...)
		}
		if c.Request.Method == http.MethodHead {
			c.Header("Content-Type", contentType)
			c.Status(http.StatusOK)
		} else {
			c.Data(http.StatusOK, contentType, body)
		}
		c.Abort()
	}
}
