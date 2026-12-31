package model

import (
	"context"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func setupOpsAlerts(t *testing.T) OpsAlertSettings {
	t.Helper()
	setupUserUpdateTestState(t)
	require.NoError(t, DB.AutoMigrate(&OpsAlert{}, &OpsAlertSettings{}))
	t.Cleanup(func() {
		require.NoError(t, DB.Exec("DELETE FROM ops_alerts").Error)
		require.NoError(t, DB.Exec("DELETE FROM ops_alert_settings").Error)
	})
	admin := User{Username: "alert-owner", Role: common.RoleAdminUser, Status: common.UserStatusEnabled}
	require.NoError(t, DB.Create(&admin).Error)
	settings, err := ReadOpsAlertSettings(context.Background())
	require.NoError(t, err)
	require.False(t, settings.Enabled)
	assert.Equal(t, 80, settings.LoadPercent)
	settings.Enabled, settings.SiteMessage, settings.Email, settings.RecipientID = true, true, true, admin.Id
	return settings
}

func TestOpsAlertsMergeMuteAcknowledgeAndRecover(t *testing.T) {
	settings := setupOpsAlerts(t)
	settings.SilentUntil, settings.DelayMinutes = 180, 1
	ctx := context.Background()
	signal := opsSignal{key: "load:7", kind: "load", target: "edge", channelID: 7, reading: 84, threshold: 80, unit: "%", active: true}
	tick := func(at int64, count int64) {
		t.Helper()
		require.NoError(t, applyOpsSignals(ctx, settings, []opsSignal{signal}, at))
		var messages int64
		require.NoError(t, DB.Model(&SiteMessage{}).Where("source = ?", "ops_alert").Count(&messages).Error)
		assert.Equal(t, count, messages)
	}
	tick(60, 0)
	tick(120, 0)
	var row OpsAlert
	require.NoError(t, DB.First(&row).Error)
	assert.EqualValues(t, 120, row.RaisedAt)
	assert.Zero(t, row.NotifiedAt)
	tick(180, 1)
	tick(240, 1)
	require.NoError(t, DB.First(&row).Error)
	assert.Equal(t, "pending", row.EmailState)
	require.NoError(t, DB.Model(&row).Update("email_state", "sent").Error)
	require.NoError(t, AcknowledgeOpsAlert(ctx, row.ID, settings.RecipientID, 260))
	require.Error(t, AcknowledgeOpsAlert(ctx, row.ID, 42, 265))
	require.NoError(t, applyOpsSignals(ctx, settings, nil, 270))
	signal.active = false
	tick(300, 2)
	tick(360, 2)
	var records []OpsAlert
	require.NoError(t, DB.Find(&records).Error)
	require.Len(t, records, 1)
	assert.Nil(t, records[0].ActiveKey)
	assert.EqualValues(t, 300, records[0].RecoveredAt)
	assert.Equal(t, settings.RecipientID, records[0].AcknowledgedBy)
	assert.Equal(t, "pending", records[0].RecoveryEmail)
	signal.active = true
	tick(420, 2)
	tick(480, 3)
	require.NoError(t, DB.Order("id").Find(&records).Error)
	require.Len(t, records, 2)
	assert.Zero(t, records[1].AcknowledgedBy)
	assert.EqualValues(t, 420, records[1].StartedAt)
}

func TestOpsAlertAutomationSilentRecoveryAndRecurrence(t *testing.T) {
	settings := setupOpsAlerts(t)
	settings.SilentUntil = 500
	require.NoError(t, DB.Save(&settings).Error)
	ctx := context.Background()
	require.NoError(t, RecordAutomationAlert(ctx, 3, 10, "A", true, 100))
	require.NoError(t, RecordAutomationAlert(ctx, 3, 10, "A", false, 200))
	require.NoError(t, RecordAutomationAlert(ctx, 3, 10, "A", false, 300))
	require.NoError(t, RecordAutomationAlert(ctx, 3, 10, "A", true, 600))
	var events []OpsAlert
	require.NoError(t, DB.Order("id").Find(&events).Error)
	require.Len(t, events, 2)
	assert.Zero(t, events[0].NotifiedAt)
	assert.EqualValues(t, 200, events[0].RecoveredAt)
	assert.EqualValues(t, 600, events[1].NotifiedAt)
	var messages []SiteMessage
	require.NoError(t, DB.Find(&messages).Error)
	assert.Len(t, messages, 1)
}

func TestOpsAlertsCacheOnlyCountsRecentKnownHits(t *testing.T) {
	now := time.Unix(6000, 0)
	key := channelModelHealthKey{ChannelId: 995503, ModelName: "alert-test"}
	liveDispatch.Lock()
	liveDispatch.metrics[key] = &dispatchMetrics{cacheSamples: [5]alertCacheMinute{
		{minute: 100, hits: 1, total: 5}, {minute: 99, hits: 2, total: 6}, {minute: 95, hits: 99, total: 100},
	}}
	liveDispatch.Unlock()
	t.Cleanup(func() {
		liveDispatch.Lock()
		delete(liveDispatch.metrics, key)
		liveDispatch.Unlock()
	})
	result := recentCacheHits(now)[key.ChannelId]
	assert.EqualValues(t, 3, result.hits)
	assert.EqualValues(t, 11, result.total)
}
