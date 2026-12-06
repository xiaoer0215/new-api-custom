package controller

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	perfmetrics "github.com/QuantumNous/new-api/pkg/perf_metrics"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestPricingLastActiveHourAcrossRetentionWindow(t *testing.T) {
	db := setupModelListControllerTestDB(t)
	require.NoError(t, db.AutoMigrate(&model.PerfMetric{}))
	hour := time.Now().UTC().Truncate(time.Hour).Add(-40 * 24 * time.Hour).Unix()
	for _, row := range []model.PerfMetric{
		{ModelName: "old", Group: "default", BucketTs: hour - 3600, RequestCount: 10},
		{ModelName: "old", Group: "default", BucketTs: hour, RequestCount: 1, SuccessCount: 1},
		{ModelName: "old", Group: "default", BucketTs: hour + 600, RequestCount: 3, SuccessCount: 2},
		{ModelName: "old", Group: "private", BucketTs: hour + 300, RequestCount: 100},
		{ModelName: "old", Group: "private", BucketTs: hour + 3600, RequestCount: 100},
		{ModelName: "failed", Group: "default", BucketTs: hour, RequestCount: 1},
	} {
		require.NoError(t, model.UpsertPerfMetric(&row))
	}
	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	c.Request = httptest.NewRequest(http.MethodGet, "/api/perf-metrics/summary?hours=168&group=default&include_last_active_hour=true", nil)
	GetPerfMetricsSummary(c)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var reply struct{ Data perfmetrics.SummaryAllResult }
	require.NoError(t, common.DecodeJson(rec.Body, &reply))
	for _, current := range reply.Data.Models {
		assert.NotContains(t, []string{"old", "failed"}, current.ModelName)
	}
	assert.Equal(t, map[string]perfmetrics.SuccessRatePoint{
		"old": {Ts: hour, SuccessRate: 75}, "failed": {Ts: hour, SuccessRate: 0},
	}, reply.Data.LastActiveHour)
}
