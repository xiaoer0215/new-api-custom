package controller

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestLogCleanupPreviewRequiresMatchingActorCutoffAndCount(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	t.Cleanup(func() { assert.NoError(t, sqlDB.Close()) })
	useLogExportDatabases(t, db, db, common.DatabaseTypeSQLite, common.DatabaseTypeSQLite)
	require.NoError(t, db.AutoMigrate(&model.Log{}, &model.SystemTask{}, &model.SystemTaskLock{}))
	cutoff := time.Now().Add(-120 * 24 * time.Hour).Unix()
	require.NoError(t, db.Create([]model.Log{{CreatedAt: cutoff - 1, Content: "中文"}, {CreatedAt: cutoff}}).Error)
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Set("id", 1)
	c.Request = httptest.NewRequest(http.MethodGet, "/preview?target_timestamp="+strconv.FormatInt(cutoff, 10), nil)
	PreviewLogCleanup(c)
	var preview struct {
		Success bool
		Data    logCleanupConfirmation
	}
	require.NoError(t, common.Unmarshal(w.Body.Bytes(), &preview))
	require.True(t, preview.Success)
	assert.EqualValues(t, 1, preview.Data.ExpectedRows)
	assert.Positive(t, preview.Data.EstimatedBytes)
	body, err := common.Marshal(preview.Data)
	require.NoError(t, err)
	confirm := func(actor int, target int64, want bool) {
		t.Helper()
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Set("id", actor)
		c.Request = httptest.NewRequest(http.MethodPost, "/cleanup?target_timestamp="+strconv.FormatInt(target, 10), bytes.NewReader(body))
		CreateLogCleanupSystemTask(c)
		var result struct{ Success bool }
		require.NoError(t, common.Unmarshal(w.Body.Bytes(), &result))
		require.Equal(t, want, result.Success, w.Body.String())
	}
	confirm(2, cutoff, false)
	confirm(1, cutoff-1, false)
	require.NoError(t, db.Create(&model.Log{CreatedAt: cutoff - 20, Content: "concurrent"}).Error)
	confirm(1, cutoff, false)
	var rows int64
	require.NoError(t, db.Model(&model.Log{}).Count(&rows).Error)
	require.EqualValues(t, 3, rows)
	require.NoError(t, db.Model(&model.Log{}).Where("content = ?", "concurrent").Update("created_at", cutoff).Error)
	confirm(1, cutoff, true)
	task, err := model.GetActiveSystemTask(model.SystemTaskTypeLogCleanup)
	require.NoError(t, err)
	require.NotNil(t, task)
	assert.Contains(t, task.Payload, `"operator_id":1`)
}

func TestSystemTaskListFiltersAndPaginationResponse(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	previousDB := model.DB
	model.DB = db
	t.Cleanup(func() {
		model.DB = previousDB
		require.NoError(t, sqlDB.Close())
	})
	require.NoError(t, db.AutoMigrate(&model.SystemTask{}))
	require.NoError(t, db.Create(&[]model.SystemTask{
		{TaskID: "older", Type: model.SystemTaskTypeModelUpdate, Status: model.SystemTaskStatusFailed},
		{TaskID: "newer", Type: model.SystemTaskTypeModelUpdate, Status: model.SystemTaskStatusFailed},
		{TaskID: "other-status", Type: model.SystemTaskTypeModelUpdate, Status: model.SystemTaskStatusSucceeded},
		{TaskID: "other-type", Type: model.SystemTaskTypeChannelTest, Status: model.SystemTaskStatusFailed},
	}).Error)
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	c.Request = httptest.NewRequest(http.MethodGet, "/api/system-task/list?scope=history&type=model_update&status=failed&offset=1&limit=1", nil)
	ListSystemTasks(c)
	require.Equal(t, http.StatusOK, recorder.Code)
	var response struct {
		Success bool                       `json:"success"`
		Total   int64                      `json:"total"`
		Data    []model.SystemTaskResponse `json:"data"`
	}
	require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &response))
	assert.True(t, response.Success)
	assert.EqualValues(t, 2, response.Total)
	require.Len(t, response.Data, 1)
	assert.Equal(t, "older", response.Data[0].TaskID)
}

func TestSystemTaskInvalidFiltersAreRejected(t *testing.T) {
	for _, tc := range []struct {
		query   string
		handler gin.HandlerFunc
	}{
		{"?scope=invalid", ListSystemTasks},
		{"?status=unknown", ListSystemTasks},
		{"?offset=-1", ListSystemTasks},
		{"?limit=invalid", ListSystemTasks},
		{"?status=unknown", DeleteSystemTaskHistory},
		{"?scope=invalid", DeleteSystemTaskHistory},
	} {
		t.Run(tc.query, func(t *testing.T) {
			recorder := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(recorder)
			c.Request = httptest.NewRequest(http.MethodGet, "/"+tc.query, nil)
			tc.handler(c)
			assert.Equal(t, http.StatusBadRequest, recorder.Code)
			assert.JSONEq(t, `{"success":false,"message":"invalid system task filters"}`, recorder.Body.String())
		})
	}
}

func TestCreateLogCleanupSystemTaskRejectsCutoffsInsideNinetyDayWindow(t *testing.T) {
	recorder := httptest.NewRecorder()
	ctx, _ := gin.CreateTestContext(recorder)
	target := time.Now().Add(-30 * 24 * time.Hour).Unix()
	ctx.Request = httptest.NewRequest(http.MethodPost, "/api/system-task/log-cleanup?target_timestamp="+strconv.FormatInt(target, 10), nil)

	CreateLogCleanupSystemTask(ctx)

	assert.Equal(t, http.StatusBadRequest, recorder.Code)
	assert.Contains(t, recorder.Body.String(), "Only logs older than 90 days can be deleted.")
}
