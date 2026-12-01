package openai

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/relay/channel"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestCyberHTTP200RejectsBeforeSuccessRendering(t *testing.T) {
	for name, handler := range map[string]func(*gin.Context, *relaycommon.RelayInfo, *http.Response) (*dto.Usage, *types.NewAPIError){
		"chat":              OpenaiHandler,
		"responses":         OaiResponsesHandler,
		"responses to chat": OaiResponsesToChatHandler,
		"chat to responses": OaiChatToResponsesHandler,
		"compact": func(c *gin.Context, _ *relaycommon.RelayInfo, resp *http.Response) (*dto.Usage, *types.NewAPIError) {
			return OaiResponsesCompactionHandler(c, resp)
		},
	} {
		t.Run(name, func(t *testing.T) {
			recorder := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(recorder)
			c.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", nil)
			info := &relaycommon.RelayInfo{ChannelMeta: &relaycommon.ChannelMeta{}}
			// Error type and message are optional; the code alone is decisive.
			resp := &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(`{"error":{"code":"cyber_policy"},"usage":{"total_tokens":123}}`)), Header: make(http.Header)}
			usage, apiErr := handler(c, info, resp)
			require.NotNil(t, apiErr)
			assert.Nil(t, usage)
			assert.Equal(t, service.CyberPolicyErrorCode, apiErr.GetErrorCode())
			assert.Equal(t, http.StatusBadRequest, apiErr.StatusCode)
			assert.True(t, types.IsSkipRetryError(apiErr))
			assert.Empty(t, recorder.Body.String())
			assert.NotNil(t, service.GetCyberPolicyMark(c))
		})
	}
}

func TestCyberWebSocketHandshakeRetainsPolicyError(t *testing.T) {
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusForbidden)
		_, _ = io.WriteString(w, `{"error":{"code":"cyber_policy","message":"rejected"}}`)
	}))
	t.Cleanup(upstream.Close)
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest(http.MethodGet, "/v1/responses", nil)
	info := &relaycommon.RelayInfo{RequestURLPath: "/v1/responses", ChannelMeta: &relaycommon.ChannelMeta{ChannelBaseUrl: upstream.URL, ChannelType: constant.ChannelTypeOpenAI}}
	adaptor := &Adaptor{}
	adaptor.Init(info)
	conn, err := channel.DoWssRequest(adaptor, c, info, nil)
	require.Error(t, err)
	assert.Nil(t, conn)
	var apiErr *types.NewAPIError
	require.ErrorAs(t, err, &apiErr)
	assert.Equal(t, http.StatusForbidden, apiErr.StatusCode)
	assert.Equal(t, service.CyberPolicyErrorCode, apiErr.GetErrorCode())
	assert.True(t, types.IsSkipRetryError(apiErr))
	assert.NotNil(t, service.GetCyberPolicyMark(c))
}
