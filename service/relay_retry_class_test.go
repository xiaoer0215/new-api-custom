package service

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestRelayRetryClassification(t *testing.T) {
	for _, tc := range []struct {
		code, message, action, reason string
		status, budget                int
	}{
		{"content_policy_violation", "blocked", "stop", "content_policy_violation", 403, 2},
		{"bad_request", "function_call_output requires call_id on HTTP requests", "stop", "missing_call_id", 400, 1},
		{"unsupported_model", "not available", "retry", "model_not_found", 400, 1},
		{"unsupported_endpoint", "not available", "retry", "unsupported_protocol", 400, 1},
		{"unsupported_model", "not available", "stop", "attempt_budget_exhausted", 400, 0},
	} {
		c, _ := gin.CreateTestContext(nil)
		err := types.WithOpenAIError(types.OpenAIError{Code: tc.code, Message: tc.message}, tc.status)
		d := DecideRelayRetry(c, err, tc.budget)
		assert.Equal(t, tc.action, d.Action)
		assert.Equal(t, tc.reason, d.Reason)
	}
}

func TestResponsesToolOutputMismatchRespectsRetryRules(t *testing.T) {
	for _, tc := range []struct {
		name   string
		budget int
		setup  func(*gin.Context)
		want   PolicyDecision
	}{
		{name: "retry on a different channel", budget: 1, want: PolicyDecision{Action: "retry", Reason: "upstream_tool_output_mismatch", Source: "upstream"}},
		{name: "no retries left", budget: 0, want: PolicyDecision{Action: "stop", Reason: "attempt_budget_exhausted", Source: "global"}},
		{name: "strict binding", budget: 1, setup: func(c *gin.Context) {
			c.Set(ginKeyChannelAffinitySkipRetry, true)
		}, want: PolicyDecision{Action: "stop", Reason: "strict_session", Source: "session_rule"}},
		{name: "same channel pin", budget: 1, setup: func(c *gin.Context) {
			GetChannelConstraints(c).AddPin(dto.ChannelPin{ChannelId: 7, Source: dto.PinSourceToken, RetryMode: dto.PinRetrySameChannel})
		}, want: PolicyDecision{Action: "stop", Reason: "pinned_channel", Source: "channel_constraint"}},
		{name: "canceled request", budget: 1, setup: func(c *gin.Context) {
			ctx, cancel := context.WithCancel(c.Request.Context())
			cancel()
			c.Request = c.Request.WithContext(ctx)
		}, want: PolicyDecision{Action: "stop", Reason: "non_retryable_error", Source: "system"}},
		{name: "output already sent", budget: 1, setup: func(c *gin.Context) {
			c.String(http.StatusOK, "data: partial\n\n")
		}, want: PolicyDecision{Action: "stop", Reason: "non_retryable_error", Source: "system"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			c, _ := gin.CreateTestContext(httptest.NewRecorder())
			c.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", nil)
			rejection := types.OpenAIError{Code: "invalid_request_error", Message: "function_call_output requires call_id on HTTP requests"}
			err := types.WithOpenAIError(rejection, http.StatusBadRequest)
			MarkResponsesToolOutputMismatch(c, err)
			if tc.setup != nil {
				tc.setup(c)
			}
			decision := DecideRelayRetry(c, err, tc.budget)
			assert.Equal(t, tc.want, decision)
			RecordPolicyFailure(c, 7, err, decision)
			events := RequestPolicy(c).Events()
			require.Len(t, events, 2)
			assert.Equal(t, "request_error_circuit", events[1].Health)
			// A new failure on another attempt must be classified from scratch.
			next := types.WithOpenAIError(rejection, http.StatusBadRequest)
			assert.Equal(t, "missing_call_id", DecideRelayRetry(c, next, 1).Reason)
		})
	}
}
