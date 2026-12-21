package controller

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestStatusReportsEffectiveLogRange(t *testing.T) {
	consoleTestDB(t)
	settings := operation_setting.GetLogSetting()
	old := settings.MaxRangeDays
	t.Cleanup(func() { settings.MaxRangeDays = old })
	for _, tc := range []struct{ configured, expected int }{{7, 7}, {0, 1}} {
		settings.MaxRangeDays = tc.configured
		response := httptest.NewRecorder()
		ctx, _ := gin.CreateTestContext(response)
		ctx.Request = httptest.NewRequest(http.MethodGet, "/api/status", nil)
		GetStatus(ctx)
		var payload struct{ Data map[string]any }
		require.NoError(t, common.Unmarshal(response.Body.Bytes(), &payload))
		assert.Equal(t, float64(tc.expected), payload.Data["log_max_range_days"])
	}
}

func TestSelfOverviewRangeAndEmptyResults(t *testing.T) {
	db := consoleTestDB(t)
	require.NoError(t, db.AutoMigrate(&model.QuotaData{}))
	model.CacheQuotaDataLock.Lock()
	oldCache := model.CacheQuotaData
	model.CacheQuotaData = make(map[string]*model.QuotaData)
	model.CacheQuotaDataLock.Unlock()
	t.Cleanup(func() {
		model.CacheQuotaDataLock.Lock()
		model.CacheQuotaData = oldCache
		model.CacheQuotaDataLock.Unlock()
	})
	logSetting := operation_setting.GetLogSetting()
	oldDays := logSetting.MaxRangeDays
	t.Cleanup(func() { logSetting.MaxRangeDays = oldDays })

	for _, tc := range []struct {
		name    string
		handler gin.HandlerFunc
		maxDays int
	}{{"activity", GetUserActivity, 366}, {"token breakdown", GetUserTokenBreakdown, 31}} {
		t.Run(tc.name, func(t *testing.T) {
			logSetting.MaxRangeDays = 400
			const start = 3600
			query := fmt.Sprintf("start_timestamp=%d&end_timestamp=%d", start, start+tc.maxDays*86400)
			rejected := callLogHandler(t, tc.handler, 0, common.RoleCommonUser, query)[0]
			assert.Equal(t, false, rejected["success"])
			for _, invalid := range []string{"", "start_timestamp=x&end_timestamp=7200", "start_timestamp=3600&end_timestamp=0", "start_timestamp=7200&end_timestamp=3600"} {
				assert.Equal(t, false, callLogHandler(t, tc.handler, 11, common.RoleCommonUser, invalid)[0]["success"], invalid)
			}
			empty := callLogHandler(t, tc.handler, 11, common.RoleCommonUser, query)[0]
			require.Equal(t, true, empty["success"])
			assert.Equal(t, []any{}, empty["data"])

			tooLong := fmt.Sprintf("start_timestamp=%d&end_timestamp=%d", start, start+tc.maxDays*86400+1)
			overLimit := callLogHandler(t, tc.handler, 11, common.RoleCommonUser, tooLong)[0]
			assert.Equal(t, false, overLimit["success"])
			assert.Equal(t, map[string]any{"days": float64(tc.maxDays)}, overLimit["message_params"])
			logSetting.MaxRangeDays = 3
			restricted := callLogHandler(t, tc.handler, 11, common.RoleAdminUser, query)[0]
			assert.Equal(t, false, restricted["success"])
			assert.Equal(t, map[string]any{"days": 3.0}, restricted["message_params"])
		})
	}
}
