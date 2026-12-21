package service

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestDispatchAfterInterruptedConversation(t *testing.T) {
	db := setupChannelSelectAutoGroupsTest(t)
	useDefaultSessionRules(t)
	const name = "dispatch-conversation"
	const primary, standby = 2531, 2532
	createChannelSelectAutoGroupsChannel(t, db, primary, "default", name)
	createChannelSelectAutoGroupsChannel(t, db, standby, "vip", name)
	model.InitChannelCache()
	monitor := operation_setting.GetChannelMonitorSetting()
	saved := *monitor
	monitor.DynamicPriorityEnabled = true
	t.Cleanup(func() { *monitor = saved; model.ResetChannelDynamicPriorityCache() })
	choose := func(body string, crossGroup bool, expected int) *gin.Context {
		t.Helper()
		c := sessionRequest(t, "/v1/responses", body, t.Name())
		common.SetContextKey(c, constant.ContextKeyUserGroup, "default")
		common.SetContextKey(c, constant.ContextKeyTokenAutoGroups, []string{"default", "vip"})
		common.SetContextKey(c, constant.ContextKeyTokenCrossGroupRetry, crossGroup)
		defer BeginChannelDispatch(c)()
		ch, _, failure := SelectChannelForRequest(c, name, &RetryParam{Ctx: c, TokenGroup: "auto", ModelName: name})
		require.Nil(t, failure)
		require.NotNil(t, ch)
		require.Equal(t, expected, ch.Id)
		return c
	}
	first := choose(`{"input":"hello"}`, true, primary)
	RecordChannelAffinity(first, primary)
	session := ChannelDispatchSession(first)
	require.NotEmpty(t, session)
	t.Cleanup(func() { recentDispatchFailures.Delete(session) })
	t.Cleanup(func() { GetPreferredChannelByAffinity(first, name, "auto"); ClearCurrentChannelAffinityCache(first) })
	again := choose(`{"input":"again"}`, true, primary)
	NoteDispatchFailure(again, primary)
	choose(`{"input":"continue","previous_response_id":"resp_1"}`, true, primary)
	choose(`{"input":"same group only"}`, false, primary)
	moved := choose(`{"input":"new turn"}`, true, standby)
	id, ok := GetPreferredChannelByAffinity(first, name, "auto")
	require.True(t, ok)
	assert.Equal(t, primary, id, "selection alone must not replace the binding")
	RecordChannelAffinity(moved, standby)
	choose(`{"input":"stay here"}`, true, standby)
}
