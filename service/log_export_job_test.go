package service

import (
	"context"
	"io"
	"os"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestLogExportJobOwnershipScopeAndExpiry(t *testing.T) {
	dir := t.TempDir()
	config := common.GetDiskCacheConfig()
	common.SetDiskCacheConfig(common.DiskCacheConfig{Path: dir})
	old := model.LOG_DB
	t.Cleanup(func() { model.LOG_DB = old; common.SetDiskCacheConfig(config) })
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	model.LOG_DB = db
	sqlDB, err := db.DB()
	require.NoError(t, err)
	t.Cleanup(func() { assert.NoError(t, sqlDB.Close()) })
	require.NoError(t, db.AutoMigrate(&model.Log{}))
	require.NoError(t, db.Create([]model.Log{
		{UserId: 23, Type: model.LogTypeConsume, RequestId: "match", CreatedAt: 50, ModelName: "model-1", Other: `{"admin_info":{"secret":"private"}}`},
		{UserId: 23, Type: model.LogTypeConsume, RequestId: "other-model", CreatedAt: 50, ModelName: "model-2"},
		{UserId: 24, Type: model.LogTypeConsume, RequestId: "other-user", CreatedAt: 50, ModelName: "model-1"},
	}).Error)
	owner, role := 23, common.RoleCommonUser
	job := &backgroundLogExport{LogExportJob: LogExportJob{ID: common.GetUUID(), Status: "running", Filter: model.LogFilter{StartTimestamp: 1, EndTimestamp: 100, ModelName: "model-1"}}, owner: owner, role: role}
	logExportJobs.Lock()
	logExportJobs.byID[job.ID] = job
	logExportJobs.Unlock()
	job.run(t.Context())
	require.Equal(t, "succeeded", job.Status)
	assert.EqualValues(t, 1, job.Total)
	assert.EqualValues(t, 1, job.Processed)
	assert.Empty(t, ListLogExports(24, role, false))
	require.Len(t, ListLogExports(owner, role, false), 1)
	for _, tc := range []struct {
		owner, role int
		all         bool
		limit       int64
	}{
		{24, role, false, 100}, {owner, common.RoleRootUser, true, 100}, {owner, role, false, 5},
	} {
		_, err = OpenLogExport(tc.owner, tc.role, tc.all, job.ID, tc.limit)
		assert.ErrorIs(t, err, os.ErrNotExist)
	}
	file, err := OpenLogExport(owner, role, false, job.ID, 100)
	require.NoError(t, err)
	data, err := io.ReadAll(file)
	require.NoError(t, err)
	require.NoError(t, file.Close())
	assert.Contains(t, string(data), `"request_id":"match"`)
	assert.Contains(t, string(data), `"success":true`)
	assert.NotContains(t, string(data), "private")
	assert.NotContains(t, string(data), "other-user")
	assert.NotContains(t, string(data), "other-model")
	expireLogExport(job.ID, job.ExpiresAt)
	assert.NoFileExists(t, job.path)
	_, err = OpenLogExport(owner, role, false, job.ID, 100)
	assert.ErrorIs(t, err, os.ErrNotExist)
}

func TestLogExportCancellationAndRoleDowngrade(t *testing.T) {
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	job := &backgroundLogExport{LogExportJob: LogExportJob{ID: common.GetUUID(), Status: "running"}, owner: 25, role: common.RoleRootUser, all: true, cancel: cancel}
	logExportJobs.Lock()
	logExportJobs.byID[job.ID] = job
	logExportJobs.Unlock()
	t.Cleanup(func() { logExportJobs.Lock(); delete(logExportJobs.byID, job.ID); logExportJobs.Unlock() })
	assert.False(t, CancelLogExport(25, common.RoleAdminUser, true, job.ID))
	assert.False(t, CancelLogExport(25, common.RoleRootUser, false, job.ID))
	assert.False(t, CancelLogExport(26, common.RoleRootUser, true, job.ID))
	require.NoError(t, ctx.Err())
	require.True(t, CancelLogExport(25, common.RoleRootUser, true, job.ID))
	assert.ErrorIs(t, ctx.Err(), context.Canceled)
	job.run(ctx)
	assert.Equal(t, "canceled", job.Status)
	assert.Empty(t, job.path)
}
