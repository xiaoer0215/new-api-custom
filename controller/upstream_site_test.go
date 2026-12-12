package controller

import (
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestIndependentUpstreamSite(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "sites.db")), &gorm.Config{})
	require.NoError(t, err)
	conn, err := db.DB()
	require.NoError(t, err)
	old := model.DB
	model.DB = db
	t.Cleanup(func() { model.DB = old; _ = conn.Close() })
	require.NoError(t, db.AutoMigrate(&model.UpstreamSite{}, &model.UpstreamLogin{}, &model.UpstreamNews{}, &model.UpstreamSitePreferences{}))
	t.Setenv("UPSTREAM_DOT_HOST", "example.org")
	t.Setenv("UPSTREAM_DOT_SERVER", "1.1.1.1")
	router := gin.New()
	owner := 1
	router.Use(func(c *gin.Context) { c.Set("id", owner) })
	router.POST("/sites", CreateUpstreamSite)
	router.GET("/sites", ListUpstreamSites)
	router.GET("/preferences", ListUpstreamSitePreferences)
	router.POST("/:id/:operation", ManageUpstreamSite)
	request := func(method, path, body string, want int) string {
		w := httptest.NewRecorder()
		r := httptest.NewRequest(method, path, strings.NewReader(body))
		r.Header.Set("Content-Type", "application/json")
		router.ServeHTTP(w, r)
		require.Equal(t, want, w.Code, w.Body.String())
		return w.Body.String()
	}
	const create = `{"name":"Test site","kind":"newapi","origin":"https://example.org/"}`
	const remove = `{"origin":"https://example.org","confirmed":true}`
	request(http.MethodPost, "/sites", `{"kind":"newapi","origin":"http://example.org"}`, 400)
	request(http.MethodPost, "/sites", create, 200)
	request(http.MethodPost, "/sites", create, 409)
	assert.Contains(t, request(http.MethodGet, "/sites", "", 200), "Test site")
	request(http.MethodPost, "/-1/preferences", `{"origin":"https://example.org","preferences":{"turnstile":true,"sync_announcements":false,"tags":"main, backup,main","notes":"billing"}}`, 200)
	prefs := request(http.MethodGet, "/preferences", "", 200)
	assert.Contains(t, prefs, `"tags":"main,backup"`)
	assert.Contains(t, prefs, `"sync_announcements":false`)
	assert.Contains(t, prefs, `"turnstile":true`)
	owner = 2
	assert.NotContains(t, request(http.MethodGet, "/preferences", "", 200), "billing")
	assert.NotContains(t, request(http.MethodGet, "/sites", "", 200), "Test site")
	request(http.MethodPost, "/-1/delete-site", remove, 404)
	owner = 1
	request(http.MethodPost, "/-1/delete-site", remove, 200)
	assert.NotContains(t, request(http.MethodGet, "/preferences", "", 200), "billing")
	assert.NotContains(t, request(http.MethodGet, "/sites", "", 200), "Test site")
}
