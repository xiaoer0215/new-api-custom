package service

import (
	"context"
	"errors"
	"io"
	"maps"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/setting"
	"github.com/gin-gonic/gin"
	"github.com/samber/hot"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func cyberTestContext(t *testing.T, requestID, body, session string, user, token int) *gin.Context {
	t.Helper()
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", strings.NewReader(body))
	c.Request.Header.Set("Content-Type", "application/json")
	c.Request.Header.Set("Session_id", session)
	c.Request.Header.Set("User-Agent", "cyber-regression")
	c.Set("id", user)
	c.Set("username", "cyber-user")
	c.Set("token_id", token)
	c.Set("original_model", "cyber-test-model")
	c.Set(common.RequestIdKey, requestID)
	t.Cleanup(func() { common.CleanupBodyStorage(c) })
	return c
}

func cyberTestPolicy(t *testing.T, values map[string]string) {
	t.Helper()
	require.NoError(t, model.DB.AutoMigrate(&model.Option{}))
	before := maps.Clone(model.CurrentRequestPolicy().Options)
	common.OptionMapRWMutex.Lock()
	previousOptions := common.OptionMap
	common.OptionMap = maps.Clone(before)
	common.OptionMapRWMutex.Unlock()
	t.Cleanup(func() {
		common.OptionMapRWMutex.Lock()
		common.OptionMap = previousOptions
		common.OptionMapRWMutex.Unlock()
	})
	require.NoError(t, model.UpdateRequestPolicyOptions(values))
	t.Cleanup(func() { require.NoError(t, model.UpdateRequestPolicyOptions(before)) })
}

func TestCyberPolicyExactRecognition(t *testing.T) {
	for _, tc := range []struct {
		body string
		hit  bool
	}{
		{`{"error":{"code":"cyber_policy","message":"rejected"}}`, true},
		{`{"response":{"error":{"code":" Cyber_Policy ","message":"rejected"}}}`, true},
		{`{"error":{"code":"content_policy","message":"cyber_policy"}}`, false},
		{`{"error":{"type":"safety_error","message":"high-risk cyber activity"}}`, false},
		{`{"error":{"code":42}}`, false},
		{`{"error":{"code":"cyber_policy"}`, false},
	} {
		c := cyberTestContext(t, "detect", `{}`, "", 1, 1)
		assert.Equal(t, tc.hit, MarkCyberPolicyPayload(c, []byte(tc.body), 400), tc.body)
		assert.Equal(t, tc.hit, GetCyberPolicyMark(c) != nil)
	}
}

func TestCyberHTTPErrorRetainsCodeWithoutOptionalFields(t *testing.T) {
	resp := &http.Response{StatusCode: http.StatusForbidden, Body: io.NopCloser(strings.NewReader(`{"error":{"code":"cyber_policy"}}`))}
	apiErr := RelayErrorHandler(context.Background(), resp, true)
	require.NotNil(t, apiErr)
	assert.Equal(t, CyberPolicyErrorCode, apiErr.GetErrorCode())
	assert.Equal(t, http.StatusForbidden, apiErr.StatusCode)
	assert.True(t, types.IsSkipRetryError(apiErr))
}

func TestCyberSessionEndToEndAndIsolation(t *testing.T) {
	cyberTestPolicy(t, map[string]string{setting.CyberSessionBlockEnabledOption: "true", setting.CyberSessionBlockTTLSecondsOption: "3600", setting.CyberPolicyUserAllowlistOption: ""})
	before, redis := cyberSessions, common.RedisEnabled
	cyberSessions = &cyberSessionCache{memory: hot.NewHotCache[string, int](hot.LRU, 100).WithTTL(time.Hour).Build()}
	common.RedisEnabled = false
	t.Cleanup(func() { cyberSessions = before; common.RedisEnabled = redis })
	body := `{"model":"gpt-test","input":[{"role":"user","content":"first"},{"role":"assistant","content":"unique reply"},{"role":"user","content":"private rejected prompt 67"}]}`
	first := cyberTestContext(t, "cyber-first", body, "session-one", 991, 992)
	require.Nil(t, CheckCyberSession(first))
	refund := &cyberRefundRecorder{}
	info := &relaycommon.RelayInfo{Billing: refund}
	require.True(t, MarkCyberPolicyPayload(first, []byte(`{"type":"response.failed","response":{"error":{"code":"cyber_policy","message":"secret upstream message"},"usage":{"input_tokens":90,"output_tokens":20}}}`), 200))
	PostTextConsumeQuota(first, info, &dto.Usage{PromptTokens: 90, CompletionTokens: 20, TotalTokens: 110}, nil)
	apiErr := NormalizeCyberPolicyError(first, info, nil)
	require.NotNil(t, apiErr)
	assert.Equal(t, CyberPolicyErrorCode, apiErr.GetErrorCode())
	assert.True(t, types.IsSkipRetryError(apiErr))
	assert.Equal(t, 1, refund.refunds)
	assert.Equal(t, 0, refund.settlements)
	assert.False(t, ShouldDisableChannel(apiErr))
	assert.Equal(t, "stop", DecideRelayRetry(first, apiErr, 3).Action)
	assert.False(t, shouldChargeViolationFee(apiErr))
	var logs []model.Log
	require.NoError(t, model.LOG_DB.Where("request_id = ?", "cyber-first").Find(&logs).Error)
	require.Len(t, logs, 1)
	assert.Zero(t, logs[0].Quota)
	assert.Zero(t, logs[0].PromptTokens)
	assert.NotContains(t, logs[0].Other+logs[0].Content, "secret upstream message")
	assert.NotContains(t, logs[0].Other+logs[0].Content, "session-one")
	assert.NotContains(t, logs[0].Other+logs[0].Content, "private rejected prompt 67")
	for _, tc := range []struct {
		name, body, session string
		user, token         int
		blocked             bool
	}{
		{"same explicit session", `{"input":"different"}`, "session-one", 991, 992, true},
		{"rewritten last turn", `{"input":[{"role":"user","content":"first"},{"role":"assistant","content":"unique reply"},{"role":"user","content":"rewritten"}]}`, "new-header", 991, 992, true},
		{"appended history", `{"input":[{"role":"user","content":"first"},{"role":"assistant","content":"unique reply"},{"role":"user","content":"private rejected prompt 67"},{"role":"user","content":"continue"}]}`, "", 991, 992, true},
		{"new conversation", `{"input":"unrelated"}`, "session-two", 991, 992, false},
		{"other token", body, "session-one", 991, 993, false},
		{"other user", body, "session-one", 994, 992, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			c := cyberTestContext(t, "cyber-"+tc.name, tc.body, tc.session, tc.user, tc.token)
			err := CheckCyberSession(c)
			if tc.blocked {
				require.NotNil(t, err)
				assert.Equal(t, http.StatusForbidden, err.StatusCode)
				assert.Equal(t, CyberSessionBlockedErrorCode, err.GetErrorCode())
			} else {
				assert.Nil(t, err)
			}
		})
	}
	require.NoError(t, model.UpdateRequestPolicyOptions(map[string]string{setting.CyberPolicyUserAllowlistOption: "991"}))
	assert.Nil(t, CheckCyberSession(cyberTestContext(t, "cyber-allowed", body, "session-one", 991, 992)))
	require.NoError(t, model.UpdateRequestPolicyOptions(map[string]string{setting.CyberPolicyUserAllowlistOption: "", setting.CyberSessionBlockEnabledOption: "false"}))
	assert.Nil(t, CheckCyberSession(cyberTestContext(t, "cyber-disabled", body, "session-one", 991, 992)))
}

type cyberRefundRecorder struct{ refunds, settlements int }

func (r *cyberRefundRecorder) Refund(*gin.Context)      { r.refunds++ }
func (r *cyberRefundRecorder) Settle(int) error         { r.settlements++; return nil }
func (r *cyberRefundRecorder) GetPreConsumedQuota() int { return 10 }
func (r *cyberRefundRecorder) NeedsRefund() bool        { return r.refunds == 0 }
func (r *cyberRefundRecorder) ReserveBeforeSubmit(int) error {
	return errors.New("cyber rejection must not reserve more quota")
}

func (r *cyberRefundRecorder) Reserve(int) error {
	return errors.New("cyber rejection must not reserve more quota")
}

type cyberUnavailableStore struct{}

func (cyberUnavailableStore) Find(context.Context, []string) (string, error) {
	return "", errors.New("cache unavailable")
}
func (cyberUnavailableStore) Mark(context.Context, []string, time.Duration) error {
	return errors.New("cache unavailable")
}

func TestCyberSessionCacheFailureDoesNotReject(t *testing.T) {
	cyberTestPolicy(t, map[string]string{setting.CyberSessionBlockEnabledOption: "true", setting.CyberPolicyUserAllowlistOption: ""})
	before := cyberSessions
	cyberSessions = cyberUnavailableStore{}
	t.Cleanup(func() { cyberSessions = before })
	assert.Nil(t, CheckCyberSession(cyberTestContext(t, "cyber-cache-failed", `{"input":"hello"}`, "some-session", 991, 992)))
}

func TestCyberTranscriptCanonicalHistoryAndSharedTemplate(t *testing.T) {
	one := deriveCyberTranscriptKeys("user=1|token=2", []byte(`{"input":[{"role":"user","content":"hello"},{"role":"assistant","content":"reply"},{"role":"user","content":"blocked"}]}`))
	two := deriveCyberTranscriptKeys("user=1|token=2", []byte(`{"model":"different","input":[{"content":"hello","role":"user"},{"content":"reply","role":"assistant"},{"content":"blocked","role":"user"}]}`))
	assert.Equal(t, one, two)
	require.NotEmpty(t, one.preLatestUser)
	shared := deriveCyberTranscriptKeys("user=1|token=2", []byte(`{"input":[{"role":"system","content":"shared template"},{"role":"user","content":"blocked"}]}`))
	assert.Empty(t, shared.preLatestUser)
	tools := deriveCyberTranscriptKeys("user=1|token=2", []byte(`{"messages":[{"role":"assistant","content":"tool call"},{"role":"user","content":[{"type":"tool_result","content":"result"}]}]}`))
	assert.Empty(t, tools.preLatestUser)
}
