package service

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestSelectChannelForRequestRespectsModelCircuit(t *testing.T) {
	db := setupChannelSelectAutoGroupsTest(t)
	const name = "circuit-test"
	const blocked, peer = 2401, 2402
	createChannelSelectAutoGroupsChannel(t, db, blocked, "default", name)
	createChannelSelectAutoGroupsChannel(t, db, peer, "default", name)
	model.InitChannelCache()
	model.BlockChannelMonitorModelDispatch(blocked, name, "/v1/responses")
	t.Cleanup(func() {
		model.ResolveChannelMonitorModelDispatchBlock(blocked, name, time.Now(), "/v1/responses")
		model.ResetChannelDynamicPriorityCache()
	})

	t.Run("a token pin cannot fail over or bypass the circuit", func(t *testing.T) {
		ctx, _ := gin.CreateTestContext(httptest.NewRecorder())
		constraints := GetChannelConstraints(ctx)
		constraints.AddPin(dto.ChannelPin{ChannelId: blocked, Source: dto.PinSourceToken, Rank: dto.PinRankToken, RetryMode: dto.PinRetrySingleAttempt})
		p := &RetryParam{Ctx: ctx, TokenGroup: "default", ModelName: name}
		channel, _, failure := SelectChannelForRequest(ctx, name, p)
		assert.Nil(t, channel)
		require.NotNil(t, failure)
		assert.Equal(t, http.StatusServiceUnavailable, failure.StatusCode)

		constraints.AddPin(dto.ChannelPin{ChannelId: blocked, Source: dto.PinSourceOriginTask, Rank: dto.PinRankOriginTask})
		channel, _, failure = SelectChannelForRequest(ctx, name, p)
		require.Nil(t, failure)
		require.NotNil(t, channel)
		assert.Equal(t, blocked, channel.Id, "an existing task keeps its original owner")
	})

	for _, mode := range []string{"prefer", "strict"} {
		t.Run(mode, func(t *testing.T) {
			affinity := operation_setting.GetChannelAffinitySetting()
			original := *affinity
			t.Cleanup(func() { *affinity = original })
			rule := operation_setting.ChannelAffinityRule{
				Name: t.Name(), SessionMode: mode, ModelRegex: []string{"^circuit-test$"},
				KeySources: []operation_setting.ChannelAffinityKeySource{{Type: "request_header", Key: "X-Session"}},
			}
			affinity.Enabled, affinity.KeepOnChannelDisabled = true, false
			affinity.Rules = []operation_setting.ChannelAffinityRule{rule}
			ctx, _ := gin.CreateTestContext(httptest.NewRecorder())
			ctx.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", nil)
			ctx.Request.Header.Set("X-Session", t.Name())
			_, found := GetPreferredChannelByAffinity(ctx, name, "auto")
			require.False(t, found)
			RecordChannelAffinity(ctx, blocked)
			t.Cleanup(func() { ClearCurrentChannelAffinityCache(ctx) })
			common.SetContextKey(ctx, constant.ContextKeyUserGroup, "default")
			common.SetContextKey(ctx, constant.ContextKeyTokenAutoGroups, []string{"default"})
			channel, _, failure := SelectChannelForRequest(ctx, name, &RetryParam{Ctx: ctx, TokenGroup: "auto", ModelName: name})
			if mode == "strict" {
				assert.Nil(t, channel)
				require.NotNil(t, failure)
				assert.Equal(t, "strict_session_binding_unavailable", failure.Message)
				cached, found := GetPreferredChannelByAffinity(ctx, name, "auto")
				require.True(t, found)
				assert.Equal(t, blocked, cached)
				return
			}
			require.Nil(t, failure)
			require.NotNil(t, channel)
			assert.Equal(t, peer, channel.Id)
		})
	}
}
