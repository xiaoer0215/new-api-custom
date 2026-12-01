package controller

import (
	"context"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/config"
	"github.com/QuantumNous/new-api/setting/perf_metrics_setting"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestDashboardPerformanceUsesAuthenticatedAccount(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "performance.db")), &gorm.Config{})
	require.NoError(t, err)
	original := model.DB
	model.DB = db
	settings := config.GlobalConfig.Get("perf_metrics_setting").(*perf_metrics_setting.PerfMetricsSetting)
	enabled := settings.Enabled
	settings.Enabled = true
	t.Cleanup(func() {
		model.DB = original
		settings.Enabled = enabled
		sqlDB, err := db.DB()
		require.NoError(t, err)
		require.NoError(t, sqlDB.Close())
	})
	require.NoError(t, db.AutoMigrate(&model.UserPerfMetric{}))
	for _, row := range []model.UserPerfMetric{
		{UserId: 11, ModelName: "mine", BucketTs: time.Now().Unix(), RequestCount: 2, SuccessCount: 1},
		{UserId: 12, ModelName: "other-private-model", BucketTs: time.Now().Unix(), RequestCount: 1, SuccessCount: 1},
	} {
		require.NoError(t, model.UpsertUserPerfMetric(&row))
	}
	for _, id := range []int{0, 11} {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Request = httptest.NewRequest(http.MethodGet, "/api/user/self/performance?user_id=12", nil)
		if id > 0 {
			c.Set("id", id)
		}
		GetUserPerfMetricsSummary(c)
		if id == 0 {
			require.Equal(t, http.StatusUnauthorized, w.Code)
			continue
		}
		require.Equal(t, http.StatusOK, w.Code)
		var result struct {
			Success bool `json:"success"`
			Data    struct {
				Models []struct {
					Name string `json:"model_name"`
				} `json:"models"`
			} `json:"data"`
		}
		require.NoError(t, common.Unmarshal(w.Body.Bytes(), &result))
		require.True(t, result.Success)
		require.Len(t, result.Data.Models, 1)
		require.Equal(t, "mine", result.Data.Models[0].Name)
		require.NotContains(t, w.Body.String(), "other-private-model")
	}
}

func TestDashboardUptimePreservesMonitorHistory(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.URL.Path == "/api/status-page/test" {
			w.Write([]byte(`{"publicGroupList":[{"name":"API","monitorList":[{"id":1,"name":"Gateway"}]}]}`))
			return
		}
		w.Write([]byte(`{"heartbeatList":{"1":[{"status":1,"time":"2026-11-20 12:01:00"},{"status":0,"time":"2026-11-20 12:00:00"}]},"uptimeList":{"1_24":0.99}}`))
	}))
	defer server.Close()
	result := fetchGroupData(context.Background(), server.Client(), map[string]any{"url": server.URL, "slug": "test", "categoryName": "Production"})
	require.Len(t, result.Monitors, 1)
	require.Len(t, result.Monitors[0].History, 2)
	require.Equal(t, 1, result.Monitors[0].Status)
	require.Equal(t, 0, result.Monitors[0].History[1].Status)
	require.Equal(t, 0.99, result.Monitors[0].Uptime)
}
