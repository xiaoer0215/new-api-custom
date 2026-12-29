package controller

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gorilla/websocket"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestDispatchWebSocketAdmissionPerMessage(t *testing.T) {
	t.Setenv("TEST_RESPONSES_SQL_DSN", "")
	t.Setenv("TEST_RESPONSES_LOG_SQL_DSN", "")
	var calls atomic.Int32
	fixture := newResponsesWSBillingTest(t, `tier("request", fixed(0.002))`, func(ws *websocket.Conn, r *http.Request) {
		for {
			if _, _, err := ws.ReadMessage(); err != nil {
				return
			}
			id := calls.Add(1)
			terminal := fmt.Sprintf(`{"type":"response.completed","response":{"id":"resp_%d","status":"completed","model":"ws-billing","output":[],"usage":{"input_tokens":10,"output_tokens":2,"total_tokens":12}}}`, id)
			if ws.WriteMessage(websocket.TextMessage, []byte(terminal)) != nil {
				return
			}
		}
	})
	require.NoError(t, model.DB.Model(fixture.token).Update("remain_quota", 10000).Error)
	previous, err := common.Marshal(operation_setting.GetDispatchPolicy())
	require.NoError(t, err)
	t.Cleanup(func() { require.NoError(t, operation_setting.LoadDispatchPolicy(string(previous))) })
	p := operation_setting.DefaultDispatchPolicy()
	p.Enabled = true
	id := fmt.Sprint(fixture.channel.Id)
	pool := fmt.Sprintf("ws-%d", time.Now().UnixNano())
	p.Pools[pool] = operation_setting.DispatchLimit{Concurrency: 1, RPM: 2}
	p.Channels[id] = operation_setting.DispatchLimit{Pool: pool}
	raw, err := common.Marshal(p)
	require.NoError(t, err)
	require.NoError(t, operation_setting.LoadDispatchPolicy(string(raw)))
	for i, want := range []string{"response.completed", "response.completed", "error"} {
		require.NoError(t, fixture.client.WriteMessage(websocket.TextMessage, []byte(`{"type":"response.create","model":"ws-billing","input":"hello"}`)))
		require.NoError(t, fixture.client.SetReadDeadline(time.Now().Add(responsesWSTestDeadline)))
		_, data, readErr := fixture.client.ReadMessage()
		require.NoError(t, readErr)
		var event struct {
			Type   string
			Status int
		}
		require.NoError(t, common.Unmarshal(data, &event))
		require.Equal(t, want, event.Type, string(data))
		if i == 2 {
			assert.Equal(t, http.StatusTooManyRequests, event.Status)
		}
	}
	assert.Equal(t, int32(2), calls.Load())
	row := model.DispatchCapacitySnapshot(&p)[id]
	assert.Equal(t, 2, row.PoolRPM)
	assert.Zero(t, row.PoolInFlight)
	assert.Equal(t, int64(24), row.PoolTPM)
}

func TestDispatchHTTPMigratesAfterSuccess(t *testing.T) {
	for _, enabled := range []bool{false, true} {
		t.Run(fmt.Sprintf("advanced=%t", enabled), func(t *testing.T) {
			testDispatchHTTPMigration(t, enabled)
		})
	}
}

func testDispatchHTTPMigration(t *testing.T, enabled bool) {
	t.Setenv("TEST_RESPONSES_SQL_DSN", "")
	t.Setenv("TEST_RESPONSES_LOG_SQL_DSN", "")
	f := newResponsesWSBillingTest(t, `tier("request", fixed(0.002))`, func(*websocket.Conn, *http.Request) {})
	// Use the process-local affinity store and the fixture's in-memory SQLite.
	common.RedisEnabled = false
	before, err := common.Marshal(operation_setting.GetDispatchPolicy())
	require.NoError(t, err)
	t.Cleanup(func() { require.NoError(t, operation_setting.LoadDispatchPolicy(string(before))) })
	p := operation_setting.DefaultDispatchPolicy()
	p.Enabled = enabled
	pool := fmt.Sprintf("http-%d", time.Now().UnixNano())
	p.Pools[pool] = operation_setting.DispatchLimit{TPM: 10000}
	p.Channels[fmt.Sprint(f.channel.Id)] = operation_setting.DispatchLimit{Concurrency: 1, Pool: pool}
	raw, err := common.Marshal(p)
	require.NoError(t, err)
	require.NoError(t, operation_setting.LoadDispatchPolicy(string(raw)))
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
	if enabled {
		state := model.DispatchCapacitySnapshot(&p)[fmt.Sprint(f.channel.Id)]
		assert.Zero(t, state.InFlight)
		assert.Equal(t, int64(2), state.PoolTPM)
	}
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
