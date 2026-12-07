package controller

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	perfmetrics "github.com/QuantumNous/new-api/pkg/perf_metrics"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestIdleModelProbeRecordsBothOutcomesAndSkipsRecentTraffic(t *testing.T) {
	db := setupModelListControllerTestDB(t)
	require.NoError(t, db.AutoMigrate(&model.Log{}, &model.PerfMetric{}))
	monitor := operation_setting.GetMonitorSetting()
	previousHours := monitor.IdleModelProbeHours
	t.Cleanup(func() { monitor.IdleModelProbeHours = previousHours })
	monitor.IdleModelProbeHours = 6
	assert.Equal(t, 6*time.Hour, (idleModelProbeHandler{}).Interval())
	previous, cached := monitor.IdleModelProbeEnabled, common.MemoryCacheEnabled
	t.Cleanup(func() { monitor.IdleModelProbeEnabled, common.MemoryCacheEnabled = previous, cached })
	common.MemoryCacheEnabled = false
	monitor.IdleModelProbeEnabled = false
	run := func() idleProbeCounts {
		summary, err := (idleModelProbeHandler{}).probe(context.Background(), func(int, int) {})
		require.NoError(t, err)
		return summary
	}
	service.InitHttpClient()
	requests := make(chan string, 10)
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var req dto.GeneralOpenAIRequest
		if err := common.DecodeJson(r.Body, &req); err != nil {
			t.Error(err)
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		requests <- req.Model
		w.Header().Set("Content-Type", "application/json")
		if req.Model == "idle-fail" {
			w.WriteHeader(http.StatusServiceUnavailable)
			_, _ = w.Write([]byte(`{"error":{"message":"unavailable"}}`))
			return
		}
		_, _ = w.Write([]byte(`{"id":"chatcmpl-probe","object":"chat.completion","model":"idle-ok","choices":[{"index":0,"message":{"role":"assistant","content":"OK"},"finish_reason":"stop"}],"usage":{"prompt_tokens":1,"completion_tokens":1,"total_tokens":2}}`))
	}))
	defer upstream.Close()
	names := []string{"idle-ok", "idle-fail", "recent-ok", "recent-fail", "unpriced", "unlisted-group", "disabled-catalog"}
	withModelRatios(t, map[string]float64{"idle-ok": 0, "idle-fail": 1, "recent-ok": 1, "recent-fail": 1, "unlisted-group": 1, "disabled-catalog": 1, "price-only": 1})
	selfUse := operation_setting.SelfUseModeEnabled
	operation_setting.SelfUseModeEnabled = true
	t.Cleanup(func() { operation_setting.SelfUseModeEnabled = selfUse })
	hidden := model.Model{ModelName: "disabled-catalog"}
	require.NoError(t, db.Create(&hidden).Error)
	require.NoError(t, db.Model(&hidden).Update("status", 0).Error)
	require.NoError(t, db.Create(&model.User{Username: "probe", Role: common.RoleRootUser, Group: "default", Status: common.UserStatusEnabled}).Error)
	ch := model.Channel{Name: "probe", BaseURL: &upstream.URL, Type: constant.ChannelTypeOpenAI, Status: common.ChannelStatusEnabled, Key: "test", Models: strings.Join(names, ","), Group: "default,secondary"}
	require.NoError(t, db.Create(&ch).Error)
	for _, name := range names {
		for _, group := range []string{"default", "secondary"} {
			if name == "unlisted-group" && group == "default" {
				continue
			}
			require.NoError(t, db.Create(&model.Ability{ChannelId: ch.Id, Model: name, Group: group, Enabled: true}).Error)
		}
	}
	now := time.Now()
	for _, row := range []model.Log{
		{ModelName: "idle-fail", Type: model.LogTypeError, CreatedAt: now.Add(-6*time.Hour - time.Minute).Unix()},
		{ModelName: "recent-ok", Type: model.LogTypeConsume, CreatedAt: now.Add(-5 * time.Hour).Unix()},
		{ModelName: "recent-fail", Type: model.LogTypeError, CreatedAt: now.Add(-5 * time.Hour).Unix()},
	} {
		require.NoError(t, db.Create(&row).Error)
	}
	assert.Equal(t, idleProbeCounts{}, run())
	monitor.IdleModelProbeEnabled = true
	require.Equal(t, idleProbeCounts{Succeeded: 1, Failed: 1, Skipped: 2}, run())
	require.Len(t, requests, 2)
	assert.ElementsMatch(t, []string{"idle-ok", "idle-fail"}, []string{<-requests, <-requests})
	for name, rate := range map[string]float64{"idle-ok": 100, "idle-fail": 0} {
		result, err := perfmetrics.Query(perfmetrics.QueryParams{Model: name, Group: "default", Hours: 1})
		require.NoError(t, err)
		require.NotNil(t, result.Summary)
		assert.Equal(t, rate, result.Summary.SuccessRate)
	}
	assert.Equal(t, idleProbeCounts{Skipped: 4}, run())
	assert.Empty(t, requests)
}
