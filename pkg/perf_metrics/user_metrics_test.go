package perfmetrics

import (
	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/config"
	"github.com/QuantumNous/new-api/setting/perf_metrics_setting"
	"github.com/stretchr/testify/require"
	"path/filepath"
	"testing"
	"time"
)

func TestPrivatePerformanceIsolationAndFlush(t *testing.T) {
	t.Setenv("SQL_DSN", "")
	oldDB, oldPath, oldMaster := model.DB, common.SQLitePath, common.IsMasterNode
	oldType, oldLogType := common.MainDatabaseType(), common.LogDatabaseType()
	setting := config.GlobalConfig.Get("perf_metrics_setting").(*perf_metrics_setting.PerfMetricsSetting)
	enabled := setting.Enabled
	setting.Enabled = true
	common.SQLitePath = filepath.Join(t.TempDir(), "private-performance.db")
	common.IsMasterNode = false
	userBuckets.Clear()
	t.Cleanup(func() {
		model.DB = oldDB
		common.SQLitePath = oldPath
		common.IsMasterNode = oldMaster
		common.SetDatabaseTypes(oldType, oldLogType)
		setting.Enabled = enabled
		userBuckets.Clear()
	})
	require.NoError(t, model.InitDB())
	db, err := model.DB.DB()
	require.NoError(t, err)
	t.Cleanup(func() { require.NoError(t, db.Close()) })
	require.NoError(t, model.DB.AutoMigrate(&model.UserPerfMetric{}))
	recordUserSample(Sample{UserId: 11, Model: "personal-model", Success: true, LatencyMs: 2000, OutputTokens: 100, GenerationMs: 1000})
	recordUserSample(Sample{UserId: 11, Model: "personal-model", Success: false, LatencyMs: 4000})
	recordUserSample(Sample{UserId: 12, Model: "another-users-model", Success: true, LatencyMs: 10})
	recordUserSample(Sample{UserId: 0, Model: "unauthenticated", Success: true})
	require.NoError(t, model.UpsertUserPerfMetric(&model.UserPerfMetric{UserId: 11, ModelName: "old-model", BucketTs: time.Now().Add(-48 * time.Hour).Unix(), RequestCount: 1, SuccessCount: 1}))
	before, err := QueryUserSummary(11)
	require.NoError(t, err)
	require.Len(t, before.Models, 1)
	require.Equal(t, "personal-model", before.Models[0].ModelName)
	require.Equal(t, 50.0, before.Summary.SuccessRate)
	require.Equal(t, int64(3000), before.Summary.AvgLatencyMs)
	require.Equal(t, 100.0, before.Summary.AvgTps)
	require.Len(t, before.RequestSuccessSeries, 1)
	require.Equal(t, int64(2), before.RequestSuccessSeries[0].RequestCount)
	require.Equal(t, 50.0, before.RequestSuccessSeries[0].SuccessRate)
	flushUserBuckets()
	after, err := QueryUserSummary(11)
	require.NoError(t, err)
	require.Equal(t, before.Summary, after.Summary)
	require.Equal(t, before.Models, after.Models)
	require.Equal(t, before.RequestSuccessSeries, after.RequestSuccessSeries)
	previousHour := bucketStart(time.Now().Add(-time.Hour).Unix())
	require.NoError(t, model.UpsertUserPerfMetric(&model.UserPerfMetric{UserId: 11, ModelName: "personal-model", BucketTs: previousHour, RequestCount: 8, SuccessCount: 8}))
	multipleHours, err := QueryUserSummary(11)
	require.NoError(t, err)
	require.Equal(t, 90.0, multipleHours.Summary.SuccessRate)
	require.Len(t, multipleHours.RequestSuccessSeries, 2)
	require.Equal(t, 100.0, multipleHours.RequestSuccessSeries[0].SuccessRate)
	require.Equal(t, int64(8), multipleHours.RequestSuccessSeries[0].RequestCount)
	empty, err := QueryUserSummary(13)
	require.NoError(t, err)
	require.Nil(t, empty.Summary)
	require.Empty(t, empty.Models)
	require.Empty(t, empty.RequestSuccessSeries)
	_, err = QueryUserSummary(0)
	require.Error(t, err)
	setting.Enabled = false
	disabled, err := QueryUserSummary(11)
	require.NoError(t, err)
	require.False(t, disabled.Enabled)
	require.Nil(t, disabled.Summary)
}
