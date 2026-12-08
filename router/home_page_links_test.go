package router

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestCustomHTMLLinksInInitialHomeResponse(t *testing.T) {
	common.OptionMapRWMutex.Lock()
	previous := common.OptionMap
	common.OptionMap = map[string]string{"HomePageContent": `
		<footer>
			<a href="https://lmspeed.net/provider/yusr-ai" rel="noopener"><img alt="LMSpeed"></a>
			<a href="https://lmspeed.net/provider/yusr-ai">Duplicate badge</a>
			<a href="https://example.com/docs">Docs</a>
		</footer>
		<script>const sample = '<a href="https://lmspeed.net/in-script">';</script>`}
	common.OptionMapRWMutex.Unlock()
	t.Cleanup(func() {
		common.OptionMapRWMutex.Lock()
		common.OptionMap = previous
		common.OptionMapRWMutex.Unlock()
	})
	engine := gin.New()
	engine.Use(serveSiteIndex([]byte(`<html><head></head><body><div id="root"></div></body></html>`)))
	for _, pathname := range []string{"/", "/zh", "/zh/", "/zh-TW"} {
		t.Run(pathname, func(t *testing.T) {
			w := httptest.NewRecorder()
			engine.ServeHTTP(w, httptest.NewRequest(http.MethodGet, pathname, nil))
			require.Equal(t, http.StatusOK, w.Code)
			page := w.Body.String()
			assert.Contains(t, page, `<div id="root"></div><div id="initial-home-links" class="home-partner-links-initial" aria-hidden="true"><a href="https://lmspeed.net/provider/yusr-ai" rel="noopener">LMSpeed</a>`)
			assert.Contains(t, page, `<noscript><a href="https://example.com/docs">example.com</a>`)
			assert.NotContains(t, page, "in-script")
			assert.Equal(t, 1, strings.Count(page, "https://lmspeed.net/provider/yusr-ai"))
		})
	}

	t.Run("localized subpage", func(t *testing.T) {
		engine.NoRoute(func(c *gin.Context) { c.String(http.StatusOK, "subpage") })
		w := httptest.NewRecorder()
		engine.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/zh/pricing", nil))
		require.Equal(t, http.StatusOK, w.Code)
		assert.Equal(t, "subpage", w.Body.String())
	})
}
