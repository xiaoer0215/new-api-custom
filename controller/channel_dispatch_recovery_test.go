package controller

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestChannelTestRecoversOnlySuccessfulCandidate(t *testing.T) {
	previousDB, previousLogDB := model.DB, model.LOG_DB
	db := setupModelListControllerTestDB(t)
	require.NoError(t, db.AutoMigrate(&model.Log{}))
	previousConsumeLog := common.LogConsumeEnabled
	common.LogConsumeEnabled = false
	setting := operation_setting.GetChannelMonitorSetting()
	previousSetting := *setting
	setting.DynamicPriorityEnabled = false
	t.Cleanup(func() {
		model.DB, model.LOG_DB = previousDB, previousLogDB
		common.LogConsumeEnabled = previousConsumeLog
		*setting = previousSetting
		model.ResetChannelDynamicPriorityCache()
	})
	withModelRatios(t, map[string]float64{"gpt-4o-mini": 1, "gpt-4o": 1})
	service.InitHttpClient()
	user := model.User{Username: "dispatch-recovery", Group: "default", Status: common.UserStatusEnabled}
	require.NoError(t, db.Create(&user).Error)

	t.Run("only a matching Responses tool probe restores tool dispatch", func(t *testing.T) {
		const name = "gpt-4o"
		channel := &model.Channel{
			Type: constant.ChannelTypeOpenAI, Status: common.ChannelStatusEnabled,
			Name: "tool recovery", Group: "default", Key: "test-key", Models: name + ",gpt-4o-mini",
			TestModel: common.GetPointer("gpt-4o-mini"),
		}
		paths := make(chan string, 2)
		upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			paths <- r.URL.Path
			w.Header().Set("Content-Type", "application/json")
			if r.URL.Path == "/v1/chat/completions" {
				_, _ = w.Write([]byte(`{"id":"chat","object":"chat.completion","model":"gpt-4o","choices":[{"message":{"role":"assistant","content":"hi"},"finish_reason":"stop"}],"usage":{"prompt_tokens":1,"completion_tokens":1,"total_tokens":2}}`))
				return
			}
			var request struct {
				Model string `json:"model"`
				Input []struct {
					Type   string `json:"type"`
					CallID string `json:"call_id"`
				} `json:"input"`
			}
			if !assert.NoError(t, common.DecodeJson(r.Body, &request)) {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			assert.Equal(t, name, request.Model)
			if assert.Len(t, request.Input, 3) {
				assert.Equal(t, "function_call", request.Input[1].Type)
				assert.NotEmpty(t, request.Input[1].CallID)
				assert.Equal(t, "function_call_output", request.Input[2].Type)
				assert.Equal(t, request.Input[1].CallID, request.Input[2].CallID)
			}
			_, _ = w.Write([]byte(`{"id":"resp_probe","status":"completed","output":[{"type":"message","role":"assistant","content":[{"type":"output_text","text":"ok"}]}],"usage":{"input_tokens":1,"output_tokens":1,"total_tokens":2}}`))
		}))
		t.Cleanup(upstream.Close)
		channel.BaseURL = &upstream.URL
		require.NoError(t, db.Create(channel).Error)
		model.BlockChannelMonitorModelDispatch(channel.Id, name, "/v1/responses")
		t.Cleanup(func() {
			model.ResolveChannelMonitorModelDispatchBlock(channel.Id, name, time.Now(), "/v1/responses")
		})
		chat := testChannelWithFallback(context.Background(), channel, user.Id, name, string(constant.EndpointTypeOpenAI), false)
		require.NoError(t, chat.result.localErr)
		require.Nil(t, chat.result.newAPIError)
		require.True(t, model.IsChannelMonitorModelCircuitOpen(channel.Id, name))
		summary := testOneChannelForHealthCheck(context.Background(), channel, user.Id, false, 10000000)
		require.Equal(t, 1, summary.Succeeded)
		require.Len(t, paths, 2)
		assert.Equal(t, "/v1/chat/completions", <-paths)
		assert.Equal(t, "/v1/responses", <-paths)
		assert.False(t, model.IsChannelMonitorModelCircuitOpen(channel.Id, name))
	})

	for _, tc := range []struct {
		name          string
		requested     string
		fallback      bool
		fail          bool
		newFailure    bool
		wantRecovered bool
	}{
		{name: "manual success", requested: "gpt-4o", wantRecovered: true},
		{name: "fallback succeeds for a different model", fallback: true, wantRecovered: true},
		{name: "failed probe keeps pause", requested: "gpt-4o", fail: true},
		{name: "new failure during old probe keeps pause", requested: "gpt-4o", newFailure: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			channel := &model.Channel{
				Type: constant.ChannelTypeOpenAI, Status: common.ChannelStatusEnabled,
				Name: tc.name, Group: "default", Key: "test-key", Models: "gpt-4o-mini,gpt-4o",
				TestModel: common.GetPointer("gpt-4o-mini"),
			}
			testedModels := make(chan string, 2)
			upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				var request dto.GeneralOpenAIRequest
				if !assert.NoError(t, common.DecodeJson(r.Body, &request)) {
					w.WriteHeader(http.StatusBadRequest)
					return
				}
				testedModels <- request.Model
				w.Header().Set("Content-Type", "application/json")
				if tc.fallback && request.Model == "gpt-4o-mini" {
					w.WriteHeader(http.StatusNotFound)
					_, _ = w.Write([]byte(`{"error":{"message":"model not found","code":"model_not_found"}}`))
					return
				}
				if tc.fail {
					w.WriteHeader(http.StatusBadGateway)
					_, _ = w.Write([]byte(`{"error":{"message":"upstream failed"}}`))
					return
				}
				if tc.newFailure {
					model.BlockChannelMonitorModelDispatch(channel.Id, request.Model, r.URL.Path)
				}
				_, _ = w.Write([]byte(`{"id":"test-response","object":"chat.completion","model":"gpt-4o","choices":[{"index":0,"message":{"role":"assistant","content":"hi"},"finish_reason":"stop"}],"usage":{"prompt_tokens":1,"completion_tokens":1,"total_tokens":2}}`))
			}))
			defer upstream.Close()
			channel.BaseURL = &upstream.URL
			require.NoError(t, db.Create(channel).Error)
			for _, name := range channel.GetModels() {
				model.BlockChannelMonitorModelDispatch(channel.Id, name, "/v1/chat/completions")
			}
			t.Cleanup(func() {
				for _, name := range channel.GetModels() {
					model.ResolveChannelMonitorModelDispatchBlock(channel.Id, name, time.Now(), "/v1/chat/completions")
				}
			})

			execution := testChannelWithFallback(context.Background(), channel, user.Id, tc.requested, "", false)

			if tc.fail {
				require.NotNil(t, execution.result.newAPIError)
			} else {
				require.NoError(t, execution.result.localErr)
				require.Nil(t, execution.result.newAPIError)
			}
			assert.Equal(t, !tc.wantRecovered, model.IsChannelMonitorModelCircuitOpen(channel.Id, "gpt-4o"))
			assert.True(t, model.IsChannelMonitorModelCircuitOpen(channel.Id, "gpt-4o-mini"))
			if tc.fallback {
				require.Len(t, testedModels, 2)
				assert.Equal(t, "gpt-4o-mini", <-testedModels)
				assert.Equal(t, "gpt-4o", <-testedModels)
				assert.True(t, execution.testModelSwitched)
			} else {
				require.Len(t, testedModels, 1)
				assert.Equal(t, "gpt-4o", <-testedModels)
			}
		})
	}
}

func TestAutomaticChannelRecoveryIncludesPausedModelsAndSkipsManualBlocks(t *testing.T) {
	previousDB, previousLogDB := model.DB, model.LOG_DB
	model.DB, model.LOG_DB = nil, nil
	setting := operation_setting.GetChannelMonitorSetting()
	previousSetting := *setting
	setting.ManualFuseChannelUntil = map[string]int64{"507": time.Now().Add(time.Minute).Unix()}
	model.ResetChannelDynamicPriorityCache()
	t.Cleanup(func() {
		model.DB, model.LOG_DB = previousDB, previousLogDB
		*setting = previousSetting
		model.ResetChannelDynamicPriorityCache()
	})
	channels := []*model.Channel{
		{Id: 501, Status: common.ChannelStatusEnabled},
		{Id: 502, Status: common.ChannelStatusEnabled},
		{Id: 503, Status: common.ChannelStatusAutoDisabled},
		{Id: 504, Status: common.ChannelStatusManuallyDisabled},
		{Id: 505, Status: common.ChannelStatusEnabled, Priority: common.GetPointer(int64(-1))},
		{Id: 506, Status: common.ChannelStatusEnabled, OtherInfo: `{"channel_monitor_manual_block":true}`},
		{Id: 507, Status: common.ChannelStatusEnabled},
		nil,
	}
	for _, channel := range channels[1:7] {
		model.BlockChannelMonitorModelDispatch(channel.Id, "gpt-4o", "/v1/responses")
		t.Cleanup(func() {
			model.ResolveChannelMonitorModelDispatchBlock(channel.Id, "gpt-4o", time.Now(), "/v1/responses")
		})
	}

	selected := selectChannelsForAutomaticTest(channels, operation_setting.ChannelTestModePassiveRecovery)
	assert.Equal(t, []*model.Channel{channels[1], channels[2]}, selected)
	selected = selectChannelsForAutomaticTest(channels, operation_setting.ChannelTestModeScheduledAll)
	assert.Equal(t, []*model.Channel{channels[0], channels[1], channels[2]}, selected)
}
