package service

// Cyber-policy recognition and session blocking follow Wei-Shaw/sub2api.
// See docs/sub2api-cyber.md for the pinned upstream revision and attribution.

import (
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/service/securityaudit"
	"github.com/QuantumNous/new-api/setting"
	"github.com/gin-gonic/gin"
	"github.com/tidwall/gjson"
)

const (
	CyberPolicyErrorCode         types.ErrorCode = "cyber_policy"
	CyberSessionBlockedErrorCode types.ErrorCode = "session_blocked_by_cyber_policy"
	cyberRequestStateKey                         = "cyber_request_state"
	cyberPolicyMarkKey                           = "cyber_policy_mark"
	cyberPolicyFinalizedKey                      = "cyber_policy_finalized"
	cyberSessionBlockedMessage                   = "该会话已被网络安全策略屏蔽，请开启新会话 / This session is blocked by cyber-security policy, please start a new session"
)

type CyberPolicyMark struct {
	Error          types.OpenAIError
	UpstreamStatus int
}

type cyberRequestState struct {
	body    []byte
	policy  setting.CyberPolicy
	logOnly bool
}

// CyberSessionBlockUntil applies the policy snapshot of the rejected request.
// WebSocket connections use the same expiry as persisted session blocks.
func CyberSessionBlockUntil(c *gin.Context) time.Time {
	value, ok := c.Get(cyberRequestStateKey)
	if !ok || c.GetInt("id") <= 0 {
		return time.Time{}
	}
	state := value.(*cyberRequestState)
	if !state.policy.Enabled || state.logOnly {
		return time.Time{}
	}
	return time.Now().Add(time.Duration(state.policy.TTLSeconds) * time.Second)
}

func GetCyberPolicyMark(c *gin.Context) *CyberPolicyMark {
	if c == nil {
		return nil
	}
	value, _ := c.Get(cyberPolicyMarkKey)
	mark, _ := value.(*CyberPolicyMark)
	return mark
}

func MarkCyberPolicyPayload(c *gin.Context, payload []byte, status int) bool {
	mark := detectCyberPolicyPayload(payload, status)
	if mark == nil {
		return false
	}
	if c != nil && GetCyberPolicyMark(c) == nil {
		c.Set(cyberPolicyMarkKey, mark)
	}
	return true
}

func detectCyberPolicyPayload(payload []byte, status int) *CyberPolicyMark {
	if !gjson.ValidBytes(payload) {
		return nil
	}
	code := gjson.GetBytes(payload, "error.code")
	errorPath := "error"
	if !code.Exists() || code.String() == "" {
		code = gjson.GetBytes(payload, "response.error.code")
		errorPath = "response.error"
	}
	if code.Type != gjson.String || !strings.EqualFold(strings.TrimSpace(code.Str), "cyber_policy") {
		return nil
	}
	oai := types.OpenAIError{
		Code: "cyber_policy", Type: gjson.GetBytes(payload, errorPath+".type").String(),
		Message: strings.TrimSpace(gjson.GetBytes(payload, errorPath+".message").String()),
	}
	if oai.Message == "" {
		oai.Message = "Request rejected by upstream cyber-security policy"
	}
	if oai.Type == "" {
		oai.Type = "permission_error"
	}
	return &CyberPolicyMark{Error: oai, UpstreamStatus: status}
}

func CyberPolicyErrorFromPayload(c *gin.Context, payload []byte, status int) *types.NewAPIError {
	mark := detectCyberPolicyPayload(payload, status)
	if mark == nil {
		return nil
	}
	if c != nil && GetCyberPolicyMark(c) == nil {
		c.Set(cyberPolicyMarkKey, mark)
	}
	if status < 400 || status > 599 {
		status = http.StatusBadRequest
	}
	return types.WithOpenAIError(mark.Error, status, types.ErrOptionWithSkipRetry())
}

func IsCyberPolicyError(err *types.NewAPIError) bool {
	if err == nil {
		return false
	}
	return strings.EqualFold(strings.TrimSpace(string(err.GetErrorCode())), "cyber_policy") || err.GetErrorCode() == CyberSessionBlockedErrorCode
}

// CheckCyberSession runs after authentication and validation, before reservation.
// Cache errors fail open; a malformed request body remains a validation error.
func CheckCyberSession(c *gin.Context) *types.NewAPIError {
	policy := model.CurrentRequestPolicy().Cyber
	_, logOnly := policy.AllowlistedUsers[c.GetInt("id")]
	state := &cyberRequestState{policy: policy, logOnly: logOnly}
	c.Set(cyberRequestStateKey, state)
	if !policy.Enabled || logOnly || c.GetInt("id") <= 0 {
		return nil
	}
	storage, err := common.GetBodyStorage(c)
	if err != nil {
		return types.NewErrorWithStatusCode(err, types.ErrorCodeReadRequestBodyFailed, http.StatusBadRequest, types.ErrOptionWithSkipRetry())
	}
	state.body, err = storage.Bytes()
	if err != nil {
		return types.NewErrorWithStatusCode(err, types.ErrorCodeReadRequestBodyFailed, http.StatusBadRequest, types.ErrOptionWithSkipRetry())
	}
	key, err := findCyberSessionBlocked(c, state.body)
	if err != nil {
		logger.LogWarn(c, fmt.Sprintf("cyber session lookup failed: %v", err))
		return nil
	}
	if key == "" {
		return nil
	}
	return RejectCyberSession(c, key)
}

func RejectCyberSession(c *gin.Context, key string) *types.NewAPIError {
	RequestPolicy(c).AddEvent(PolicyEvent{
		Status: http.StatusForbidden, ErrorCode: string(CyberSessionBlockedErrorCode), ErrorSource: "local",
		Decision: PolicyDecision{Action: "stop", Reason: "cyber_session_blocked", Source: "cyber_policy"}, Health: "unchanged",
	})
	other := model.NewLogOther()
	other.MergePublic(map[string]any{"cyber_policy": true, "error_code": CyberSessionBlockedErrorCode, "status_code": http.StatusForbidden, "source": "local"})
	other.SetAdmin("cyber_session_block_key", key)
	AppendRelayLogAdminInfo(c, nil, other)
	model.RecordErrorLog(c, c.GetInt("id"), 0, c.GetString("original_model"), c.GetString("token_name"), "Request rejected locally: session_blocked_by_cyber_policy", c.GetInt("token_id"), 0, common.GetContextKeyBool(c, constant.ContextKeyIsStream), c.GetString("group"), other)
	return types.WithOpenAIError(types.OpenAIError{Code: string(CyberSessionBlockedErrorCode), Type: "permission_error", Message: cyberSessionBlockedMessage}, http.StatusForbidden, types.ErrOptionWithSkipRetry(), types.ErrOptionWithNoRecordErrorLog())
}

// FinalizeCyberPolicy refunds once, saves hashes and records one zero-charge row.
// Raw prompts, session IDs, upstream bodies and messages never enter the log.
func FinalizeCyberPolicy(c *gin.Context, info *relaycommon.RelayInfo) bool {
	mark := GetCyberPolicyMark(c)
	if mark == nil {
		return false
	}
	if c.GetBool(cyberPolicyFinalizedKey) {
		return true
	}
	c.Set(cyberPolicyFinalizedKey, true)
	securityaudit.RecordCyberHit(c)
	var keys []string
	logOnly := false
	if value, ok := c.Get(cyberRequestStateKey); ok {
		state := value.(*cyberRequestState)
		logOnly = state.logOnly
		if state.policy.Enabled && !logOnly && c.GetInt("id") > 0 {
			keys = markCyberSessionBlocked(c, state)
		}
	}
	if info != nil {
		info.PerformanceBusinessRejection = true
		info.StreamStatus.MarkFailed("cyber_policy", mark.Error.Type, mark.UpstreamStatus)
		if info.Billing != nil {
			info.Billing.Refund(c)
		}
	}
	RequestPolicy(c).AddEvent(PolicyEvent{
		ChannelID: c.GetInt("channel_id"), Status: mark.UpstreamStatus, ErrorCode: string(CyberPolicyErrorCode), ErrorSource: "upstream",
		Decision: PolicyDecision{Action: "stop", Reason: "cyber_policy", Source: "cyber_policy"}, Health: "unchanged",
	})
	other := model.NewLogOther()
	other.MergePublic(map[string]any{"cyber_policy": true, "error_code": CyberPolicyErrorCode, "status_code": mark.UpstreamStatus, "cyber_log_only": logOnly})
	other.SetAdmin("cyber_session_block_keys", keys)
	AppendRelayLogAdminInfo(c, info, other)
	started := common.GetContextKeyTime(c, constant.ContextKeyRequestStartTime)
	elapsed := 0
	if !started.IsZero() {
		elapsed = int(time.Since(started).Seconds())
	}
	model.RecordErrorLog(c, c.GetInt("id"), c.GetInt("channel_id"), c.GetString("original_model"), c.GetString("token_name"), "Upstream rejected request: cyber_policy (no charge)", c.GetInt("token_id"), elapsed, common.GetContextKeyBool(c, constant.ContextKeyIsStream), c.GetString("group"), other)
	return true
}

func NormalizeCyberPolicyError(c *gin.Context, info *relaycommon.RelayInfo, err *types.NewAPIError) *types.NewAPIError {
	if err != nil && IsCyberPolicyError(err) && err.GetErrorCode() != CyberSessionBlockedErrorCode && GetCyberPolicyMark(c) == nil {
		oai := err.ToOpenAIError()
		oai.Code = "cyber_policy"
		c.Set(cyberPolicyMarkKey, &CyberPolicyMark{Error: oai, UpstreamStatus: err.StatusCode})
	}
	if !FinalizeCyberPolicy(c, info) {
		return err
	}
	mark := GetCyberPolicyMark(c)
	status := mark.UpstreamStatus
	if status < 400 || status > 599 {
		status = http.StatusBadRequest
	}
	return types.WithOpenAIError(mark.Error, status, types.ErrOptionWithSkipRetry(), types.ErrOptionWithNoRecordErrorLog())
}
