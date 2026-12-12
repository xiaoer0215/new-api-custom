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

func TestAccountOperationsPreserveSamplesAndInspectionLeases(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "operations.db")), &gorm.Config{})
	require.NoError(t, err)
	conn, err := db.DB()
	require.NoError(t, err)
	old := DB
	DB = db
	t.Cleanup(func() { DB = old; _ = conn.Close() })
	require.NoError(t, db.AutoMigrate(&Channel{}, &UpstreamAlertRule{}, &UpstreamAlertAck{}, &AccountReminder{}, &CredentialInspection{}, &AccountOAuthTemplate{}, &ExcelGrantSettings{}, &AccountNotificationSettings{}))
	ctx := context.Background()
	defaults, err := GetAccountOAuthTemplate(ctx)
	require.NoError(t, err)
	assert.False(t, defaults.Enabled)
	assert.Equal(t, "default", defaults.Groups)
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
	require.NoError(t, SaveCredentialInspection(ctx, CredentialInspection{ChannelID: 1, Enabled: false, IntervalSeconds: 1800, State: "pending"}))
	_, err = ClaimCredentialInspection(ctx, 1, false)
	require.Error(t, err)
	_, err = ClaimCredentialInspection(ctx, 1, true)
	require.NoError(t, err)
	_, err = ClaimCredentialInspection(ctx, 1, true)
	assert.Error(t, err)
}
