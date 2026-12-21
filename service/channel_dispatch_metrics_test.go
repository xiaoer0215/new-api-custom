package service

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestDispatchBindingRequiresCompletion(t *testing.T) {
	for _, tc := range []struct {
		name   string
		format types.RelayFormat
		end    relaycommon.StreamEndReason
		mark   func(*relaycommon.StreamStatus)
		want   bool
	}{
		{"completed response", types.RelayFormatOpenAIResponses, relaycommon.StreamEndReasonEOF, (*relaycommon.StreamStatus).MarkCompleted, true},
		{"truncated response", types.RelayFormatOpenAIResponses, relaycommon.StreamEndReasonEOF, nil, false},
		{"response without response.completed", types.RelayFormatOpenAIResponses, relaycommon.StreamEndReasonDone, nil, false},
		{"chat done marker", types.RelayFormatOpenAI, relaycommon.StreamEndReasonDone, nil, true},
		{"connection lost", types.RelayFormatOpenAI, relaycommon.StreamEndReasonScannerErr, nil, false},
		{"client left", types.RelayFormatClaude, relaycommon.StreamEndReasonClientGone, nil, false},
		{"error after completion", types.RelayFormatOpenAI, relaycommon.StreamEndReasonDone, func(s *relaycommon.StreamStatus) {
			s.MarkCompleted()
			s.MarkFailed("server_error", "", http.StatusBadGateway)
		}, false},
		{"output limit", types.RelayFormatOpenAIResponses, relaycommon.StreamEndReasonEOF, func(s *relaycommon.StreamStatus) {
			s.MarkIncomplete("max_output_tokens")
		}, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			c, _ := gin.CreateTestContext(httptest.NewRecorder())
			c.Request = httptest.NewRequest(http.MethodPost, "/", nil)
			info := &relaycommon.RelayInfo{RelayFormat: tc.format, IsStream: true}
			BeginDispatchAttempt(c, info)
			c.Writer.WriteHeaderNow()
			info.StreamStatus = relaycommon.NewStreamStatus()
			info.StreamStatus.RequireTerminal()
			if tc.mark != nil {
				tc.mark(info.StreamStatus)
			}
			info.StreamStatus.SetEndReason(tc.end, nil)
			FinishDispatchAttempt(c, info, nil)
			assert.Equal(t, tc.want, DispatchBindingAllowed(c))
		})
	}
}

func TestDispatchRetryDoesNotInheritPreviousChannel(t *testing.T) {
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", nil)
	start := time.Unix(100, 0)
	info := &relaycommon.RelayInfo{StartTime: start}
	require.True(t, DispatchBindingAllowed(c))
	BeginDispatchAttempt(c, info)
	info.IsStream = true
	info.StreamStatus = relaycommon.NewStreamStatus()
	info.StreamStatus.SetEndReason(relaycommon.StreamEndReasonTimeout, nil)
	info.FirstResponseTime = start.Add(time.Second)
	info.DispatchFirstOutput = start.Add(2 * time.Second)
	info.PerformanceOutputTokens = 500
	common.SetContextKey(c, constant.ContextKeyResponseStreamStatus, info.StreamStatus)
	common.SetContextKey(c, constant.ContextKeyLocalCountTokens, true)
	FinishDispatchAttempt(c, info, types.InitOpenAIError("server_error", http.StatusBadGateway))
	require.False(t, DispatchBindingAllowed(c))
	require.True(t, DispatchStreamFailed(c))
	BeginDispatchAttempt(c, info)
	assert.Equal(t, start, info.StartTime)
	assert.True(t, info.IsFirstResponsePending())
	assert.False(t, info.HasSendResponse())
	assert.False(t, info.IsStream)
	assert.Nil(t, info.StreamStatus)
	assert.True(t, info.DispatchFirstOutput.IsZero())
	assert.False(t, DispatchStreamFailed(c))
	assert.Zero(t, info.PerformanceOutputTokens)
	status, _ := common.GetContextKeyType[*relaycommon.StreamStatus](c, constant.ContextKeyResponseStreamStatus)
	assert.Nil(t, status)
	assert.False(t, common.GetContextKeyBool(c, constant.ContextKeyLocalCountTokens))
	FinishDispatchAttempt(c, info, nil)
	assert.True(t, DispatchBindingAllowed(c))
}

func TestDispatchSpeedExcludesRetryAndBillingTime(t *testing.T) {
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", nil)
	start := time.Unix(100, 0)
	info := &relaycommon.RelayInfo{
		StartTime:               start.Add(-5 * time.Second),
		IsStream:                true,
		FirstResponseTime:       start.Add(5 * time.Millisecond),
		DispatchFirstOutput:     start.Add(250 * time.Millisecond),
		PerformanceOutputTokens: 120,
		StreamStatus:            relaycommon.NewStreamStatus(),
	}
	info.StreamStatus.SetEndReason(relaycommon.StreamEndReasonDone, nil)
	BeginDispatchAttempt(c, info)
	captureDispatchUsage(c, &dto.Usage{InputTokensDetails: &dto.InputTokenDetails{CachedTokens: 200}})
	FinishDispatchAttempt(c, info, nil)
	a, ok := common.GetContextKeyType[*dispatchAttempt](c, dispatchAttemptKey)
	require.True(t, ok)
	a.started, a.received = start, info.DispatchFirstOutput.Add(2*time.Second)
	assert.Equal(t, model.DispatchSample{
		FirstByteMs: 250, TokensPerSecond: 60, Stream: true,
		Complete: true, CacheKnown: true, CacheHit: true,
	}, a.sample(info))

	// A truncated stream must not teach the scheduler that a partial answer
	// was an exceptionally fast cache hit.
	a.complete = false
	assert.Equal(t, model.DispatchSample{Stream: true}, a.sample(info))
}

func TestDispatchStreamFailureRequiresUpstreamFault(t *testing.T) {
	for _, tc := range []struct {
		name        string
		reason      relaycommon.StreamEndReason
		endErr      error
		mark        func(*relaycommon.StreamStatus)
		rejection   bool
		writeFailed bool
		failed      bool
	}{
		{name: "incomplete SSE", reason: relaycommon.StreamEndReasonEOF, failed: true},
		{name: "timeout", reason: relaycommon.StreamEndReasonTimeout, failed: true},
		{name: "upstream failed after output", reason: relaycommon.StreamEndReasonDone, failed: true,
			mark: func(s *relaycommon.StreamStatus) { s.MarkFailed("server_error", "", 503) }},
		{name: "client gone", reason: relaycommon.StreamEndReasonClientGone, endErr: context.DeadlineExceeded},
		{name: "cancelled while writing", reason: relaycommon.StreamEndReasonHandlerStop, endErr: context.Canceled},
		{name: "failed to flush", reason: relaycommon.StreamEndReasonHandlerStop, endErr: errors.New("broken pipe"), writeFailed: true},
		{name: "blocked prompt", reason: relaycommon.StreamEndReasonEOF, rejection: true},
		{name: "bad input", reason: relaycommon.StreamEndReasonDone,
			mark: func(s *relaycommon.StreamStatus) { s.MarkFailed("invalid_request_error", "", 400) }},
		{name: "output limit", reason: relaycommon.StreamEndReasonEOF,
			mark: func(s *relaycommon.StreamStatus) { s.MarkIncomplete("max_output_tokens") }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			c, _ := gin.CreateTestContext(httptest.NewRecorder())
			c.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", nil)
			info := &relaycommon.RelayInfo{RelayFormat: types.RelayFormatOpenAIResponses, IsStream: true}
			BeginDispatchAttempt(c, info)
			info.StreamStatus = relaycommon.NewStreamStatus()
			info.StreamStatus.RequireTerminal()
			info.PerformanceBusinessRejection = tc.rejection
			if tc.mark != nil {
				tc.mark(info.StreamStatus)
			}
			if tc.writeFailed {
				MarkDispatchWriteFailure(c)
			}
			info.StreamStatus.SetEndReason(tc.reason, tc.endErr)
			FinishDispatchAttempt(c, info, nil)
			assert.False(t, DispatchBindingAllowed(c))
			assert.Equal(t, tc.failed, DispatchStreamFailed(c))
		})
	}
}

func TestDispatchBufferedResponseOnlyReportsCache(t *testing.T) {
	for _, tc := range []struct {
		name  string
		usage dto.Usage
		known bool
		hit   bool
	}{
		{"cache hit", dto.Usage{PromptTokens: 200, PromptCacheHitTokens: 80}, true, true},
		{"cache miss", dto.Usage{InputTokens: 200, InputTokensDetails: &dto.InputTokenDetails{}}, true, false},
		{"no usage details", dto.Usage{PromptTokens: 200}, false, false},
		{"local estimate", dto.Usage{PromptTokens: 200, BillingUsage: &dto.BillingUsage{Estimated: true}}, false, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			c, _ := gin.CreateTestContext(httptest.NewRecorder())
			c.Request = httptest.NewRequest(http.MethodPost, "/v1/chat/completions", nil)
			info := &relaycommon.RelayInfo{StreamStatus: relaycommon.NewStreamStatus(), PerformanceOutputTokens: 120}
			BeginDispatchAttempt(c, info)
			info.StreamStatus.RequireTerminal()
			info.StreamStatus.MarkCompleted()
			captureDispatchUsage(c, &tc.usage)
			FinishDispatchAttempt(c, info, nil)
			require.True(t, DispatchBindingAllowed(c))
			a, ok := common.GetContextKeyType[*dispatchAttempt](c, dispatchAttemptKey)
			require.True(t, ok)
			a.started = time.Unix(100, 0)
			info.FirstResponseTime = a.started.Add(time.Second)
			a.received = a.started.Add(2 * time.Second)
			assert.Equal(t, model.DispatchSample{Complete: true, CacheKnown: tc.known, CacheHit: tc.hit}, a.sample(info))
		})
	}
}
