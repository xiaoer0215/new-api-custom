package router

import (
	"bytes"
	"embed"
	"html"
	"io/fs"
	"mime"
	"net/http"
	"net/url"
	"os"
	"path"
	"regexp"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/controller"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-contrib/gzip"
	"github.com/gin-contrib/static"
	"github.com/gin-gonic/gin"
)

// WebAssets holds the embedded dashboard frontend assets.
type WebAssets struct {
	BuildFS   embed.FS
	IndexPage []byte
}

var ipRiskPagePath = regexp.MustCompile(`(?i)^/(?:(?:en|zh|zh-tw|ru|fr|ja|vi)/)?admin/ip-risk/?$`)

func SetWebRouter(router *gin.Engine, assets WebAssets, pluginDispatcher gin.HandlerFunc) {
	frontendFS := common.EmbedFolder(assets.BuildFS, "web/dist")

	router.Use(gzip.Gzip(gzip.DefaultCompression, gzip.WithExcludedExtensions([]string{
		".br",
		".css",
		".gz",
		".js",
		".json",
		".map",
		".svg",
		".wasm",
	})))
	router.Use(middleware.GlobalWebRateLimit(frontendFS))
	router.Use(middleware.Cache())
	router.Static("/uploads", "uploads")
	router.Use(serveLocalizedUploadRedirect())
	if pluginDispatcher != nil {
		router.Use(pluginDispatcher)
	}
	router.Use(rejectUnmatchedAPIRequest())
	router.Use(serveSiteFavicon(assets.BuildFS))
	router.Use(serveSiteLogo(assets.BuildFS))
	router.Use(servePrecompressedWebAsset(assets.BuildFS))
	// The restricted page uses the real app shell, so its JS/CSS/fonts must load.
	staticAssets := static.Serve("/", frontendFS)
	router.Use(func(c *gin.Context) {
		if (strings.HasPrefix(c.Request.URL.Path, "/static/") || strings.HasPrefix(c.Request.URL.Path, "/assets/")) &&
			!strings.HasSuffix(strings.ToLower(c.Request.URL.Path), ".html") {
			staticAssets(c)
			return
		}
		c.Next()
	})
	var restrictedShell gin.HandlerFunc
	if bytes.Contains(assets.IndexPage, []byte("</head>")) {
		restrictedShell = func(c *gin.Context) {
			page := renderIndexPage(assets.IndexPage, c.Request.URL.Path)
			page = bytes.Replace(page, []byte("</head>"), []byte(`<meta name="web-region-restricted" content="true"></head>`), 1)
			c.Data(http.StatusForbidden, "text/html; charset=utf-8", page)
		}
	}
	router.Use(middleware.WebRegionRestriction(restrictedShell))
	router.Use(serveSiteDiscovery())
	router.Use(serveSiteIndex(assets.IndexPage))
	router.Use(static.Serve("/", frontendFS))
	router.NoRoute(func(c *gin.Context) {
		c.Set(middleware.RouteTagKey, "web")
		if ipRiskPagePath.MatchString(c.Request.URL.Path) && !middleware.IPRiskPageEnabled() {
			c.Header("Cache-Control", "no-store")
			c.AbortWithStatus(http.StatusNotFound)
			return
		}
		if strings.HasPrefix(c.Request.RequestURI, "/v1") || strings.HasPrefix(c.Request.RequestURI, "/api") || strings.HasPrefix(c.Request.RequestURI, "/assets") || strings.HasPrefix(c.Request.RequestURI, "/static/") || strings.HasPrefix(c.Request.URL.Path, "/uploads/") {
			controller.RelayNotFound(c)
			return
		}
		c.Header("Cache-Control", "no-cache")
		if system_setting.WebRegionRestrictionEnabled() {
			c.Header("Cache-Control", "private, no-store")
		}
		c.Data(http.StatusOK, "text/html; charset=utf-8", renderIndexPage(assets.IndexPage, c.Request.URL.Path))
	})
}

// Registered APIs and dynamic plugins have already had a chance to handle the
// request. Keep API typos out of the webpage policy and frontend redirect chain.
func rejectUnmatchedAPIRequest() gin.HandlerFunc {
	return func(c *gin.Context) {
		parts := strings.SplitN(strings.TrimPrefix(c.Request.URL.Path, "/"), "/", 3)
		api := false
		switch parts[0] {
		case "api", "v1", "v1beta", "pg", "mj":
			api = true
		}
		if len(parts) >= 2 && parts[1] == "mj" {
			api = true
		}
		if api {
			controller.RelayNotFound(c)
			c.Abort()
			return
		}
		c.Next()
	}
}

// Older relative image URLs can resolve beneath a localized page directory.
// Redirect only uploads; API and page routes retain their existing semantics.
func serveLocalizedUploadRedirect() gin.HandlerFunc {
	return func(c *gin.Context) {
		if c.Request.Method != http.MethodGet && c.Request.Method != http.MethodHead {
			c.Next()
			return
		}
		parts := strings.SplitN(strings.TrimPrefix(c.Request.URL.Path, "/"), "/", 2)
		if len(parts) != 2 {
			c.Next()
			return
		}
		switch strings.ToLower(parts[0]) {
		case "en", "zh", "zh-tw", "ru", "fr", "ja", "vi":
		default:
			c.Next()
			return
		}
		remainder := "/" + parts[1]
		index := strings.Index(remainder, "/uploads/")
		if index < 0 {
			c.Next()
			return
		}
		target := path.Clean(remainder[index:])
		if !strings.HasPrefix(target, "/uploads/") || strings.Contains(target, "\\") {
			c.AbortWithStatus(http.StatusNotFound)
			return
		}
		location := url.URL{Path: target, RawQuery: c.Request.URL.RawQuery}
		c.Redirect(http.StatusTemporaryRedirect, location.String())
		c.Abort()
	}
}

func serveSiteIndex(indexPage []byte) gin.HandlerFunc {
	return func(c *gin.Context) {
		switch strings.ToLower(strings.TrimSuffix(c.Request.URL.Path, "/")) {
		case "", "/en", "/zh", "/zh-tw", "/ru", "/fr", "/ja", "/vi":
		default:
			c.Next()
			return
		}
		if c.Request.Method != http.MethodGet && c.Request.Method != http.MethodHead {
			c.Next()
			return
		}

		c.Header("Cache-Control", "no-cache")
		if system_setting.WebRegionRestrictionEnabled() {
			c.Header("Cache-Control", "private, no-store")
		}
		page := renderIndexPage(indexPage, "/")
		common.OptionMapRWMutex.RLock()
		content := common.OptionMap["HomePageContent"]
		common.OptionMapRWMutex.RUnlock()
		if links := initialHomeLinks(content); links != "" {
			page = bytes.Replace(page, []byte("</body>"), []byte(links+"</body>"), 1)
		}
		c.Data(http.StatusOK, "text/html; charset=utf-8", page)
		c.Abort()
	}
}

// renderIndexPage injects the current server-side branding into the initial
// HTML response so crawlers and first-paint clients do not permanently see the
// build-time default title before JavaScript loads /api/status.
var siteTitleTag = regexp.MustCompile(`(?is)<title\b[^>]*>.*?</title>`)
var siteMetaTag = regexp.MustCompile(`(?is)<meta\b[^>]*>`)
var siteMetaName = regexp.MustCompile(`(?i)\b(?:name|property)\s*=\s*["'](?:title|description|keywords|og:title|og:description|twitter:title|twitter:description)["']`)

func renderIndexPage(indexPage []byte, pathname string) []byte {
	common.OptionMapRWMutex.RLock()
	name := strings.TrimSpace(common.SystemName)
	subtitle := strings.TrimSpace(common.SystemSubtitle)
	description := strings.TrimSpace(common.SeoDescription)
	if description == "" {
		description = strings.TrimSpace(common.SystemDescription)
	}
	keywords := strings.TrimSpace(common.SeoKeywords)
	common.OptionMapRWMutex.RUnlock()
	if name == "" {
		name = "New API"
	}
	if pathname == "/" && subtitle != "" {
		name += " - " + subtitle
	}
	if description == "" {
		description = "Unified AI API gateway and admin dashboard."
	}
	name = html.EscapeString(name)
	description = html.EscapeString(description)
	page := siteTitleTag.ReplaceAllFunc(indexPage, func([]byte) []byte {
		return []byte("<title>" + name + "</title>")
	})
	page = siteMetaTag.ReplaceAllFunc(page, func(tag []byte) []byte {
		if siteMetaName.Match(tag) {
			return nil
		}
		return tag
	})
	metadata := []byte(`<meta name="title" content="` + name + `" />` +
		`<meta name="description" content="` + description + `" />` +
		`<meta name="keywords" content="` + html.EscapeString(keywords) + `" />` +
		`<meta property="og:title" content="` + name + `" />` +
		`<meta property="og:description" content="` + description + `" />` +
		`<meta name="twitter:title" content="` + name + `" />` +
		`<meta name="twitter:description" content="` + description + `" />`)
	if bytes.Contains(page, []byte("</head>")) {
		page = bytes.Replace(page, []byte("</head>"), append(metadata, []byte("</head>")...), 1)
	} else {
		page = append(page, metadata...)
	}
	return page
}

func serveSiteFavicon(buildFS fs.FS) gin.HandlerFunc {
	return func(c *gin.Context) {
		if c.Request.URL.Path != "/favicon.ico" || (c.Request.Method != http.MethodGet && c.Request.Method != http.MethodHead) {
			c.Next()
			return
		}

		c.Header("Cache-Control", "no-store")
		for _, source := range []string{common.Favicon, common.Logo, "/logo.png"} {
			iconURL, err := url.Parse(strings.TrimSpace(source))
			if err != nil || source == "" {
				continue
			}
			if iconURL.Host != "" && (iconURL.Scheme == "" || iconURL.Scheme == "http" || iconURL.Scheme == "https") {
				c.Redirect(http.StatusTemporaryRedirect, iconURL.String())
				c.Abort()
				return
			}
			if iconURL.Scheme != "" || iconURL.Host != "" {
				continue
			}
			iconPath := path.Clean("/" + strings.TrimPrefix(iconURL.Path, "/"))
			if iconPath == "/" || iconPath == "/favicon.ico" {
				continue
			}
			var data []byte
			if strings.HasPrefix(iconPath, "/uploads/") {
				data, err = os.ReadFile(strings.TrimPrefix(iconPath, "/"))
			} else {
				data, err = fs.ReadFile(buildFS, "web/dist"+iconPath)
			}
			if err != nil {
				continue
			}
			c.Header("Content-Type", http.DetectContentType(data))
			c.Header("Content-Length", strconv.Itoa(len(data)))
			c.Status(http.StatusOK)
			if c.Request.Method != http.MethodHead {
				_, _ = c.Writer.Write(data)
			}
			c.Abort()
			return
		}
		c.AbortWithStatus(http.StatusNotFound)
	}
}

func serveSiteLogo(buildFS fs.FS) gin.HandlerFunc {
	return func(c *gin.Context) {
		if c.Request.URL.Path != "/logo.png" || (c.Request.Method != http.MethodGet && c.Request.Method != http.MethodHead) {
			c.Next()
			return
		}

		c.Header("Cache-Control", "no-store")
		for _, source := range []string{common.Logo, common.Favicon} {
			logoURL, err := url.Parse(strings.TrimSpace(source))
			if err != nil || source == "" {
				continue
			}
			if logoURL.Host != "" && (logoURL.Scheme == "" || logoURL.Scheme == "http" || logoURL.Scheme == "https") {
				c.Redirect(http.StatusTemporaryRedirect, logoURL.String())
				c.Abort()
				return
			}
			if logoURL.Scheme != "" || logoURL.Host != "" {
				continue
			}
			logoPath := path.Clean("/" + strings.TrimPrefix(logoURL.Path, "/"))
			if logoPath == "/" || logoPath == "/logo.png" {
				continue
			}
			var data []byte
			if strings.HasPrefix(logoPath, "/uploads/") {
				data, err = os.ReadFile(strings.TrimPrefix(logoPath, "/"))
			} else {
				data, err = fs.ReadFile(buildFS, "web/dist"+logoPath)
			}
			if err == nil {
				writeBrandAsset(c, data)
				return
			}
		}

		data, err := fs.ReadFile(buildFS, "web/dist/logo.png")
		if err != nil {
			c.AbortWithStatus(http.StatusNotFound)
			return
		}
		writeBrandAsset(c, data)
	}
}

func writeBrandAsset(c *gin.Context, data []byte) {
	c.Header("Content-Type", http.DetectContentType(data))
	c.Header("Content-Length", strconv.Itoa(len(data)))
	c.Status(http.StatusOK)
	if c.Request.Method != http.MethodHead {
		_, _ = c.Writer.Write(data)
	}
	c.Abort()
}

func servePrecompressedWebAsset(buildFS embed.FS) gin.HandlerFunc {
	return func(c *gin.Context) {
		if c.Request.Method != http.MethodGet && c.Request.Method != http.MethodHead {
			c.Next()
			return
		}

		requestPath := path.Clean("/" + strings.TrimPrefix(c.Request.URL.Path, "/"))
		if requestPath == "/" || !strings.HasPrefix(requestPath, "/static/") {
			c.Next()
			return
		}

		acceptEncoding := c.GetHeader("Accept-Encoding")
		encoding, suffix := "", ""
		if strings.Contains(acceptEncoding, "br") {
			encoding, suffix = "br", ".br"
		} else if strings.Contains(acceptEncoding, "gzip") {
			encoding, suffix = "gzip", ".gz"
		} else {
			c.Next()
			return
		}

		compressedPath := "web/dist" + requestPath + suffix
		data, err := buildFS.ReadFile(compressedPath)
		if err != nil {
			c.Next()
			return
		}

		contentType := mime.TypeByExtension(path.Ext(requestPath))
		if contentType == "" {
			contentType = http.DetectContentType(data)
		}
		c.Header("Content-Encoding", encoding)
		c.Header("Content-Length", strconv.Itoa(len(data)))
		c.Header("Content-Type", contentType)
		c.Header("Vary", "Accept-Encoding")
		c.Header("Cache-Control", "public, max-age=31536000, immutable")
		c.Status(http.StatusOK)
		if c.Request.Method != http.MethodHead {
			_, _ = c.Writer.Write(data)
		}
		c.Abort()
	}
}
