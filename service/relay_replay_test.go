package service

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestRelayRetryProtectsResponsesContinuations(t *testing.T) {
	for _, tc := range []struct {
		name, path, original, outbound string
		wantRetry                      bool
	}{
		{"stateless text", "/v1/responses", `{"input":"text","conversation":null}`, "", true},
		{"stateless array", "/v1/responses", `{"input":[{"role":"user","content":"text"}]}`, "", true},
		{"previous response", "/v1/responses", `{"previous_response_id":"resp_1"}`, "", false},
		{"conversation object", "/v1/responses/compact", `{"conversation":{"id":"conv_1"}}`, "", false},
		{"playground", "/pg/responses", `{"conversation":"conv_1"}`, "", false},
		{"mixed input", "/v1/responses", `{"input":[{"role":"user","content":"text"},{"type":"item_reference","id":"msg_1"}]}`, "", false},
		{"override adds reference", "/v1/responses", `{"input":"text"}`, `{"previous_response_id":"resp_1"}`, false},
		{"override strips reference", "/v1/responses", `{"previous_response_id":"resp_1"}`, `{"input":"text"}`, false},
		{"unrelated endpoint", "/v1/chat/completions", `{"conversation":"conv_1"}`, "", true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			c, _ := gin.CreateTestContext(httptest.NewRecorder())
			c.Request = httptest.NewRequest(http.MethodPost, tc.path, strings.NewReader(tc.original))
			t.Cleanup(func() { common.CleanupBodyStorage(c) })
			if tc.outbound != "" {
				body, err := common.CreateBodyStorage([]byte(tc.outbound))
				require.NoError(t, err)
				t.Cleanup(func() { require.NoError(t, body.Close()) })
				GuardResponsesReplay(c, common.NewReplayableBodyReader(body))
			}
			for _, status := range []int{429, 500, 502, 503} {
				err := types.NewOpenAIError(errors.New("temporary failure"), types.ErrorCodeBadResponseStatusCode, status)
				assert.Equal(t, tc.wantRetry, ShouldRetryRelayError(c, err, 1), "status %d", status)
			}
		})
	}
}

func TestRelayRetryStopsOnUnsafeReplay(t *testing.T) {
	for _, tc := range []struct {
		name string
		err  *types.NewAPIError
	}{
		{"read after submission", types.NewError(errors.New("read failed"), types.ErrorCodeReadResponseBodyFailed)},
		{"deadline", types.NewError(context.DeadlineExceeded, types.ErrorCodeDoRequestFailed)},
		{"canceled channel error", types.NewError(context.Canceled, types.ErrorCodeChannelNoAvailableKey)},
		{"channel timeout", types.NewErrorWithStatusCode(errors.New("timeout"), types.ErrorCodeChannelNoAvailableKey, 504)},
		{"empty timeout", types.NewErrorWithStatusCode(errors.New("timeout"), types.ErrorCodeEmptyResponse, 524)},
	} {
		t.Run(tc.name, func(t *testing.T) {
			c, _ := gin.CreateTestContext(httptest.NewRecorder())
			assert.False(t, ShouldRetryRelayError(c, tc.err, 1))
		})
	}
}
