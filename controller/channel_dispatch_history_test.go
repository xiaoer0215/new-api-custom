package controller

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestGetDispatchHistoryReadsPersistedRequestEvents(t *testing.T) {
	oldDB := model.DB
	t.Cleanup(func() { model.DB = oldDB })
	db := setupModelListControllerTestDB(t)
	require.NoError(t, db.AutoMigrate(&model.DispatchHistoryEvent{}))
	now := time.Now().Unix()
	require.NoError(t, db.Create([]model.DispatchHistoryEvent{
		{At: now, RequestID: "history-request-a", NodeName: "node-a", Group: "test-group", Model: "test-model", ChannelID: 44, Action: "select", Reason: "weighted_draw"},
		{At: now, RequestID: "history-request-b", ChannelID: 45, Action: "select", Reason: "weighted_draw"},
		{At: now, Action: "reject", Reason: "user_rpm"},
	}).Error)

	route := gin.New()
	route.GET("/history", GetDispatchHistory)
	w := httptest.NewRecorder()
	route.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/history?request_id=history-request-a", nil))
	require.Equal(t, http.StatusOK, w.Code)
	var response struct {
		Success bool `json:"success"`
		Data    struct {
			Rejections []model.DispatchHistorySummary `json:"rejections"`
			Traces     []model.DispatchHistoryEvent   `json:"traces"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(w.Body.Bytes(), &response))
	require.True(t, response.Success, w.Body.String())
	require.Len(t, response.Data.Traces, 1)
	assert.Equal(t, "history-request-a", response.Data.Traces[0].RequestID)
	assert.Equal(t, "node-a", response.Data.Traces[0].NodeName)
	require.Len(t, response.Data.Rejections, 1)
	assert.Equal(t, uint64(1), response.Data.Rejections[0].Count)

	bad := httptest.NewRecorder()
	route.ServeHTTP(bad, httptest.NewRequest(http.MethodGet, "/history?request_id="+strings.Repeat("a", 129), nil))
	assert.Equal(t, http.StatusOK, bad.Code)
	var invalid struct{ Success bool }
	require.NoError(t, common.Unmarshal(bad.Body.Bytes(), &invalid))
	assert.False(t, invalid.Success)
	for _, query := range []string{"days=0", "days=31", "action=other", "group=A%0AB", "reason=" + strings.Repeat("r", 49)} {
		bad = httptest.NewRecorder()
		route.ServeHTTP(bad, httptest.NewRequest(http.MethodGet, "/history?"+query, nil))
		require.NoError(t, common.Unmarshal(bad.Body.Bytes(), &invalid))
		assert.False(t, invalid.Success, query)
	}
	filtered := httptest.NewRecorder()
	route.ServeHTTP(filtered, httptest.NewRequest(http.MethodGet, "/history?action=reject&days=7&reason=user_rpm", nil))
	var history struct {
		Success bool                        `json:"success"`
		Data    model.DispatchHistoryResult `json:"data"`
	}
	require.NoError(t, common.Unmarshal(filtered.Body.Bytes(), &history))
	require.True(t, history.Success)
	require.Len(t, history.Data.Traces, 1)
	assert.Equal(t, "user_rpm", history.Data.Traces[0].Reason)
	require.Len(t, history.Data.Trend, 1)
	assert.Equal(t, int64(1), history.Data.Trend[0].Count)
}
