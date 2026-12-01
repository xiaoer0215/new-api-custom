package router

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/QuantumNous/new-api/common"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestRenderIndexPageUsesConfiguredSystemName(t *testing.T) {
	previousSystemName := common.SystemName
	t.Cleanup(func() { common.SystemName = previousSystemName })
	common.SystemName = `UoCode & <Cloud>`

	page := string(renderIndexPage([]byte(`<title>New API</title><meta name="title" content="New API" />`), "/"))
	assert.Contains(t, page, `<title>UoCode &amp; &lt;Cloud&gt;</title>`)
	assert.Contains(t, page, `<meta name="title" content="UoCode &amp; &lt;Cloud&gt;" />`)
	assert.False(t, strings.Contains(page, `<title>New API</title>`))
}

func TestSiteFavicon(t *testing.T) {
	previousFavicon, previousLogo := common.Favicon, common.Logo
	t.Cleanup(func() { common.Favicon, common.Logo = previousFavicon, previousLogo })
	t.Chdir(t.TempDir())
	require.NoError(t, os.MkdirAll(filepath.Join("uploads", "favicon"), 0755))
	require.NoError(t, os.WriteFile(filepath.Join("uploads", "favicon", "favicon.png"), []byte("uploaded-icon"), 0644))
	assets := fstest.MapFS{
		"web/dist/logo.png":        {Data: []byte("default-emblem")},
		"web/dist/custom-logo.png": {Data: []byte("custom-logo")},
		"web/dist/favicon.ico":     {Data: []byte("old-icon")},
	}

	for _, test := range []struct {
		name, favicon, logo, method, target, body, location string
		status                                              int
	}{
		{name: "uploaded icon overrides old embedded favicon", favicon: "/uploads/favicon/favicon.png?v=2", logo: "/custom-logo.png", method: "GET", target: "/favicon.ico?v=2", body: "uploaded-icon", status: 200},
		{name: "blank icon falls back to configured logo", favicon: "  ", logo: " /custom-logo.png ", method: "GET", target: "/favicon.ico", body: "custom-logo", status: 200},
		{name: "missing upload falls back to default emblem", favicon: "/uploads/favicon/missing.png", method: "GET", target: "/favicon.ico", body: "default-emblem", status: 200},
		{name: "self reference does not loop", favicon: "/favicon.ico?v=3", method: "GET", target: "/favicon.ico", body: "default-emblem", status: 200},
		{name: "external icon redirects without fetching on server", favicon: "https://cdn.example.test/icon.ico?v=4", method: "GET", target: "/favicon.ico", location: "https://cdn.example.test/icon.ico?v=4", status: 307},
		{name: "head has no response body", favicon: "/uploads/favicon/favicon.png", method: "HEAD", target: "/favicon.ico", status: 200},
	} {
		t.Run(test.name, func(t *testing.T) {
			common.Favicon, common.Logo = test.favicon, test.logo
			router := gin.New()
			router.Use(serveSiteFavicon(assets))
			router.NoRoute(func(c *gin.Context) { c.String(404, "not found") })
			response := httptest.NewRecorder()
			router.ServeHTTP(response, httptest.NewRequest(test.method, test.target, nil))
			assert.Equal(t, test.status, response.Code)
			assert.Equal(t, "no-store", response.Header().Get("Cache-Control"))
			assert.Equal(t, test.location, response.Header().Get("Location"))
			if test.status == http.StatusOK {
				assert.Equal(t, test.body, response.Body.String())
			}
			if test.method == http.MethodHead {
				assert.Equal(t, "13", response.Header().Get("Content-Length"))
			}
		})
	}
}

func TestSiteLogo(t *testing.T) {
	previousFavicon, previousLogo := common.Favicon, common.Logo
	t.Cleanup(func() { common.Favicon, common.Logo = previousFavicon, previousLogo })
	t.Chdir(t.TempDir())
	require.NoError(t, os.MkdirAll(filepath.Join("uploads", "logo"), 0755))
	require.NoError(t, os.WriteFile(filepath.Join("uploads", "logo", "brand.png"), []byte("uploaded-logo"), 0644))
	assets := fstest.MapFS{
		"web/dist/logo.png":        {Data: []byte("default-logo")},
		"web/dist/custom-icon.png": {Data: []byte("custom-icon")},
	}

	for _, test := range []struct {
		name, favicon, logo, method, body, location, contentLength string
		status                                                     int
	}{
		{name: "uploaded logo overrides embedded logo", logo: "/uploads/logo/brand.png?v=2", method: "GET", body: "uploaded-logo", status: 200},
		{name: "blank logo falls back to configured favicon", favicon: "/custom-icon.png", logo: "  ", method: "GET", body: "custom-icon", status: 200},
		{name: "missing upload falls back to embedded logo", logo: "/uploads/logo/missing.png", method: "GET", body: "default-logo", status: 200},
		{name: "self reference does not loop", logo: "/logo.png?v=3", method: "GET", body: "default-logo", status: 200},
		{name: "external logo redirects without fetching on server", logo: "https://cdn.example.test/logo.png?v=4", method: "GET", location: "https://cdn.example.test/logo.png?v=4", status: 307},
		{name: "head has no response body", logo: "/uploads/logo/brand.png", method: "HEAD", contentLength: "13", status: 200},
	} {
		t.Run(test.name, func(t *testing.T) {
			common.Favicon, common.Logo = test.favicon, test.logo
			router := gin.New()
			router.Use(serveSiteLogo(assets))
			router.NoRoute(func(c *gin.Context) { c.String(404, "not found") })
			response := httptest.NewRecorder()
			router.ServeHTTP(response, httptest.NewRequest(test.method, "/logo.png", nil))
			assert.Equal(t, test.status, response.Code)
			assert.Equal(t, "no-store", response.Header().Get("Cache-Control"))
			assert.Equal(t, test.location, response.Header().Get("Location"))
			if test.status == http.StatusOK && test.method != http.MethodHead {
				assert.Equal(t, test.body, response.Body.String())
			}
			if test.method == http.MethodHead {
				assert.Empty(t, response.Body.String())
				assert.Equal(t, test.contentLength, response.Header().Get("Content-Length"))
			}
		})
	}
}
