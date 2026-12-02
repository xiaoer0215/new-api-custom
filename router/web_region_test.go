package router

import (
	"net/http"
	"net/http/httptest"
	"os"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestWebRegionRestriction(t *testing.T) {
	t.Setenv("TRUSTED_PROXIES", "127.0.0.1,::1")
	t.Chdir(t.TempDir())
	require.NoError(t, os.Mkdir("uploads", 0700))
	require.NoError(t, os.WriteFile("uploads/result.txt", []byte("artifact"), 0600))
	common.OptionMapRWMutex.Lock()
	previous := common.OptionMap
	common.OptionMap = map[string]string{
		system_setting.WebRegionRestrictionOptionKey: "true",
		system_setting.WebRegionCountriesOptionKey:   "CN",
	}
	common.OptionMapRWMutex.Unlock()
	t.Cleanup(func() {
		common.OptionMapRWMutex.Lock()
		common.OptionMap = previous
		common.OptionMapRWMutex.Unlock()
	})
	engine := gin.New()
	for _, route := range []string{"/v1/chat/completions", "/v1beta/models/test:generateContent", "/mj/submit/imagine", "/api/payment/notify", "/api/user/self"} {
		engine.Any(route, func(c *gin.Context) { c.String(200, "api") })
	}
	SetWebRouter(engine, WebAssets{IndexPage: []byte("dashboard")}, func(c *gin.Context) {
		if c.Request.URL.Path == "/vendor/plugin" {
			c.String(200, "plugin")
			c.Abort()
			return
		}
		c.Next()
	})
	for _, tc := range []struct {
		name, target, country, peer, body string
		status                            int
	}{
		{"mainland homepage", "/", "CN", "127.0.0.1:80", "当前地区暂不可访问", 403},
		{"mainland localized page", "/zh/sign-in?redirect=/dashboard", "CN", "127.0.0.1:80", "当前地区暂不可访问", 403},
		{"mainland console", "/dashboard/overview", "CN", "127.0.0.1:80", "当前地区暂不可访问", 403},
		{"missing country", "/", "", "127.0.0.1:80", "当前地区暂不可访问", 403},
		{"unknown country", "/", "XX", "127.0.0.1:80", "当前地区暂不可访问", 403},
		{"invalid country", "/", "ZZ", "127.0.0.1:80", "当前地区暂不可访问", 403},
		{"tor country", "/", "T1", "127.0.0.1:80", "当前地区暂不可访问", 403},
		{"multiple countries", "/", "US,CN", "127.0.0.1:80", "当前地区暂不可访问", 403},
		{"public peer spoof", "/", "US", "8.8.8.8:80", "当前地区暂不可访问", 403},
		{"overseas homepage", "/", "US", "127.0.0.1:80", "dashboard", 200},
		{"overseas console", "/dashboard/overview", "JP", "127.0.0.1:80", "dashboard", 200},
		{"hong kong IPv6 proxy", "/", "HK", "[::1]:80", "dashboard", 200},
		{"taiwan", "/", "TW", "127.0.0.1:80", "dashboard", 200},
		{"model API", "/v1/chat/completions", "CN", "127.0.0.1:80", "api", 200},
		{"missing model API", "/v1/not-a-route", "CN", "127.0.0.1:80", "invalid_request_error", 404},
		{"missing console API", "/api/not-a-route", "", "8.8.8.8:80", "invalid_request_error", 404},
		{"missing gemini API", "/v1beta/not-a-route", "CN", "127.0.0.1:80", "invalid_request_error", 404},
		{"missing playground API", "/pg/not-a-route", "CN", "127.0.0.1:80", "invalid_request_error", 404},
		{"missing drawing API", "/fast/mj/not-a-route", "CN", "127.0.0.1:80", "invalid_request_error", 404},
		{"API namespace root", "/api", "CN", "127.0.0.1:80", "invalid_request_error", 404},
		{"API-like page stays restricted", "/api-guide", "CN", "127.0.0.1:80", "当前地区暂不可访问", 403},
		{"gemini API", "/v1beta/models/test:generateContent", "CN", "127.0.0.1:80", "api", 200},
		{"drawing API without country", "/mj/submit/imagine", "", "8.8.8.8:80", "api", 200},
		{"payment callback", "/api/payment/notify", "CN", "127.0.0.1:80", "api", 200},
		{"console API", "/api/user/self", "CN", "127.0.0.1:80", "api", 200},
		{"dynamic plugin", "/vendor/plugin", "CN", "127.0.0.1:80", "plugin", 200},
		{"generated artifact", "/uploads/result.txt", "CN", "127.0.0.1:80", "artifact", 200},
	} {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, tc.target, nil)
			req.RemoteAddr = tc.peer
			req.Header.Set("CF-IPCountry", tc.country)
			response := httptest.NewRecorder()
			engine.ServeHTTP(response, req)
			assert.Equal(t, tc.status, response.Code)
			assert.Contains(t, response.Body.String(), tc.body)
			if tc.status == 403 || tc.body == "dashboard" {
				assert.Contains(t, response.Header().Get("Cache-Control"), "no-store")
				assert.Contains(t, response.Header().Values("Vary"), "CF-IPCountry")
			}
		})
	}
	request := httptest.NewRequest(http.MethodHead, "/zh/sign-in", nil)
	request.RemoteAddr = "127.0.0.1:80"
	request.Header.Set("CF-IPCountry", "CN")
	head := httptest.NewRecorder()
	engine.ServeHTTP(head, request)
	assert.Equal(t, http.StatusForbidden, head.Code)
	assert.Empty(t, head.Body.String())
	shell := gin.New()
	SetWebRouter(shell, WebAssets{IndexPage: []byte(`<html><head><title>New API</title></head><body><div id="root"></div><script src="/static/app.js"></script></body></html>`)}, nil)
	shellRequest := httptest.NewRequest(http.MethodGet, "/pricing", nil)
	shellRequest.RemoteAddr = "127.0.0.1:80"
	shellRequest.Header.Set("CF-IPCountry", "CN")
	shellResponse := httptest.NewRecorder()
	shell.ServeHTTP(shellResponse, shellRequest)
	assert.Equal(t, http.StatusForbidden, shellResponse.Code)
	assert.Contains(t, shellResponse.Body.String(), `<meta name="web-region-restricted" content="true">`)
	assert.Contains(t, shellResponse.Body.String(), `<div id="root">`)
	assert.Contains(t, shellResponse.Body.String(), `/static/app.js`)
	assert.NotContains(t, shellResponse.Body.String(), `模型 API`)
	common.OptionMapRWMutex.Lock()
	common.OptionMap[system_setting.WebRegionCountriesOptionKey] = "JP,US"
	common.OptionMapRWMutex.Unlock()
	for country, expected := range map[string]int{"CN": 200, "JP": 403, "US": 403, "HK": 200} {
		req := httptest.NewRequest(http.MethodGet, "/", nil)
		req.RemoteAddr = "127.0.0.1:80"
		req.Header.Set("CF-IPCountry", country)
		recorder := httptest.NewRecorder()
		engine.ServeHTTP(recorder, req)
		assert.Equal(t, expected, recorder.Code, country)
		assert.NotContains(t, recorder.Body.String(), "中国大陆")
		assert.NotContains(t, recorder.Body.String(), "mainland China")
	}
	common.OptionMapRWMutex.Lock()
	common.OptionMap[system_setting.WebRegionCountriesOptionKey] = ""
	common.OptionMapRWMutex.Unlock()
	request = httptest.NewRequest(http.MethodGet, "/", nil)
	request.RemoteAddr = "127.0.0.1:80"
	request.Header.Set("CF-IPCountry", "CN")
	emptyList := httptest.NewRecorder()
	engine.ServeHTTP(emptyList, request)
	assert.Equal(t, http.StatusOK, emptyList.Code, "an empty list does not implicitly restrict CN")
	common.OptionMapRWMutex.Lock()
	common.OptionMap[system_setting.WebRegionRestrictionOptionKey] = "false"
	common.OptionMapRWMutex.Unlock()
	response := httptest.NewRecorder()
	engine.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/", nil))
	assert.Equal(t, 200, response.Code, "disabling takes effect without restarting the router")
	assert.Contains(t, response.Body.String(), "dashboard")
}
