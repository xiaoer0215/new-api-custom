package model

import (
	"context"
	"path/filepath"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestDeleteOldLogBatchPreservesLogsYoungerThanNinetyDays(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "log-retention.db")), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)

	previousLogDB := LOG_DB
	previousLogDatabaseType := common.LogDatabaseType()
	LOG_DB = db
	common.SetLogDatabaseType(common.DatabaseTypeSQLite)
	t.Cleanup(func() {
		LOG_DB = previousLogDB
		common.SetLogDatabaseType(previousLogDatabaseType)
		assert.NoError(t, sqlDB.Close())
	})
	require.NoError(t, db.AutoMigrate(&Log{}))

	now := time.Now()
	recent := Log{CreatedAt: now.Unix(), RequestId: "recent-log"}
	old := Log{CreatedAt: now.Add(-91 * 24 * time.Hour).Unix(), RequestId: "old-log"}
	require.NoError(t, db.Create(&[]Log{recent, old}).Error)

	_, err = DeleteOldLogBatch(context.Background(), now.Unix()+1, 100)
	assert.Error(t, err, "a caller must not choose a cutoff within the retention window")
	_, err = CountOldLog(context.Background(), now.Unix()+1)
	assert.Error(t, err)
	var remaining int64
	require.NoError(t, db.Model(&Log{}).Count(&remaining).Error)
	assert.EqualValues(t, 2, remaining, "a rejected cutoff must leave every log intact")

	deleted, err := DeleteOldLogBatch(context.Background(), now.Add(-90*24*time.Hour).Unix(), 100)
	require.NoError(t, err)
	assert.EqualValues(t, 1, deleted, "logs older than 90 days remain eligible for cleanup")
	require.NoError(t, db.Model(&Log{}).Count(&remaining).Error)
	assert.EqualValues(t, 1, remaining)
	var remainingLog Log
	require.NoError(t, db.Take(&remainingLog).Error)
	assert.Equal(t, "recent-log", remainingLog.RequestId)
}
