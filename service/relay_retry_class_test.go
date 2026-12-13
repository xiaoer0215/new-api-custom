package service

import (
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"testing"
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
