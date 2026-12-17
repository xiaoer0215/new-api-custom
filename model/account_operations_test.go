package model

import (
	"context"
	"path/filepath"
	"testing"
	"time"

	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestAccountOperationsDeduplicateReminders(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "operations.db")), &gorm.Config{})
	require.NoError(t, err)
	conn, err := db.DB()
	require.NoError(t, err)
	old := DB
	DB = db
	t.Cleanup(func() { DB = old; _ = conn.Close() })
	require.NoError(t, db.AutoMigrate(&Channel{}, &UpstreamAlertRule{}, &UpstreamAlertAck{}, &AccountReminder{}, &AccountNotificationSettings{}))
	ctx := context.Background()
	require.NoError(t, db.Create(&Channel{Id: 1, Name: "fixture", Balance: 1.5, BalanceUpdatedTime: time.Now().Unix()}).Error)
	require.NoError(t, SaveUpstreamAlertRule(ctx, UpstreamAlertRule{ChannelID: 1, Unit: "EUR", Threshold: 2, Enabled: true}))
	require.NoError(t, CaptureAccountReminders(ctx))
	var records []AccountReminder
	require.NoError(t, db.Find(&records).Error)
	assert.Empty(t, records)
	require.NoError(t, SaveUpstreamAlertRule(ctx, UpstreamAlertRule{ChannelID: 1, Unit: "USD", Threshold: 2, Enabled: true}))
	require.NoError(t, CaptureAccountReminders(ctx))
	require.NoError(t, CaptureAccountReminders(ctx))
	require.NoError(t, db.Find(&records).Error)
	require.Len(t, records, 1)
	assert.Equal(t, 1.5, records[0].Amount)
}
