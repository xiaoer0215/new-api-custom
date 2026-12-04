package router

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestCustomHTMLLinksInInitialHomeResponse(t *testing.T) {
	common.OptionMapRWMutex.Lock()
	previous := common.OptionMap
	common.OptionMap = map[string]string{"HomePageContent": `<footer><a href="https://lmspeed.net/provider/example" target="_blank">LMSpeed</a></footer><script>const sample = '<a href="https://example.com/in-script">';</script>`}
	common.OptionMapRWMutex.Unlock()
	t.Cleanup(func() {
		common.OptionMapRWMutex.Lock()
		common.OptionMap = previous
		common.OptionMapRWMutex.Unlock()
	})
	engine := gin.New()
	engine.Use(serveSiteIndex([]byte(`<html><head></head><body><div id="root"></div></body></html>`)))
	w := httptest.NewRecorder()
	engine.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/", nil))
	require.Equal(t, http.StatusOK, w.Code)
	assert.Contains(t, w.Body.String(), `<div id="root"></div><div id="initial-home-links" class="sr-only focus-within:not-sr-only"><a href="https://lmspeed.net/provider/example">`)
	assert.NotContains(t, w.Body.String(), "in-script")
}
