package controller

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestChanshuiEmptyLists(t *testing.T) {
	old, log := model.DB, model.LOG_DB
	t.Cleanup(func() { model.DB, model.LOG_DB = old, log })
	db := openTokenControllerTestDB(t)
	require.NoError(t, db.AutoMigrate(&model.Channel{}, &model.ChannelChanshuiConfig{}, &model.ChannelChanshuiClock{}, &model.ChannelChanshuiAudit{}))
	router := gin.New()
	router.GET("/plans", ChanshuiPlans)
	router.GET("/history", ChanshuiHistory)
	for _, tc := range []struct{ path, field string }{
		{"/plans", "plans"},
		{"/history", "rows"},
	} {
		t.Run(tc.field, func(t *testing.T) {
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, tc.path, nil))
			require.Equal(t, http.StatusOK, rec.Code)
			var response struct {
				Data map[string]any `json:"data"`
			}
			require.NoError(t, common.DecodeJson(rec.Body, &response))
			assert.Equal(t, []any{}, response.Data[tc.field])
		})
	}
}

func TestChanshuiOverviewAndFilteredHistory(t *testing.T) {
	old, log := model.DB, model.LOG_DB
	t.Cleanup(func() { model.DB, model.LOG_DB = old, log })
	db := openTokenControllerTestDB(t)
	require.NoError(t, db.AutoMigrate(&model.Channel{}, &model.ChannelChanshuiAudit{}))
	require.NoError(t, db.Create(&[]model.Channel{{Id: 1, Name: "first"}, {Id: 2, Name: "second"}}).Error)
	for i := 0; i < 13; i++ {
		status := "degraded"
		if i == 11 {
			status = "unknown"
		}
		if i == 12 {
			status = "running"
		}
		require.NoError(t, db.Create(&model.ChannelChanshuiAudit{ChannelID: 1, RequestID: fmt.Sprint(i), Status: status}).Error)
	}
	rows, err := model.ChanshuiOverview(t.Context())
	require.NoError(t, err)
	require.Len(t, rows, 2)
	assert.Empty(t, rows[0].Recent)
	assert.EqualValues(t, 11, rows[1].Degraded)
	assert.EqualValues(t, 12, rows[1].Completed)
	require.Len(t, rows[1].Recent, 10)
	assert.Equal(t, "running", rows[1].Recent[0].Status)
	router := gin.New()
	router.GET("/history", ChanshuiHistory)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/history?channel_id=2", nil))
	require.Equal(t, 200, rec.Code)
	assert.Contains(t, rec.Body.String(), `"total":0`)
	assert.Contains(t, rec.Body.String(), `"rows":[]`)
}

func TestChanshuiScheduleRotation(t *testing.T) {
	old, log := model.DB, model.LOG_DB
	t.Cleanup(func() { model.DB, model.LOG_DB = old, log })
	db := openTokenControllerTestDB(t)
	require.NoError(t, db.AutoMigrate(&model.Channel{}, &model.ChannelChanshuiConfig{}, &model.ChannelChanshuiClock{}, &model.ChannelChanshuiAudit{}))
	for id := 1; id <= 4; id++ {
		require.NoError(t, db.Create(&model.Channel{Id: id, Status: map[bool]int{true: 2, false: 1}[id == 1]}).Error)
		require.NoError(t, db.Create(&model.ChannelChanshuiConfig{ChannelID: id, Enabled: id != 1, IntervalHours: 2}).Error)
	}
	now := time.Unix(100000, 0)
	p, err := claimChanshuiPlan(db, now)
	require.NoError(t, err)
	require.Nil(t, p)
	require.NoError(t, db.Create(&model.ChannelChanshuiClock{ID: 1, Enabled: true, IntervalHours: 2}).Error)
	for _, step := range []struct{ seconds, want int }{
		{0, 2}, {60, 0}, {69, 0}, {70, 3},
		{139, 0}, {140, 4}, {210, 0}, {7200, 2},
	} {
		p, err := claimChanshuiPlan(db, now.Add(time.Duration(step.seconds)*time.Second))
		require.NoError(t, err)
		if step.want == 0 {
			require.Nil(t, p)
			continue
		}
		require.NotNil(t, p)
		require.Equal(t, step.want, p.ChannelID)
		if step.seconds == 0 {
			require.NoError(t, db.Create(&model.ChannelChanshuiAudit{ChannelID: 2, RequestID: "pending", ActiveChannel: &p.ChannelID, Status: "running"}).Error)
		}
		if step.seconds == 70 {
			require.NoError(t, db.Create(&model.ChannelChanshuiAudit{ChannelID: 3, RequestID: "failure", Status: "unknown", Reason: "http_429"}).Error)
		}
		if step.seconds == 140 {
			require.NoError(t, db.Model(&model.ChannelChanshuiAudit{}).Where("channel_id = ?", 2).Update("active_channel", nil).Error)
		}
	}
}
