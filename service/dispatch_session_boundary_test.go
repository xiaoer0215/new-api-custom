package service

import (
	"net/http"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestDispatchSessionDisabledKeyRequiresIndependentTurn(t *testing.T) {
	policy := operation_setting.DefaultDispatchPolicy()
	policy.Enabled = true
	channel := &model.Channel{Id: 17001, Key: "example-a\nexample-b"}
	channel.ChannelInfo.IsMultiKey = true
	session := common.GetUUID()
	request := func(body, mode string) *gin.Context {
		c := sessionRequest(t, "/v1/responses", body, session)
		c.Set(common.RequestIdKey, common.GetUUID())
		t.Cleanup(BeginChannelDispatch(c))
		d := CurrentChannelDispatch(c)
		d.Policy, d.AdmittedID, d.Session = &policy, channel.Id, session
		RequestPolicy(c).SessionMode = mode
		return c
	}
	first := request("{}", "prefer")
	original, slot, failure := DispatchChannelKey(first, channel)
	require.Nil(t, failure)
	CompleteDispatch(first, "success", false)
	channel.ChannelInfo.MultiKeyStatusList = map[int]int{slot: common.ChannelStatusManuallyDisabled}
	for _, tc := range []struct{ body, mode string }{
		{`{"previous_response_id":"resp_continuation"}`, "prefer"},
		{`{"input":[{"type":"item_reference","id":"msg_a"}]}`, "prefer"},
		{`{"conversation":"conv_1"}`, "prefer"},
		{"{}", "strict"},
	} {
		c := request(tc.body, tc.mode)
		key, _, failure := DispatchChannelKey(c, channel)
		require.NotNil(t, failure)
		assert.Equal(t, http.StatusServiceUnavailable, failure.StatusCode)
		assert.Empty(t, key)
		assert.Equal(t, "stop", DecideRelayRetry(c, failure, 2).Action)
		CompleteDispatch(c, "cancel", false)
	}
	next := request("{}", "prefer")
	replacement, _, failure := DispatchChannelKey(next, channel)
	require.Nil(t, failure)
	assert.NotEqual(t, original, replacement)
	_, traces := model.DispatchEvents(next.GetString(common.RequestIdKey))
	require.NotEmpty(t, traces)
	assert.Equal(t, "session_key_changed", traces[0].Reason)
	CompleteDispatch(next, "success", false)
	channel.ChannelInfo.MultiKeyStatusList = nil
	continued := request(`{"previous_response_id":"resp_next"}`, "prefer")
	bound, _, failure := DispatchChannelKey(continued, channel)
	require.Nil(t, failure)
	assert.Equal(t, replacement, bound)
}

func TestDispatchDisabledAffinityRebindsOnlyOnSuccess(t *testing.T) {
	db := setupChannelSelectAutoGroupsTest(t)
	useDefaultSessionRules(t)
	const name = "dispatch-disabled-affinity"
	const previous, next = 18001, 18002
	createChannelSelectAutoGroupsChannel(t, db, next, "default", name)
	model.InitChannelCache()
	affinity := operation_setting.GetChannelAffinitySetting()
	affinity.KeepOnChannelDisabled, affinity.SwitchOnSuccess = false, true
	seed := sessionRequest(t, "/v1/responses", "{}", t.Name())
	_, found := GetPreferredChannelByAffinity(seed, name, "default")
	require.False(t, found)
	RecordChannelAffinity(seed, previous)
	t.Cleanup(func() { GetPreferredChannelByAffinity(seed, name, "default"); ClearCurrentChannelAffinityCache(seed) })
	c := sessionRequest(t, "/v1/responses", "{}", t.Name())
	t.Cleanup(BeginChannelDispatch(c))
	ch, _, failure := SelectChannelForRequest(c, name, &RetryParam{Ctx: c, TokenGroup: "default", ModelName: name})
	require.Nil(t, failure)
	require.NotNil(t, ch)
	require.Equal(t, next, ch.Id)
	original, found := GetPreferredChannelByAffinity(seed, name, "default")
	require.True(t, found)
	assert.Equal(t, previous, original)
	RecordChannelAffinity(c, ch.Id)
	updated, found := GetPreferredChannelByAffinity(seed, name, "default")
	require.True(t, found)
	assert.Equal(t, next, updated)
}

func TestDispatchRecordsKnownCacheMissWithoutReplayingWrittenOutput(t *testing.T) {
	c := sessionRequest(t, "/v1/chat/completions", "{}", t.Name())
	c.Set(common.RequestIdKey, common.GetUUID())
	t.Cleanup(BeginChannelDispatch(c))
	d := CurrentChannelDispatch(c)
	policy := operation_setting.DefaultDispatchPolicy()
	policy.Enabled = true
	d.Policy, d.AdmittedID = &policy, 19001
	info := &relaycommon.RelayInfo{RelayFormat: types.RelayFormatOpenAI}
	BeginDispatchAttempt(c, info)
	captureDispatchUsage(c, &dto.Usage{PromptTokens: 12, UsageSource: "upstream"})
	_, err := c.Writer.Write([]byte("output"))
	require.NoError(t, err)
	FinishDispatchAttempt(c, info, nil)
	CompleteDispatch(c, "success", false)
	_, events := model.DispatchEvents(d.RequestID)
	require.Len(t, events, 1)
	require.NotNil(t, events[0].CacheHit)
	assert.False(t, *events[0].CacheHit)
	upstreamErr := types.InitOpenAIError("server_error", http.StatusBadGateway)
	assert.Equal(t, "stop", DecideRelayRetry(c, upstreamErr, 2).Action)
}
