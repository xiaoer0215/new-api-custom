package helper

import (
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestStreamErrorData_OpenAIResponsesWithoutStatus(t *testing.T) {
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", nil)

	apiError := types.NewOpenAIError(errors.New("stream failed"), types.ErrorCodeBadResponse, http.StatusBadGateway)
	assert.NotPanics(t, func() {
		StreamErrorData(c, types.RelayFormatOpenAIResponses, apiError)
	})
	assert.Contains(t, recorder.Body.String(), `"error"`)
	assert.Contains(t, recorder.Body.String(), "[DONE]")
}

func TestCyberStreamPreservesProtocolAndStopsAfterFailure(t *testing.T) {
	for _, tc := range []struct {
		format   types.RelayFormat
		expected string
	}{
		{types.RelayFormatOpenAIResponses, "event: response.failed"},
		{types.RelayFormatOpenAI, `"code":"cyber_policy"`},
		{types.RelayFormatClaude, "event: error"},
	} {
		t.Run(string(tc.format), func(t *testing.T) {
			recorder := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(recorder)
			c.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", nil)
			info := &relaycommon.RelayInfo{RelayFormat: tc.format}
			resp := &http.Response{StatusCode: http.StatusOK, Header: make(http.Header), Body: io.NopCloser(strings.NewReader("data: {\"type\":\"response.failed\",\"response\":{\"error\":{\"code\":\"cyber_policy\",\"message\":\"flagged\"}}}\n\ndata: {\"type\":\"response.completed\",\"text\":\"must not forward\"}\n\ndata: [DONE]\n\n"))}
			calls := 0
			StreamScannerHandler(c, resp, info, func(string, *StreamResult) { calls++ })
			require.NotNil(t, service.GetCyberPolicyMark(c))
			assert.Zero(t, calls)
			assert.Contains(t, recorder.Body.String(), tc.expected)
			assert.Contains(t, recorder.Body.String(), "data: ")
			assert.NotContains(t, recorder.Body.String(), "must not forward")
			assert.NotContains(t, recorder.Body.String(), "response.completed")
		})
	}
}
