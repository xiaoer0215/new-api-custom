package controller

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestCleanupLogFilesByCountPreservesFilesFromLastNinetyDays(t *testing.T) {
	previousLogDir := *common.LogDir
	logDir := t.TempDir()
	*common.LogDir = logDir
	t.Cleanup(func() { *common.LogDir = previousLogDir })
	oldPath := filepath.Join(logDir, "oneapi-2026-09-01.log")
	recentPath := filepath.Join(logDir, "oneapi-2026-12-16.log")
	require.NoError(t, os.WriteFile(oldPath, []byte("old"), 0o600))
	require.NoError(t, os.WriteFile(recentPath, []byte("recent"), 0o600))
	now := time.Now()
	require.NoError(t, os.Chtimes(oldPath, now.Add(-91*24*time.Hour), now.Add(-91*24*time.Hour)))
	require.NoError(t, os.Chtimes(recentPath, now.Add(-24*time.Hour), now.Add(-24*time.Hour)))

	recorder := httptest.NewRecorder()
	ctx, _ := gin.CreateTestContext(recorder)
	ctx.Request = httptest.NewRequest(http.MethodDelete, "/api/performance/logs?mode=by_count&value=1", nil)
	CleanupLogFiles(ctx)

	var response struct {
		Success bool `json:"success"`
		Data    struct {
			DeletedCount int `json:"deleted_count"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &response))
	assert.True(t, response.Success)
	assert.Equal(t, 1, response.Data.DeletedCount)
	_, oldFileErr := os.Stat(oldPath)
	assert.ErrorIs(t, oldFileErr, os.ErrNotExist)
	assert.FileExists(t, recentPath, "file-count cleanup must always retain files newer than 90 days")
}

func TestCleanupLogFilesByDaysRejectsInvalidRetentionPeriods(t *testing.T) {
	previousLogDir := *common.LogDir
	logDir := t.TempDir()
	*common.LogDir = logDir
	t.Cleanup(func() { *common.LogDir = previousLogDir })
	logPath := filepath.Join(logDir, "oneapi-2026-01-01.log")
	require.NoError(t, os.WriteFile(logPath, []byte("keep"), 0o600))

	for _, days := range []string{"30", "89", "106752"} {
		t.Run(days+" days", func(t *testing.T) {
			recorder := httptest.NewRecorder()
			ctx, _ := gin.CreateTestContext(recorder)
			ctx.Request = httptest.NewRequest(http.MethodDelete, "/api/performance/logs?mode=by_days&value="+days, nil)
			CleanupLogFiles(ctx)

			assert.Equal(t, http.StatusBadRequest, recorder.Code)
			assert.FileExists(t, logPath)
		})
	}
}
