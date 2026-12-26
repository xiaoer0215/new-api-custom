package model

import (
	"path/filepath"
	"testing"

	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestCreateLogNotifiesUpstreamCostObserverAfterConsumeInsert(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "consume-cost-hook.db")), &gorm.Config{})
	require.NoError(t, err)
	conn, err := db.DB()
	require.NoError(t, err)
	oldLogDB := LOG_DB
	LOG_DB = db
	t.Cleanup(func() {
		SetConsumeLogCreatedHook(nil)
		LOG_DB = oldLogDB
		assert.NoError(t, conn.Close())
	})
	require.NoError(t, db.AutoMigrate(&Log{}))

	called := false
	SetConsumeLogCreatedHook(func(log *Log) {
		called = true
		var stored Log
		require.NoError(t, LOG_DB.First(&stored, log.Id).Error)
		assert.Equal(t, log.Id, stored.Id)
	})
	log := &Log{Type: LogTypeConsume, ChannelId: 11}
	require.NoError(t, createLog(log))
	assert.True(t, called, "successful consume inserts must enqueue cost sampling")
}
