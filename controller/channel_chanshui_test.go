package controller

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestChanshuiFingerprintDecisionMatchesSub2APIPolicy(t *testing.T) {
	for _, tc := range []struct {
		report, expected, detected, reason string
	}{
		{`{"status":"done","verdict":{"fingerprint":{"top_model":" MODEL-A "}}}`, "passed", "MODEL-A", "fingerprint_match"},
		{`{"status":"partial","verdict":{"fingerprint":{"top_model":"model-b"}},"probes":[{"id":"iq","status":"failed"}]}`, "degraded", "model-b", "fingerprint_mismatch"},
		{`{"status":"done","verdict":{"fingerprint":{"top_model":"model-b"}},"probes":[{"id":"fingerprint","status":"failed"}]}`, "unknown", "", "fingerprint_probe_incomplete"},
		{`{"status":"done","verdict":{"total":{"score":0}}}`, "unknown", "", "fingerprint_evidence_missing"},
		{`{"status":"running","verdict":{"fingerprint":{"top_model":"model-b"}}}`, "unknown", "", "audit_result_invalid"},
		{`{"status":"partial","verdict":{"fingerprint":{"top_model":"model-a"}},"probes":[{"id":"fingerprint","status":"skipped"}]}`, "passed", "model-a", "fingerprint_match"},
	} {
		var report chanshuiReport
		require.NoError(t, common.UnmarshalJsonStr(tc.report, &report))
		status, detected, reason := report.decision("model-a", chanshuiPolicy{})
		assert.Equal(t, tc.expected, status)
		assert.Equal(t, tc.detected, detected)
		assert.Equal(t, tc.reason, reason)
	}
}

func TestValidChanshuiUpstream(t *testing.T) {
	for _, base := range []string{
		"https://www.mentoe.com/v1",
		"https://upstream.example.com/v1",
		"https://8.8.8.8/v1",
		"https://[2606:4700:4700::1111]/v1",
	} {
		assert.True(t, validChanshuiUpstream(base), base)
	}
	for _, base := range []string{
		"http://upstream.example.com",
		"https://user:pass@upstream.example.com",
		"https://upstream.example.com?",
		"https://upstream.example.com/#fragment",
		"https://127.0.0.1/v1",
		"https://10.0.0.2/v1",
		"https://localhost/v1",
		"https://api.internal/v1",
		"https://single-label/v1",
		"https://bad..example.com/v1",
		"https://upstream.example.com:65536/v1",
	} {
		assert.False(t, validChanshuiUpstream(base), base)
	}
}

func TestChanshuiManualConsentAndPoll(t *testing.T) {
	oldDB, oldLog, oldClient := model.DB, model.LOG_DB, chanshuiClient
	t.Cleanup(func() { model.DB, model.LOG_DB, chanshuiClient = oldDB, oldLog, oldClient })
	db := openTokenControllerTestDB(t)
	require.NoError(t, db.AutoMigrate(&model.Channel{}, &model.AuditLog{}, &model.ChannelChanshuiAudit{}, &model.ChannelChanshuiClock{}))
	base := "https://www.mentoe.com/v1"
	channel := model.Channel{Id: 13, Type: constant.ChannelTypeOpenAI, Key: "test-only", BaseURL: &base, Models: "model-a"}
	require.NoError(t, db.Create(&channel).Error)
	postCount := 0
	chanshuiClient = &http.Client{Transport: emailHTTPTransport(func(r *http.Request) (*http.Response, error) {
		var content string
		code := 200
		if r.Method == http.MethodPost {
			postCount++
			require.Equal(t, chanshuiEndpoint, r.URL.String())
			var payload map[string]any
			require.NoError(t, common.DecodeJson(r.Body, &payload))
			assert.Equal(t, channel.Key, payload["api_key"])
			assert.Equal(t, base, payload["base_url"])
			assert.Equal(t, []any{"fingerprint"}, payload["sections"])
			assert.Equal(t, "auto", payload["protocol"])
			assert.Equal(t, float64(360), payload["timeout"])
			code = 202
			content = fmt.Sprintf(`{"id":"first","poll_url":"/api/v1/audits/first","status":"queued","expires_at":%d}`, time.Now().Add(time.Hour).Unix())
		} else {
			require.Equal(t, chanshuiEndpoint+"/first", r.URL.String())
			content = `{"id":"first","status":"done","verdict":{"fingerprint":{"top_model":"other"}}}`
		}
		return &http.Response{StatusCode: code, Body: io.NopCloser(strings.NewReader(content)), Header: http.Header{}}, nil
	})}
	engine := gin.New()
	engine.POST("/audit/:id", StartChanshuiAudit)
	engine.GET("/results", ChanshuiAuditResults)
	submit := func(confirmed bool, id string) *httptest.ResponseRecorder {
		body := fmt.Sprintf(`{"model":"model-a","confirmed":%t,"request_id":"00000000-0000-4000-8000-%s"}`, confirmed, id)
		w := httptest.NewRecorder()
		engine.ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/audit/13", strings.NewReader(body)))
		return w
	}
	assert.Equal(t, 400, submit(false, "000000000001").Code)
	require.Zero(t, postCount)
	require.Equal(t, 200, submit(true, "000000000001").Code)
	require.Equal(t, 200, submit(true, "000000000001").Code)
	require.Equal(t, 409, submit(true, "000000000002").Code)
	require.Equal(t, 1, postCount)
	var audit model.ChannelChanshuiAudit
	require.NoError(t, db.First(&audit).Error)
	require.Equal(t, "running", audit.Status)
	assert.Empty(t, audit.DetectedModel)
	pollChanshuiAudit(audit, audit.NextPoll)
	require.NoError(t, db.First(&audit, audit.ID).Error)
	require.Equal(t, "other", audit.DetectedModel)
	require.Equal(t, "degraded", audit.Status)
	w := httptest.NewRecorder()
	engine.ServeHTTP(w, httptest.NewRequest("GET", "/results?channels=13", nil))
	require.Equal(t, 200, w.Code)
	assert.Contains(t, w.Body.String(), `"status":"degraded"`)
	assert.NotContains(t, w.Body.String(), channel.Key)
	require.Equal(t, 429, submit(true, "000000000002").Code)
	require.NoError(t, db.Model(&model.ChannelChanshuiClock{}).Where("id = ?", 1).Update("next_start", 0).Error)
	require.Equal(t, 200, submit(true, "000000000002").Code)
	assert.Equal(t, 2, postCount)
}

func TestChanshuiConfigRoundTrip(t *testing.T) {
	oldDB, oldLog := model.DB, model.LOG_DB
	t.Cleanup(func() { model.DB, model.LOG_DB = oldDB, oldLog })
	db := openTokenControllerTestDB(t)
	require.NoError(t, db.AutoMigrate(&model.Channel{}, &model.ChannelChanshuiConfig{}))
	require.NoError(t, db.Create(&model.Channel{Id: 17, Models: "one,two"}).Error)
	engine := gin.New()
	engine.PUT("/config/:id", ChanshuiConfiguration)
	engine.GET("/config/:id", ChanshuiConfiguration)
	call := func(method, body string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		engine.ServeHTTP(w, httptest.NewRequest(method, "/config/17", strings.NewReader(body)))
		return w
	}
	assert.Contains(t, call("GET", "").Body.String(), `"data":null`)
	for _, name := range []string{"one", "two"} {
		require.Equal(t, 200, call("PUT", fmt.Sprintf(`{"model":%q,"policy":{"protocol":"chat","timeout":45}}`, name)).Code)
	}
	assert.Equal(t, 400, call("PUT", `{"model":"other"}`).Code)
	res := call("GET", "")
	require.Equal(t, 200, res.Code)
	assert.Contains(t, res.Body.String(), `"model":"two"`)
	assert.Contains(t, res.Body.String(), `"protocol":"chat"`)
	assert.Contains(t, res.Body.String(), `"timeout":45`)
}
