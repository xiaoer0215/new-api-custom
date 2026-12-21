package controller

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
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

const validResponsesToolOutput = `{"model":"ws-billing","input":[{"type":"function_call","call_id":"call_1","name":"lookup","arguments":"{}"},{"type":"function_call_output","call_id":"call_1","output":"done"}]}`

type responsesHTTPDispatchTest struct {
	gateway     *responsesWSBillingTest
	fallbackID  int
	firstCalls  atomic.Int32
	secondCalls atomic.Int32
}

func newResponsesHTTPDispatchTest(t *testing.T, missingCallID bool) *responsesHTTPDispatchTest {
	t.Helper()
	t.Setenv("TEST_RESPONSES_SQL_DSN", "")
	t.Setenv("TEST_RESPONSES_LOG_SQL_DSN", "")
	fixture := newResponsesWSBillingTest(t, `tier("request", fixed(0.002))`, func(*websocket.Conn, *http.Request) {})
	previousRetries := common.RetryTimes
	common.RetryTimes = 1
	monitor := operation_setting.GetChannelMonitorSetting()
	previousMonitor := *monitor
	// Fixed priorities ensure that a fresh request always prefers the first
	// upstream unless its model is explicitly paused.
	monitor.DynamicPriorityEnabled = false
	model.ResetChannelDynamicPriorityCache()
	t.Cleanup(func() {
		model.ResolveChannelMonitorModelDispatchBlock(fixture.channel.Id, "ws-billing", time.Now(), "/v1/responses")
		common.RetryTimes = previousRetries
		*monitor = previousMonitor
		model.ResetChannelDynamicPriorityCache()
	})

	test := &responsesHTTPDispatchTest{gateway: fixture}
	upstream := func(calls *atomic.Int32, primary bool) *httptest.Server {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			attempt := calls.Add(1)
			assert.Equal(t, http.MethodPost, r.Method)
			assert.Equal(t, "/v1/responses", r.URL.Path)
			var sent struct {
				Input []map[string]any `json:"input"`
			}
			if assert.NoError(t, common.DecodeJson(r.Body, &sent)) && assert.Len(t, sent.Input, 2) {
				assert.Equal(t, "function_call", sent.Input[0]["type"])
				assert.Equal(t, "call_1", sent.Input[0]["call_id"])
				assert.Equal(t, "function_call_output", sent.Input[1]["type"])
				if primary && missingCallID && attempt == 1 {
					assert.NotContains(t, sent.Input[1], "call_id")
				} else {
					assert.Equal(t, "call_1", sent.Input[1]["call_id"])
				}
			}
			w.Header().Set("Content-Type", "application/json")
			if primary && (!missingCallID || attempt == 1) {
				w.WriteHeader(http.StatusBadRequest)
				_, _ = io.WriteString(w, `{"error":{"type":"invalid_request_error","code":"bad_request","message":"function_call_output requires call_id on HTTP requests; continuation via previous_response_id is only supported on Responses WebSocket v2"}}`)
				return
			}
			id := "resp_fallback"
			if primary {
				id = "resp_primary"
			}
			_, _ = io.WriteString(w, `{"id":"`+id+`","status":"completed","output":[{"type":"message","role":"assistant","content":[{"type":"output_text","text":"ok"}]}],"usage":{"input_tokens":1,"output_tokens":1,"total_tokens":2}}`)
		}))
		t.Cleanup(server.Close)
		return server
	}
	first := upstream(&test.firstCalls, true)
	second := upstream(&test.secondCalls, false)
	require.NoError(t, model.DB.Model(fixture.channel).Updates(map[string]any{"base_url": first.URL, "priority": 100}).Error)
	require.NoError(t, model.DB.Model(&model.Ability{}).Where("channel_id = ?", fixture.channel.Id).Update("priority", 100).Error)
	fallback := *fixture.channel
	fallback.Id, fallback.Name, fallback.BaseURL = 0, "responses-fallback", &second.URL
	fallback.Priority = common.GetPointer(int64(1))
	require.NoError(t, model.DB.Create(&fallback).Error)
	require.NoError(t, fallback.AddAbilities(model.DB))
	test.fallbackID = fallback.Id
	return test
}

func (test *responsesHTTPDispatchTest) post(t *testing.T, body string, expectedStatus int) string {
	t.Helper()
	client := &http.Client{Timeout: responsesWSTestDeadline}
	request, err := http.NewRequest(http.MethodPost, test.gateway.gatewayURL+"/v1/responses", strings.NewReader(body))
	require.NoError(t, err)
	request.Header.Set("Authorization", "Bearer sk-"+test.gateway.token.Key)
	request.Header.Set("Content-Type", "application/json")
	response, err := client.Do(request)
	require.NoError(t, err)
	got, err := io.ReadAll(response.Body)
	require.NoError(t, response.Body.Close())
	require.NoError(t, err)
	select {
	case <-test.gateway.httpDone:
	case <-time.After(responsesWSTestDeadline):
		t.Fatal("HTTP request did not finish")
	}
	require.Equal(t, expectedStatus, response.StatusCode, "%s", got)
	return string(got)
}

func TestResponsesHTTPToolOutputMismatchFailsOverAndPausesModel(t *testing.T) {
	test := newResponsesHTTPDispatchTest(t, false)
	for index := range 2 {
		got := test.post(t, validResponsesToolOutput, http.StatusOK)
		assert.Contains(t, got, "resp_fallback")
		require.Equal(t, int32(1), test.firstCalls.Load())
		require.Equal(t, int32(index+1), test.secondCalls.Load())
		require.True(t, model.IsChannelMonitorModelCircuitOpen(test.gateway.channel.Id, "ws-billing"))
		assert.False(t, model.IsChannelMonitorModelCircuitOpen(test.fallbackID, "ws-billing"))
	}
	requests, successes := waitPerfCounters(t, 2)
	assert.Equal(t, int64(2), requests)
	assert.Equal(t, int64(2), successes)
}

func TestResponsesHTTPMissingCallIDDoesNotFailOverOrPauseModel(t *testing.T) {
	test := newResponsesHTTPDispatchTest(t, true)
	const missingCallID = `{"model":"ws-billing","input":[{"type":"function_call","call_id":"call_1","name":"lookup","arguments":"{}"},{"type":"function_call_output","output":"done"}]}`
	test.post(t, missingCallID, http.StatusBadRequest)
	require.Equal(t, int32(1), test.firstCalls.Load())
	require.Zero(t, test.secondCalls.Load())
	require.False(t, model.IsChannelMonitorModelCircuitOpen(test.gateway.channel.Id, "ws-billing"))

	got := test.post(t, validResponsesToolOutput, http.StatusOK)
	assert.Contains(t, got, "resp_primary")
	assert.Equal(t, int32(2), test.firstCalls.Load())
	assert.Zero(t, test.secondCalls.Load())
	assert.False(t, model.IsChannelMonitorModelCircuitOpen(test.gateway.channel.Id, "ws-billing"))
	requests, successes := waitPerfCounters(t, 1)
	assert.Equal(t, int64(1), requests)
	assert.Equal(t, int64(1), successes)
}
