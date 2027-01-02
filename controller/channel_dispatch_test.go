package controller

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestDispatchSettingsDistinguishDisabledAndBlockedChannels(t *testing.T) {
	db, logs, monitor := model.DB, model.LOG_DB, *operation_setting.GetChannelMonitorSetting()
	previousGroups := setting.UserUsableGroups2JSONString()
	previousRatios := ratio_setting.GroupRatio2JSONString()
	t.Cleanup(func() {
		model.DB, model.LOG_DB = db, logs
		operation_setting.UpdateChannelMonitorSetting(monitor)
		require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(previousGroups))
		require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(previousRatios))
	})
	require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(`{"default":"Default","alpha":"Public","beta":"Public"}`))
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":1,"alpha":1,"beta":1,"internal":1}`))
	store := setupModelListControllerTestDB(t)
	settings := operation_setting.DefaultChannelMonitorSetting()
	settings.ManualFuseChannelUntil["8"] = time.Now().Add(time.Hour).Unix()
	operation_setting.UpdateChannelMonitorSetting(settings)
	negative := int64(-1)
	rows := []*model.Channel{
		{
			Id: 1, Name: "primary", Group: "alpha, beta", Key: "sensitive-key",
			Models:    "gpt-test",
			OtherInfo: `{"channel_monitor_upstream_model_ratios":{"gpt-test":0.08}}`,
		},
		{Id: 2, Status: common.ChannelStatusManuallyDisabled},
		{Id: 3, Status: common.ChannelStatusAutoDisabled},
		{Id: 4, Priority: &negative},
		{Id: 5, OtherInfo: `{"channel_monitor_manual_block":true}`},
		{Id: 6},
		{Id: 7},
		{Id: 8},
		{Id: 9, Group: "internal"},
	}
	rows[5].SetMonitorTempBlockInfo(model.ChannelMonitorTempBlockInfo{Blocked: true, LastTestError: "private-upstream-error"})
	rows[6].SetMonitorBalance403Info(model.ChannelMonitorBalance403Info{Blocked: true})
	rows[8].SetMonitorBalance403Info(model.ChannelMonitorBalance403Info{Blocked: false, RecoveredAt: 100})
	require.NoError(t, store.Create(&rows).Error)

	route := gin.New()
	route.GET("/settings", GetDispatchSettings)
	w := httptest.NewRecorder()
	route.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/settings", nil))
	require.Equal(t, http.StatusOK, w.Code)
	var response struct {
		Success bool
		Data    struct {
			Channels []map[string]any
			Groups   []string
		}
	}
	require.NoError(t, common.Unmarshal(w.Body.Bytes(), &response))
	require.True(t, response.Success)
	require.Len(t, response.Data.Channels, len(rows))
	assert.Contains(t, response.Data.Groups, "alpha")
	assert.Contains(t, response.Data.Groups, "beta")
	assert.NotContains(t, response.Data.Groups, "internal")
	assert.Equal(t, "priority_blocked", response.Data.Channels[3]["block_reason"])
	assert.Equal(t, "manual_block", response.Data.Channels[4]["block_reason"])
	assert.Equal(t, "rate_limit_429", response.Data.Channels[5]["block_reason"])
	assert.Equal(t, "balance_insufficient", response.Data.Channels[6]["block_reason"])
	assert.Equal(t, "manual_fuse", response.Data.Channels[7]["block_reason"])
	assert.NotContains(t, response.Data.Channels[8], "block_reason")
	assert.Equal(t, 0.08, response.Data.Channels[0]["upstream_ratio"])
	assert.Equal(t, "gpt-test", response.Data.Channels[0]["pricing_model"])
	assert.NotContains(t, response.Data.Channels[1], "upstream_ratio")
	for i, row := range rows {
		channel := response.Data.Channels[i]
		assert.EqualValues(t, row.Id, channel["id"])
		assert.Equal(t, row.Group, channel["group"])
		assert.EqualValues(t, row.Status, channel["status"])
		assert.EqualValues(t, row.GetPriority(), channel["priority"])
		assert.Equal(t, row.Id >= 4 && row.Id <= 8, channel["traffic_blocked"], "channel %d", row.Id)
		assert.NotContains(t, channel, "key")
		assert.NotContains(t, channel, "other_info")
	}
	assert.NotContains(t, w.Body.String(), "sensitive-key")
	assert.NotContains(t, w.Body.String(), "private-upstream-error")
}

func TestDispatchSettingsPersistAndRejectInvalidPool(t *testing.T) {
	original, err := common.Marshal(operation_setting.GetDispatchPolicy())
	require.NoError(t, err)
	options, db, logs := common.OptionMap, model.DB, model.LOG_DB
	common.OptionMap = make(map[string]string)
	t.Cleanup(func() {
		common.OptionMap, model.DB, model.LOG_DB = options, db, logs
		require.NoError(t, operation_setting.LoadDispatchPolicy(string(original)))
	})
	store := setupModelListControllerTestDB(t)
	require.NoError(t, store.AutoMigrate(&model.Option{}, &model.DispatchPriceState{}))
	require.NoError(t, store.Create(&model.Channel{Id: 42, Name: "example", Group: "test-scope", Key: "never-return-this-value"}).Error)
	route := gin.New()
	route.GET("/settings", GetDispatchSettings)
	route.PUT("/settings", SaveDispatchSettings)
	route.GET("/status", GetDispatchStatus)
	perform := func(method, path, body string, want bool) string {
		w := httptest.NewRecorder()
		route.ServeHTTP(w, httptest.NewRequest(method, path, bytes.NewBufferString(body)))
		require.Equal(t, http.StatusOK, w.Code)
		var result struct{ Success bool }
		require.NoError(t, common.Unmarshal(w.Body.Bytes(), &result))
		require.Equal(t, want, result.Success, w.Body.String())
		assert.NotContains(t, w.Body.String(), "never-return-this-value")
		return w.Body.String()
	}
	perform("PUT", "/settings", `{"enabled":true,"groups":["test-scope"],"channels":{"42":{"concurrency":1,"pool":"a"}},"pools":{"a":{"rpm":5}}}`, true)
	require.True(t, operation_setting.GetDispatchPolicy().Applies("test-scope"))
	require.False(t, operation_setting.GetDispatchPolicy().Applies("other"))
	assert.Contains(t, perform("GET", "/settings", "", true), "example")
	assert.Contains(t, perform("GET", "/status", "", true), "effective_concurrency")
	perform("PUT", "/settings", `{"enabled":false,"channels":{"42":{"pool":"missing"}},"pools":{}}`, false)
	perform("PUT", "/settings", `{"enabled":false}`, false)
	var saved model.Option
	require.NoError(t, store.Where(&model.Option{Key: operation_setting.DispatchPolicyKey}).First(&saved).Error)
	parsed, err := operation_setting.ParseDispatchPolicy(saved.Value)
	require.NoError(t, err)
	assert.True(t, parsed.Enabled)
	assert.Equal(t, 1, parsed.Channels["42"].Concurrency)
	assert.Equal(t, parsed, operation_setting.GetDispatchPolicy())
}

func TestDispatchStatusIncludesHealthyDefaultsWithoutSavingLimits(t *testing.T) {
	previous, err := common.Marshal(operation_setting.GetDispatchPolicy())
	require.NoError(t, err)
	db, logs, redis := model.DB, model.LOG_DB, common.RedisEnabled
	t.Cleanup(func() {
		model.DB, model.LOG_DB, common.RedisEnabled = db, logs, redis
		require.NoError(t, operation_setting.LoadDispatchPolicy(string(previous)))
	})
	common.RedisEnabled = false
	store := setupModelListControllerTestDB(t)
	negative := int64(-1)
	require.NoError(t, store.Create([]*model.Channel{
		{Id: 5101, Group: "other, public", Key: "not-in-response"},
		{Id: 5102, Group: "public", Status: common.ChannelStatusManuallyDisabled},
		{Id: 5103, Group: "public", Status: common.ChannelStatusAutoDisabled},
		{Id: 5104, Group: "public", Priority: &negative},
		{Id: 5105, Group: "public", OtherInfo: `{"channel_monitor_manual_block":true}`},
		{Id: 5106, Group: "public-extra"},
		{Id: 5107, Group: "public"},
	}).Error)
	p := operation_setting.DefaultDispatchPolicy()
	p.Enabled = true
	p.Groups = []string{"public"}
	p.Channels["5102"] = operation_setting.DispatchLimit{Concurrency: 6}
	p.Channels["5107"] = operation_setting.DispatchLimit{Concurrency: 8}
	raw, err := common.Marshal(p)
	require.NoError(t, err)
	require.NoError(t, operation_setting.LoadDispatchPolicy(string(raw)))
	route := gin.New()
	route.GET("/status", GetDispatchStatus)
	read := func() map[string]model.DispatchCapacityStatus {
		t.Helper()
		w := httptest.NewRecorder()
		route.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/status", nil))
		require.Equal(t, http.StatusOK, w.Code)
		assert.NotContains(t, w.Body.String(), "not-in-response")
		var result struct {
			Success bool
			Data    struct {
				Capacity map[string]model.DispatchCapacityStatus
			}
		}
		require.NoError(t, common.Unmarshal(w.Body.Bytes(), &result))
		require.True(t, result.Success)
		return result.Data.Capacity
	}
	load := read()
	require.Len(t, load, 2)
	require.Contains(t, load, "5101")
	assert.True(t, load["5101"].StateAvailable)
	assert.Zero(t, load["5101"].EffectiveConcurrency)
	assert.Equal(t, 8, load["5107"].EffectiveConcurrency)
	require.NoError(t, store.Model(&model.Channel{}).Where("id IN ?", []int{5102, 5103}).Update("status", common.ChannelStatusEnabled).Error)
	load = read()
	require.Len(t, load, 4)
	assert.Equal(t, 6, load["5102"].EffectiveConcurrency)
	assert.Contains(t, load, "5103")
	assert.Equal(t, p.Channels, operation_setting.GetDispatchPolicy().Channels)
}

func TestDispatchSettingsAutomaticallyReconcileSharedUpstreamPools(t *testing.T) {
	original, err := common.Marshal(operation_setting.GetDispatchPolicy())
	require.NoError(t, err)
	options, db, logs := common.OptionMap, model.DB, model.LOG_DB
	common.OptionMap = make(map[string]string)
	t.Cleanup(func() {
		common.OptionMap, model.DB, model.LOG_DB = options, db, logs
		require.NoError(t, operation_setting.LoadDispatchPolicy(string(original)))
	})
	store := setupModelListControllerTestDB(t)
	require.NoError(t, store.AutoMigrate(&model.Option{}, &model.DispatchPriceState{}))
	baseURL := "https://shared-upstream.example/v1"
	require.NoError(t, store.Create([]*model.Channel{
		{Id: 81, Type: 2, Name: "shared-a", Key: "shared-key", BaseURL: &baseURL},
		{Id: 82, Type: 2, Name: "shared-b", Key: "shared-key", BaseURL: &baseURL},
	}).Error)

	route := gin.New()
	route.GET("/settings", GetDispatchSettings)
	route.PUT("/settings", SaveDispatchSettings)
	perform := func(method, path string, policy *operation_setting.DispatchPolicy) {
		body, marshalErr := common.Marshal(policy)
		require.NoError(t, marshalErr)
		w := httptest.NewRecorder()
		route.ServeHTTP(w, httptest.NewRequest(method, path, bytes.NewReader(body)))
		require.Equal(t, http.StatusOK, w.Code)
		var response struct{ Success bool }
		require.NoError(t, common.Unmarshal(w.Body.Bytes(), &response))
		require.True(t, response.Success, w.Body.String())
	}

	policy := operation_setting.DefaultDispatchPolicy()
	policy.Enabled = true
	policy.Channels["81"] = operation_setting.DispatchLimit{Concurrency: 12, RPM: 240}
	policy.Channels["82"] = operation_setting.DispatchLimit{Concurrency: 8, RPM: 180}
	perform(http.MethodPut, "/settings", &policy)
	pool := operation_setting.DispatchUpstreamPoolName(operation_setting.DispatchUpstreamIdentity{
		ChannelID: 81, Type: 2, BaseURL: baseURL, Key: "shared-key",
	})
	updated := operation_setting.GetDispatchPolicy()
	require.True(t, updated.AutoPools[pool])
	assert.Equal(t, pool, updated.Channels["81"].Pool)
	assert.Equal(t, pool, updated.Channels["82"].Pool)
	assert.Equal(t, operation_setting.DispatchLimit{Concurrency: 8, RPM: 180}, updated.Pools[pool])

	var beforeGet model.Option
	require.NoError(t, store.Where(&model.Option{Key: operation_setting.DispatchPolicyKey}).First(&beforeGet).Error)
	perform(http.MethodGet, "/settings", nil)
	var afterGet model.Option
	require.NoError(t, store.Where(&model.Option{Key: operation_setting.DispatchPolicyKey}).First(&afterGet).Error)
	assert.Equal(t, beforeGet.Value, afterGet.Value, "reading settings must not trigger reconciliation writes")

	updated = operation_setting.GetDispatchPolicy()
	updated.AutoPoolEnabled = false
	perform(http.MethodPut, "/settings", updated)
	updated = operation_setting.GetDispatchPolicy()
	assert.Empty(t, updated.AutoPools)
	assert.NotContains(t, updated.Pools, pool)
	assert.Empty(t, updated.Channels["81"].Pool)
	assert.Empty(t, updated.Channels["82"].Pool)
}
