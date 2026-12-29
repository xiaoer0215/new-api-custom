package router

import (
	"encoding/xml"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestSiteDiscovery(t *testing.T) {
	previousOptions := common.OptionMap
	previousLegal := *system_setting.GetLegalSettings()
	t.Cleanup(func() {
		common.OptionMap = previousOptions
		*system_setting.GetLegalSettings() = previousLegal
	})
	common.OptionMap = map[string]string{
		"ServerAddress":                        "https://site.example/",
		"HeaderNavModules":                     `{"pricing":{"enabled":true,"requireAuth":true},"rankings":false}`,
		"About":                                "About our service",
		system_setting.SitemapEnabledOptionKey: "true",
	}
	*system_setting.GetLegalSettings() = system_setting.LegalSettings{UserAgreement: "Terms"}
	router := gin.New()
	router.Use(middleware.Cache(), serveSiteDiscovery())
	router.NoRoute(func(c *gin.Context) { c.String(200, "SPA fallback") })
	request := func(method, path string) *httptest.ResponseRecorder {
		response := httptest.NewRecorder()
		req := httptest.NewRequest(method, "http://internal.example"+path, nil)
		req.Header.Set("X-Forwarded-Proto", "https")
		router.ServeHTTP(response, req)
		return response
	}
	for _, path := range []string{"/sitemap.php", "/sitemap.xml"} {
		response := request("GET", path)
		require.Equal(t, http.StatusOK, response.Code)
		assert.Equal(t, "application/xml; charset=utf-8", response.Header().Get("Content-Type"))
		assert.Equal(t, "no-cache", response.Header().Get("Cache-Control"))
		var document sitemapDocument
		require.NoError(t, xml.Unmarshal(response.Body.Bytes(), &document))
		assert.Equal(t, "http://www.sitemaps.org/schemas/sitemap/0.9", document.XMLName.Space)
		locations := []string{}
		for _, entry := range document.URLs {
			locations = append(locations, entry.Location)
		}
		assert.Equal(t, []string{"https://site.example/", "https://site.example/about", "https://site.example/user-agreement", "https://site.example/status-board", "https://site.example/status-board/history"}, locations)
	}
	robots := request("GET", "/robots.txt")
	assert.Contains(t, robots.Body.String(), "Sitemap: https://site.example/sitemap.xml\n")
	assert.Equal(t, "text/plain; charset=utf-8", robots.Header().Get("Content-Type"))
	for _, path := range []string{"/sitemap.php", "/sitemap.xml", "/robots.txt"} {
		head := request("HEAD", path)
		assert.Equal(t, http.StatusOK, head.Code)
		assert.Empty(t, head.Body.String())
		assert.Equal(t, http.StatusMethodNotAllowed, request("POST", path).Code)
	}
	assert.Equal(t, "SPA fallback", request("GET", "/about").Body.String())

	// Changes become visible without rebuilding or restarting the server.
	common.OptionMap["HeaderNavModules"] = `{"pricing":true,"rankings":{"enabled":"1","requireAuth":"false"},"about":false}`
	common.OptionMap["ServerAddress"] = ""
	response := request("GET", "/sitemap.xml")
	assert.Contains(t, response.Body.String(), "https://internal.example/pricing")
	assert.Contains(t, response.Body.String(), "https://internal.example/rankings")
	assert.NotContains(t, response.Body.String(), "/about")
	assert.NotContains(t, response.Body.String(), "/admin")
	assert.Contains(t, request("GET", "/robots.txt").Body.String(), "Sitemap: https://internal.example/sitemap.xml\n")
	for _, address := range []string{"http://localhost:3000", "http://127.0.0.1:30001", "http://[::1]:3000", "not a URL"} {
		common.OptionMap["ServerAddress"] = address
		assert.Contains(t, request("GET", "/sitemap.xml").Body.String(), "https://internal.example/pricing")
	}
}

func TestSiteDiscoverySitemapDisabledByDefault(t *testing.T) {
	previousOptions := common.OptionMap
	t.Cleanup(func() { common.OptionMap = previousOptions })
	common.OptionMap = map[string]string{"ServerAddress": "https://site.example/"}
	router := gin.New()
	router.Use(serveSiteDiscovery())
	request := func(method, path string) *httptest.ResponseRecorder {
		response := httptest.NewRecorder()
		router.ServeHTTP(response, httptest.NewRequest(method, "https://site.example"+path, nil))
		return response
	}

	assert.Equal(t, http.StatusNotFound, request("GET", "/sitemap.xml").Code)
	assert.Equal(t, http.StatusNotFound, request("HEAD", "/sitemap.php").Code)
	assert.NotContains(t, request("GET", "/robots.txt").Body.String(), "Sitemap:")

	common.OptionMap[system_setting.SitemapEnabledOptionKey] = "true"
	assert.Equal(t, http.StatusOK, request("GET", "/sitemap.xml").Code)
	assert.Contains(t, request("GET", "/robots.txt").Body.String(), "Sitemap: https://site.example/sitemap.xml")
	common.OptionMap[system_setting.SitemapEnabledOptionKey] = "false"
	assert.Equal(t, http.StatusNotFound, request("GET", "/sitemap.xml").Code)
	assert.NotContains(t, request("GET", "/robots.txt").Body.String(), "Sitemap:")
}
