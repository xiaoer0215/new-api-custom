package service

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/bytedance/gopkg/util/gopool"
	"github.com/gin-gonic/gin"
)

// Set only after the Responses relay has validated the final outbound body.
// The marker is tied to this error instance so a client-side 400 cannot
// change channel selection or health state.
const responsesToolOutputMismatchKey = "responses_tool_output_mismatch"

func MarkResponsesToolOutputMismatch(c *gin.Context, err *types.NewAPIError) {
	if c != nil && err != nil && err.StatusCode == 400 && RelayErrorSource(err) == "upstream" &&
		model.ChannelRequestRejection(string(err.GetErrorCode()), err.Error()) == "missing_call_id" {
		c.Set(responsesToolOutputMismatchKey, err)
	}
}

func isResponsesToolOutputMismatch(c *gin.Context, err *types.NewAPIError) bool {
	if c == nil || err == nil {
		return false
	}
	value, _ := c.Get(responsesToolOutputMismatchKey)
	marked, ok := value.(*types.NewAPIError)
	return ok && marked == err
}

// DecideRelayRetry is the single retry decision for relay attempts. The reason
// is recorded in the request policy decision events of the log details.
func DecideRelayRetry(c *gin.Context, err *types.NewAPIError, retryTimes int) PolicyDecision {
	if err == nil {
		return PolicyDecision{Action: "stop", Reason: "request_completed", Source: "system"}
	}
	if IsCyberPolicyError(err) {
		return PolicyDecision{Action: "stop", Reason: "cyber_policy", Source: "cyber_policy"}
	}
	codeName := strings.ToLower(string(err.GetErrorCode()))
	mismatch := isResponsesToolOutputMismatch(c, err)
	if reason := model.ChannelRequestRejection(codeName, err.Error()); reason != "" && !mismatch {
		return PolicyDecision{Action: "stop", Reason: reason, Source: RelayErrorSource(err)}
	}
	if ShouldSkipRetryAfterChannelAffinityFailure(c) {
		source := RequestPolicy(c).SessionModeSource
		if source == "" {
			source = "session_rule"
		}
		return PolicyDecision{Action: "stop", Reason: "strict_session", Source: source}
	}
	constraints := GetChannelConstraints(c)
	if constraints.SuppressesRetry() || mismatch && len(constraints.Pins) > 0 {
		return PolicyDecision{Action: "stop", Reason: "pinned_channel", Source: "channel_constraint"}
	}
	if RelayOutputStarted(c) || (c != nil && c.Request != nil && c.Request.Context().Err() != nil) ||
		errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) ||
		err.GetErrorCode() == types.ErrorCodeReadResponseBodyFailed || HasResponsesContinuation(c) {
		return PolicyDecision{Action: "stop", Reason: "non_retryable_error", Source: "system"}
	}
	if operation_setting.IsAlwaysSkipRetryCode(err.GetErrorCode()) || operation_setting.IsAlwaysSkipRetryStatusCode(err.StatusCode) {
		return PolicyDecision{Action: "stop", Reason: "system_retry_exclusion", Source: "system"}
	}
	if types.IsChannelError(err) {
		return PolicyDecision{Action: "retry", Reason: "channel_error", Source: "system"}
	}
	if types.IsSkipRetryError(err) {
		return PolicyDecision{Action: "stop", Reason: "non_retryable_error", Source: "system"}
	}
	if !mismatch && err.StatusCode == 400 && (codeName == "invalid_request_error" || codeName == "invalid_parameter" || codeName == "invalid_request") {
		return PolicyDecision{Action: "stop", Reason: "invalid_parameters", Source: RelayErrorSource(err)}
	}
	if retryTimes <= 0 {
		return PolicyDecision{Action: "stop", Reason: "attempt_budget_exhausted", Source: "global"}
	}
	if err.GetErrorCode() == types.ErrorCodeEmptyResponse {
		return PolicyDecision{Action: "retry", Reason: "upstream_empty_response", Source: "health_monitor"}
	}
	code := err.StatusCode
	if code >= 200 && code < 300 {
		return PolicyDecision{Action: "stop", Reason: "system_retry_exclusion", Source: "system"}
	}
	if code < 100 || code > 599 {
		return PolicyDecision{Action: "retry", Reason: "unrecognized_status", Source: "system"}
	}
	if mismatch {
		return PolicyDecision{Action: "retry", Reason: "upstream_tool_output_mismatch", Source: "upstream"}
	}
	if code == 400 && RelayErrorSource(err) == "upstream" {
		switch codeName {
		case "model_not_found", "unsupported_model", "model_not_supported":
			return PolicyDecision{Action: "retry", Reason: "model_not_found", Source: "upstream"}
		case "unsupported_endpoint", "unsupported_protocol":
			return PolicyDecision{Action: "retry", Reason: "unsupported_protocol", Source: "upstream"}
		}
	}
	if operation_setting.ShouldRetryByStatusCode(code) {
		return PolicyDecision{Action: "retry", Reason: "retry_status_matched", Source: "global"}
	}
	return PolicyDecision{Action: "stop", Reason: "status_not_retryable", Source: "global"}
}

func ShouldRetryRelayError(c *gin.Context, openaiErr *types.NewAPIError, retryTimes int) bool {
	return DecideRelayRetry(c, openaiErr, retryTimes).Action == "retry"
}

func ProcessChannelError(c *gin.Context, channelError types.ChannelError, err *types.NewAPIError, relayInfo *relaycommon.RelayInfo) {
	if err == nil {
		return
	}
	if isResponsesToolOutputMismatch(c, err) {
		modelName := common.GetContextKeyString(c, constant.ContextKeyOriginalModel)
		if modelName == "" && relayInfo != nil {
			modelName = relayInfo.OriginModelName
		}
		endpointPath := "/v1/responses"
		if c.Request != nil && c.Request.URL != nil {
			endpointPath = common.NormalizeRelayPath(c.Request.URL.Path)
		}
		model.BlockChannelMonitorModelDispatch(channelError.ChannelId, modelName, endpointPath)
	}
	upstreamURLs := common.UpstreamAddresses(c)
	logger.LogError(c, fmt.Sprintf("channel error (channel #%d, status code: %d): %s", channelError.ChannelId, err.StatusCode, common.LocalLogPreview(err.MaskSensitiveErrorWithStatusCode(upstreamURLs...))))
	if ShouldDisableChannel(err) && channelError.AutoBan {
		reason := err.MaskSensitiveErrorWithStatusCode(upstreamURLs...)
		disableInfo := model.ChannelAutoDisableInfo{
			Source:     "keyword",
			Reason:     "automatic_disable_keyword",
			BlockedAt:  common.GetTimestamp(),
			ModelName:  c.GetString("original_model"),
			Sample:     common.LocalLogPreview(reason),
			StatusCode: err.StatusCode,
		}
		if err.StatusCode >= 100 && err.StatusCode <= 599 {
			disableInfo.Source = "http_status"
			disableInfo.Reason = fmt.Sprintf("upstream_http_%d", err.StatusCode)
		} else if types.IsChannelError(err) {
			disableInfo.Source = "channel_error"
			disableInfo.Reason = string(err.GetErrorCode())
		}
		gopool.Go(func() {
			DisableChannelWithInfo(channelError, reason, disableInfo)
		})
	}

	RecordRelayErrorLog(c, channelError.ChannelId, err, relayInfo)
}

// RecordRelayErrorLog writes the error log of a failed relay request when
// error logs are on, and always for a stream the upstream ended without
// output. channelId is 0 for a request that reached no channel.
func RecordRelayErrorLog(c *gin.Context, channelId int, err *types.NewAPIError, relayInfo *relaycommon.RelayInfo) {
	// A stream the upstream ended without output leaves no consume log once
	// it is refunded, so it is logged even with error logs off.
	emptyFailure := relayInfo != nil && relayInfo.StreamStatus.EndedWithoutEvent()
	if (!constant.ErrorLogEnabled && !emptyFailure) || !types.IsRecordErrorLog(err) {
		return
	}
	userId := c.GetInt("id")
	tokenName := c.GetString("token_name")
	modelName := c.GetString("original_model")
	tokenId := c.GetInt("token_id")
	userGroup := c.GetString("group")
	other := model.NewLogOther()
	if c.Request != nil && c.Request.URL != nil {
		other.SetPublic("request_path", c.Request.URL.Path)
	}
	other.SetPublic("error_type", err.GetErrorType())
	other.SetPublic("error_code", err.GetErrorCode())
	other.SetPublic("status_code", err.StatusCode)
	if emptyFailure {
		other.SetPublic("empty_failure", true)
	}
	AppendRelayLogAdminInfo(c, relayInfo, other)
	appendRequestPluginRecord(relayInfo, other)
	AppendResponseModelLogInfo(relayInfo, other)
	AppendTaskPluginContextAuditInfo(c, other)
	startTime := common.GetContextKeyTime(c, constant.ContextKeyRequestStartTime)
	if startTime.IsZero() {
		startTime = time.Now()
	}
	useTimeSeconds := int(time.Since(startTime).Seconds())
	model.RecordErrorLog(c, userId, channelId, modelName, tokenName, err.MaskSensitiveErrorWithStatusCode(common.UpstreamAddresses(c)...), tokenId, useTimeSeconds, common.GetContextKeyBool(c, constant.ContextKeyIsStream), userGroup, other)
}
