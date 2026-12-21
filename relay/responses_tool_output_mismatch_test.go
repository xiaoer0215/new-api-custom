package relay

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/model_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestResponsesToolOutputMismatchUsesFinalBody(t *testing.T) {
	for _, tc := range []struct {
		name string
		body string
		want service.PolicyDecision
	}{
		{
			name: "valid final tool result retries",
			body: `{"model":"m","input":[{"type":"function_call_output","call_id":"call_1","output":"done"}]}`,
			want: service.PolicyDecision{Action: "retry", Reason: "upstream_tool_output_mismatch", Source: "upstream"},
		},
		{
			name: "continuation stays on its original channel",
			body: `{"model":"m","previous_response_id":"resp_1","input":[{"type":"function_call_output","call_id":"call_1","output":"done"}]}`,
			want: service.PolicyDecision{Action: "stop", Reason: "missing_call_id", Source: "upstream"},
		},
		{
			name: "conversation stays on its original channel",
			body: `{"model":"m","conversation":"conv_1","input":[{"type":"function_call_output","call_id":"call_1","output":"done"}]}`,
			want: service.PolicyDecision{Action: "stop", Reason: "missing_call_id", Source: "upstream"},
		},
		{
			name: "missing call id is a client rejection",
			body: `{"model":"m","input":[{"type":"function_call_output","output":"done"}]}`,
			want: service.PolicyDecision{Action: "stop", Reason: "missing_call_id", Source: "upstream"},
		},
		{
			name: "blank call id is a client rejection",
			body: `{"model":"m","input":[{"type":"function_call_output","call_id":"  ","output":"done"}]}`,
			want: service.PolicyDecision{Action: "stop", Reason: "missing_call_id", Source: "upstream"},
		},
		{
			name: "case-mismatched call id is a client rejection",
			body: `{"model":"m","input":[{"type":"function_call_output","CALL_ID":"call_1","output":"done"}]}`,
			want: service.PolicyDecision{Action: "stop", Reason: "missing_call_id", Source: "upstream"},
		},
		{
			name: "case-mismatched output type is a client rejection",
			body: `{"model":"m","input":[{"type":"FUNCTION_CALL_OUTPUT","call_id":"call_1","output":"done"}]}`,
			want: service.PolicyDecision{Action: "stop", Reason: "missing_call_id", Source: "upstream"},
		},
		{
			name: "one invalid output keeps all client outputs rejected",
			body: `{"model":"m","input":[{"type":"function_call_output","call_id":"call_1","output":"done"},{"type":"function_call_output","output":"missing"}]}`,
			want: service.PolicyDecision{Action: "stop", Reason: "missing_call_id", Source: "upstream"},
		},
		{
			name: "missing custom tool call id keeps mixed outputs rejected",
			body: `{"model":"m","input":[{"type":"function_call_output","call_id":"call_1","output":"done"},{"type":"custom_tool_call_output","output":"missing"}]}`,
			want: service.PolicyDecision{Action: "stop", Reason: "missing_call_id", Source: "upstream"},
		},
		{
			name: "missing local shell call id keeps mixed outputs rejected",
			body: `{"model":"m","input":[{"type":"function_call_output","call_id":"call_1","output":"done"},{"type":"local_shell_call_output","output":"missing"}]}`,
			want: service.PolicyDecision{Action: "stop", Reason: "missing_call_id", Source: "upstream"},
		},
		{
			name: "text request cannot poison channel health",
			body: `{"model":"m","input":"function_call_output requires call_id"}`,
			want: service.PolicyDecision{Action: "stop", Reason: "missing_call_id", Source: "upstream"},
		},
		{
			name: "converted chat request has no Responses output",
			body: `{"model":"m","messages":[{"role":"tool","tool_call_id":"call_1","content":"done"}]}`,
			want: service.PolicyDecision{Action: "stop", Reason: "missing_call_id", Source: "upstream"},
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			body, closer, err := relaycommon.NewOutboundJSONBody([]byte(tc.body))
			require.NoError(t, err)
			t.Cleanup(func() { require.NoError(t, closer.Close()) })
			_, err = body.Read(make([]byte, len(tc.body)))
			require.NoError(t, err)
			apiErr := types.WithOpenAIError(types.OpenAIError{Code: "bad_request", Message: "function_call_output requires call_id on HTTP requests"}, http.StatusBadRequest)
			c, _ := gin.CreateTestContext(httptest.NewRecorder())
			markResponsesToolOutputMismatchIfFinalBody(c, apiErr, body)
			assert.Equal(t, tc.want, service.DecideRelayRetry(c, apiErr, 1))
		})
	}
}

func TestResponsesToolOutputMismatchPreservesOtherErrors(t *testing.T) {
	body, closer, err := relaycommon.NewOutboundJSONBody([]byte(`{"input":[{"type":"function_call_output","call_id":"call_1","output":"done"}]}`))
	require.NoError(t, err)
	t.Cleanup(func() { require.NoError(t, closer.Close()) })
	apiErr := types.WithOpenAIError(types.OpenAIError{Code: "invalid_parameter", Message: "temperature must be between 0 and 2"}, http.StatusBadRequest)
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	markResponsesToolOutputMismatchIfFinalBody(c, apiErr, body)
	assert.Equal(t, service.PolicyDecision{Action: "stop", Reason: "invalid_parameters", Source: "upstream"}, service.DecideRelayRetry(c, apiErr, 1))
}

func TestResponsesToolOutputMismatchStopsAfterWritingResponse(t *testing.T) {
	body, closer, err := relaycommon.NewOutboundJSONBody([]byte(`{"input":[{"type":"function_call_output","call_id":"call_1","output":"done"}]}`))
	require.NoError(t, err)
	t.Cleanup(func() { require.NoError(t, closer.Close()) })
	apiErr := types.WithOpenAIError(types.OpenAIError{Code: "bad_request", Message: "function_call_output requires call_id on HTTP requests"}, http.StatusBadRequest)
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.String(http.StatusOK, "data: partial output\n\n")
	markResponsesToolOutputMismatchIfFinalBody(c, apiErr, body)
	assert.Equal(t, service.PolicyDecision{Action: "stop", Reason: "missing_call_id", Source: "upstream"}, service.DecideRelayRetry(c, apiErr, 1))
}

func TestResponsesHelperToolOutputMismatchUsesSentRequest(t *testing.T) {
	settings := model_setting.GetGlobalSettings()
	previous := settings.PassThroughRequestEnabled
	settings.PassThroughRequestEnabled = false
	t.Cleanup(func() { settings.PassThroughRequestEnabled = previous })

	for _, tc := range []struct {
		name, input, mode, value, wantID, wantAction string
		passthrough                                  bool
	}{
		{name: "valid passthrough output", input: `{"type":"function_call_output","call_id":"original","output":"done"}`, passthrough: true, wantID: "original", wantAction: "retry"},
		{name: "invalid passthrough output", input: `{"type":"function_call_output","output":"done"}`, passthrough: true, wantAction: "stop"},
		{name: "override fills call id", input: `{"type":"function_call_output","output":"done"}`, mode: "set", value: "rewritten", wantID: "rewritten", wantAction: "retry"},
		{name: "override removes call id", input: `{"type":"function_call_output","call_id":"original","output":"done"}`, mode: "delete", wantAction: "stop"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			captured := make(chan []byte, 1)
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				body, err := io.ReadAll(r.Body)
				if err != nil {
					http.Error(w, err.Error(), http.StatusInternalServerError)
					return
				}
				captured <- body
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusBadRequest)
				_, _ = w.Write([]byte(`{"error":{"code":"bad_request","type":"invalid_request_error","message":"function_call_output requires call_id on HTTP requests"}}`))
			}))
			t.Cleanup(server.Close)
			raw := `{"model":"m","input":[` + tc.input + `]}`
			c, _ := gin.CreateTestContext(httptest.NewRecorder())
			c.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", strings.NewReader(raw))
			c.Request.Header.Set("Content-Type", "application/json")
			t.Cleanup(func() { common.CleanupBodyStorage(c) })
			common.SetContextKey(c, constant.ContextKeyOriginalModel, "m")
			common.SetContextKey(c, constant.ContextKeyChannelType, constant.ChannelTypeOpenAI)
			common.SetContextKey(c, constant.ContextKeyChannelBaseUrl, server.URL)
			common.SetContextKey(c, constant.ContextKeyChannelKey, "test-key")
			common.SetContextKey(c, constant.ContextKeyChannelSetting, dto.ChannelSettings{PassThroughBodyEnabled: tc.passthrough})
			if tc.mode != "" {
				common.SetContextKey(c, constant.ContextKeyChannelParamOverride, map[string]any{"operations": []any{map[string]any{"path": "input.0.call_id", "mode": tc.mode, "value": tc.value}}})
			}
			var request dto.OpenAIResponsesRequest
			require.NoError(t, common.Unmarshal([]byte(raw), &request))
			info := relaycommon.GenRelayInfoResponses(c, &request)
			apiErr := ResponsesHelper(c, info)
			require.NotNil(t, apiErr)
			require.Equal(t, http.StatusBadRequest, apiErr.StatusCode)
			assert.Equal(t, tc.wantAction, service.DecideRelayRetry(c, apiErr, 1).Action)
			var sentBody []byte
			select {
			case sentBody = <-captured:
			default:
				require.FailNow(t, "ResponsesHelper did not send a request to the upstream")
			}
			var sent struct {
				Input []struct {
					CallID string `json:"call_id"`
				} `json:"input"`
			}
			require.NoError(t, common.Unmarshal(sentBody, &sent))
			require.Len(t, sent.Input, 1)
			assert.Equal(t, tc.wantID, sent.Input[0].CallID)
		})
	}
}
