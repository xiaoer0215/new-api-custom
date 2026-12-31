package service

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/alicebob/miniredis/v2"
	"github.com/gin-gonic/gin"
	"github.com/go-redis/redis/v8"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestDispatchGatewayRejectionRecordedOnceBeforeChannelSelection(t *testing.T) {
	original, err := common.Marshal(operation_setting.GetDispatchPolicy())
	require.NoError(t, err)
	t.Cleanup(func() { require.NoError(t, operation_setting.LoadDispatchPolicy(string(original))) })
	policy := operation_setting.DefaultDispatchPolicy()
	policy.Enabled = true
	data, err := common.Marshal(policy)
	require.NoError(t, err)
	require.NoError(t, operation_setting.LoadDispatchPolicy(string(data)))
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/chat/completions", nil)
	c.Request.Header.Set("Authorization", "Bearer private-test-value")
	c.Set(common.RequestIdKey, "test-reject-before-channel-"+common.GetUUID())
	common.SetContextKey(c, constant.ContextKeyUsingGroup, "group-b")
	RecordGatewayRejection(c, "ip_restricted", http.StatusForbidden)
	RecordGatewayRejection(c, "access_denied", http.StatusForbidden)
	_, events := model.DispatchEvents(c.GetString(common.RequestIdKey))
	require.Len(t, events, 1)
	assert.Equal(t, "ip_restricted", events[0].Reason)
	assert.Equal(t, "access", events[0].Stage)
	assert.Equal(t, http.StatusForbidden, events[0].HTTPStatus)
	assert.Equal(t, "group-b", events[0].Group)
	assert.Zero(t, events[0].ChannelID)
	data, err = common.Marshal(events)
	require.NoError(t, err)
	assert.NotContains(t, string(data), "private-test-value")
}

func TestDispatchSharedStateUnavailableFailsClosed(t *testing.T) {
	err := DispatchAdmissionError("shared_state_unavailable")
	require.NotNil(t, err)
	assert.Equal(t, http.StatusServiceUnavailable, err.StatusCode)
	assert.True(t, types.IsSkipRetryError(err))
}

func TestAttachDispatchLeaseContextToRelayRequest(t *testing.T) {
	server := miniredis.RunT(t)
	oldEnabled, oldClient := common.RedisEnabled, common.RDB
	client := redis.NewClient(&redis.Options{Addr: server.Addr()})
	common.RedisEnabled, common.RDB = true, client
	t.Cleanup(func() {
		_ = client.Close()
		common.RedisEnabled, common.RDB = oldEnabled, oldClient
	})

	policy := operation_setting.DefaultDispatchPolicy()
	policy.Enabled = true
	policy.CapacityEnabled = true
	policy.RecoveryEnabled = false
	policy.TraceEnabled = false
	policy.Channels["77"] = operation_setting.DispatchLimit{Concurrency: 1}
	policy.Channels["78"] = operation_setting.DispatchLimit{Concurrency: 1}
	parent, cancel := context.WithCancel(t.Context())
	defer cancel()
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequestWithContext(parent, http.MethodPost, "/v1/chat/completions", nil)
	cleanup := BeginChannelDispatch(c)
	defer cleanup()
	request := CurrentChannelDispatch(c)
	request.Policy = &policy
	require.Empty(t, request.Admit(77, false))
	AttachDispatchLeaseContext(c)
	first := c.Request.Context()
	require.Same(t, request.Lease.Context(), first)
	upstreamErr := types.WithOpenAIError(types.OpenAIError{Code: "unsupported_model", Message: "not available"}, http.StatusBadRequest)
	FinishDispatchRelay(c, upstreamErr)
	assert.ErrorIs(t, first.Err(), context.Canceled)
	assert.Same(t, parent, c.Request.Context())
	require.Equal(t, "retry", DecideRelayRetry(c, upstreamErr, 1).Action)

	require.Empty(t, request.Admit(78, false))
	AttachDispatchLeaseContext(c)
	second := c.Request.Context()
	require.NoError(t, second.Err())
	CompleteDispatch(c, "success", false)
	assert.ErrorIs(t, second.Err(), context.Canceled)
	assert.NoError(t, c.Request.Context().Err(), "successful submission must not look canceled")

	require.Empty(t, request.Admit(77, false))
	AttachDispatchLeaseContext(c)
	cancel()
	FinishDispatchRelay(c, upstreamErr)
	assert.ErrorIs(t, c.Request.Context().Err(), context.Canceled)
	assert.Equal(t, "stop", DecideRelayRetry(c, upstreamErr, 1).Action)
}
