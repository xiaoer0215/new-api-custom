package service

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	perfmetrics "github.com/QuantumNous/new-api/pkg/perf_metrics"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/gin-gonic/gin"
)

const dispatchAttemptKey = "channel_dispatch_attempt"

type dispatchAttempt struct {
	started, received time.Time
	requestedStream   bool
	cacheKnown        bool
	cacheHit          bool
	unitCost          float64
	costKnown         bool
	converted         *relaycommon.StreamStatus
	finished          bool
	complete          bool
	streamFailed      bool
}

// BeginDispatchAttempt runs once per actual relay attempt. A retry must
// not inherit an earlier channel's stream result or first-byte clock.
func BeginDispatchAttempt(c *gin.Context, info *relaycommon.RelayInfo) {
	if c == nil || info == nil || info.IsChannelTest || info.RelayFormat == types.RelayFormatOpenAIRealtime {
		return
	}
	if previous, ok := common.GetContextKeyType[*dispatchAttempt](c, dispatchAttemptKey); ok {
		info.ResetRetryResponse(previous.requestedStream)
		common.SetContextKey(c, constant.ContextKeyResponseStreamStatus, (*relaycommon.StreamStatus)(nil))
		common.SetContextKey(c, constant.ContextKeyLocalCountTokens, false)
	}
	c.Set(dispatchAttemptKey, &dispatchAttempt{started: time.Now(), requestedStream: info.IsStream})
}

// DispatchConvertedStream tracks the upstream terminal separately from a
// converter that can synthesize a successful downstream ending after bare EOF.
func DispatchConvertedStream(c *gin.Context) *relaycommon.StreamStatus {
	attempt, ok := common.GetContextKeyType[*dispatchAttempt](c, dispatchAttemptKey)
	if !ok {
		return nil
	}
	attempt.converted = relaycommon.NewStreamStatus()
	attempt.converted.RequireTerminal()
	return attempt.converted
}

// Stop the generation clock before billing, log writes and cache lookups.
func captureDispatchUsage(c *gin.Context, usage *dto.Usage) {
	if c == nil {
		return
	}
	attempt, ok := common.GetContextKeyType[*dispatchAttempt](c, dispatchAttemptKey)
	if !ok {
		return
	}
	attempt.received = time.Now()
	attempt.costKnown = false
	if d := CurrentChannelDispatch(c); d != nil && usage != nil {
		if tokens := usageTotalTokens(usage); tokens > 0 {
			d.ActualTokens = tokens
		}
	}
	if usage == nil || common.GetContextKeyBool(c, constant.ContextKeyLocalCountTokens) ||
		usage.BillingUsage != nil && usage.BillingUsage.Estimated {
		return
	}
	attempt.cacheHit, _, _ = usageCacheSignals(usage)
	if tokens := usageTotalTokens(usage); tokens > 0 {
		if cost, known := reportedUpstreamCostUSD(usage); known {
			attempt.unitCost, attempt.costKnown = cost/float64(tokens), true
		}
	}
	// A prompt estimate without an upstream usage report is not a cache miss.
	reported := usage.InputTokensDetails != nil || usage.UsageSource != "" || usage.BillingUsage != nil
	attempt.cacheKnown = attempt.cacheHit || reported && usagePromptTokens(usage) > 0
}

// DispatchBindingAllowed leaves paths outside the HTTP attempt loop unchanged.
func DispatchBindingAllowed(c *gin.Context) bool {
	if c == nil {
		return false
	}
	attempt, ok := common.GetContextKeyType[*dispatchAttempt](c, dispatchAttemptKey)
	return !ok || attempt.complete
}

// MarkDispatchWriteFailure distinguishes a downstream write failure from a
// malformed or interrupted upstream response, even before context cancellation.
func MarkDispatchWriteFailure(c *gin.Context) {
	if c != nil {
		RequestPolicy(c).writeFailed.Store(true)
	}
}

// DispatchStreamFailed is a signal for future independent requests only.
// A partially delivered stream must never be replayed on another channel.
func DispatchStreamFailed(c *gin.Context) bool {
	if c == nil {
		return false
	}
	attempt, ok := common.GetContextKeyType[*dispatchAttempt](c, dispatchAttemptKey)
	return ok && attempt.streamFailed
}

// FinishDispatchAttempt validates transport and protocol completion even when
// a partial SSE response has already committed HTTP 200.
func FinishDispatchAttempt(c *gin.Context, info *relaycommon.RelayInfo, err *types.NewAPIError) {
	if c == nil || info == nil || c.Request == nil {
		return
	}
	attempt, ok := common.GetContextKeyType[*dispatchAttempt](c, dispatchAttemptKey)
	if !ok || attempt.finished {
		return
	}
	attempt.finished = true
	status := info.StreamStatus
	if RequestPolicy(c).writeFailed.Load() || status != nil &&
		(status.EndReason == relaycommon.StreamEndReasonClientGone || status.EndReason == relaycommon.StreamEndReasonPingFail ||
			errors.Is(status.EndError, context.Canceled)) {
		return
	}
	if IsCyberPolicyError(err) || err != nil && (RelayErrorSource(err) == "local" ||
		model.ChannelRequestRejection(string(err.GetErrorCode()), err.Error()) != "") {
		return
	}
	outcome := perfmetrics.ClassifyRelayOutcome(c.Request.Context(), info, err)
	if outcome == perfmetrics.OutcomeSuccess && attempt.converted != nil {
		wire := &relaycommon.RelayInfo{StreamStatus: attempt.converted}
		outcome = perfmetrics.ClassifyRelayOutcome(c.Request.Context(), wire, nil)
		if outcome == perfmetrics.OutcomeSuccess && wire.StreamStatus.ResponseOutcome() == string(relaycommon.ResponseOutcomeIncomplete) {
			return
		}
	}
	if outcome == perfmetrics.OutcomeIgnored {
		return
	}
	if outcome == perfmetrics.OutcomeSuccess {
		if c.Writer != nil && (c.Writer.Status() < http.StatusOK || c.Writer.Status() >= http.StatusMultipleChoices) {
			return
		}
		if info.IsStream && status == nil {
			// An uninstrumented stream cannot prove that it completed.
			return
		}
		if status != nil {
			result := status.OutcomeSnapshot()
			if result.Response == relaycommon.ResponseOutcomeIncomplete {
				// Output-token limits are valid protocol stops, not a channel failure.
				return
			}
			// A buffered Responses conversion reads up to the terminal event
			// without running the SSE scanner that normally sets EndReason.
			buffered := !info.IsStream && result.EndReason == relaycommon.StreamEndReasonNone &&
				result.Response == relaycommon.ResponseOutcomeCompleted
			if (!buffered && !status.IsNormalEnd()) || status.EndError != nil || status.EndedWithoutEvent() ||
				(result.ExpectsTerminal && info.GetFinalRequestRelayFormat() == types.RelayFormatOpenAIResponses &&
					result.Response != relaycommon.ResponseOutcomeCompleted) {
				outcome = perfmetrics.OutcomeFailure
			}
		}
	}
	attempt.complete = outcome == perfmetrics.OutcomeSuccess
	if attempt.complete && attempt.cacheKnown {
		if d := CurrentChannelDispatch(c); d != nil {
			hit := attempt.cacheHit
			d.CacheHit = &hit
		}
	}
	attempt.streamFailed = outcome == perfmetrics.OutcomeFailure && info.IsStream && status != nil
	if info.ChannelMeta == nil || info.ChannelId <= 0 || info.OriginModelName == "" {
		return
	}
	if outcome == perfmetrics.OutcomeFailure && c.Request.Context().Err() == nil {
		// This includes a timeout or an uncertain transport result. Avoid the
		// failed peer next time without authorizing any replay of this call.
		NoteDispatchFailure(c, info.ChannelId)
	}
	if attempt.received.IsZero() {
		attempt.received = time.Now()
	}
	model.RecordDispatchSample(info.ChannelId, info.OriginModelName, attempt.sample(info))
}

func (a *dispatchAttempt) sample(info *relaycommon.RelayInfo) model.DispatchSample {
	// A failed HTTP handshake never entered the stream, so it should not
	// contribute to the stream completion ratio.
	sample := model.DispatchSample{Stream: info.IsStream && info.StreamStatus != nil, Complete: a.complete}
	if !a.complete {
		return sample
	}
	sample.CacheKnown, sample.CacheHit = a.cacheKnown, a.cacheHit
	sample.UnitCost, sample.CostKnown = a.unitCost, a.costKnown
	if !sample.Stream {
		return sample
	}
	first := info.DispatchFirstOutput
	if first.IsZero() {
		// Chat Completions already filters metadata in its scanner predicate.
		first = info.FirstResponseTime
	}
	if !first.After(a.started) || first.After(a.received) {
		return sample
	}
	sample.FirstByteMs = first.Sub(a.started).Seconds() * 1000
	if elapsed := a.received.Sub(first); elapsed >= time.Millisecond && info.PerformanceOutputTokens > 0 {
		sample.TokensPerSecond = float64(info.PerformanceOutputTokens) / elapsed.Seconds()
	}
	return sample
}
