package controller

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gorilla/websocket"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestDispatchHTTPMigratesAfterSuccess(t *testing.T) {
	t.Setenv("TEST_RESPONSES_SQL_DSN", "")
	t.Setenv("TEST_RESPONSES_LOG_SQL_DSN", "")
	f := newResponsesWSBillingTest(t, `tier("request", fixed(0.002))`, func(*websocket.Conn, *http.Request) {})
	// Use the process-local affinity store and the fixture's in-memory SQLite.
	common.RedisEnabled = false
	require.NoError(t, model.DB.Model(f.token).Update("remain_quota", 10000).Error)
	monitor := operation_setting.GetChannelMonitorSetting()
	originalMonitor, previousRetries := *monitor, common.RetryTimes
	common.RetryTimes = 1
	monitor.DynamicPriorityEnabled = true
	model.ResetChannelDynamicPriorityCache()
	t.Cleanup(func() {
		common.RetryTimes = previousRetries
		*monitor = originalMonitor
		model.ResetChannelDynamicPriorityCache()
	})
	test := &responsesHTTPDispatchTest{gateway: f}
	var failPrimary, failStandby atomic.Bool
	upstream := func(id string, calls *atomic.Int32, fail *atomic.Bool) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			calls.Add(1)
			w.Header().Set("Content-Type", "application/json")
			if fail.Load() {
				w.WriteHeader(http.StatusBadGateway)
				_, _ = io.WriteString(w, `{"error":{"type":"server_error","code":"server_error","message":"upstream unavailable"}}`)
				return
			}
			_, _ = fmt.Fprintf(w, `{"id":"%s","status":"completed","output":[{"type":"message","role":"assistant","content":[{"type":"output_text","text":"ok"}]}],"usage":{"input_tokens":1,"output_tokens":1,"total_tokens":2}}`, id)
		}
	}
	f.httpUpstream = upstream("resp_first", &test.firstCalls, &failPrimary)
	peer := httptest.NewServer(upstream("resp_second", &test.secondCalls, &failStandby))
	t.Cleanup(peer.Close)
	const body = `{"model":"ws-billing","input":"hello","metadata":{"session_id":"conversation-1"}}`
	require.Contains(t, test.post(t, body, http.StatusOK), "resp_first")
	standby := *f.channel
	standby.Id, standby.Name, standby.BaseURL = 0, "dispatch-standby", &peer.URL
	require.NoError(t, model.DB.Create(&standby).Error)
	require.NoError(t, standby.AddAbilities(model.DB))
	failPrimary.Store(true)
	require.Contains(t, test.post(t, body, http.StatusOK), "resp_second")
	require.Equal(t, int32(2), test.firstCalls.Load())
	require.Equal(t, int32(1), test.secondCalls.Load())

	failPrimary.Store(false)
	require.Contains(t, test.post(t, body, http.StatusOK), "resp_second")
	assert.Equal(t, int32(2), test.firstCalls.Load(), "a healthy migrated session must not switch back")
	assert.Equal(t, int32(2), test.secondCalls.Load())

	common.RetryTimes = 0
	failStandby.Store(true)
	test.post(t, body, http.StatusBadGateway)
	require.Equal(t, int32(2), test.firstCalls.Load(), "retry budget of zero forbids replay")
	require.Contains(t, test.post(t, body, http.StatusOK), "resp_first")
	assert.Equal(t, int32(3), test.firstCalls.Load())
	assert.Equal(t, int32(3), test.secondCalls.Load())
}
