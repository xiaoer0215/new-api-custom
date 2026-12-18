package model

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestConsoleEventsWalletAfterBatch(t *testing.T) {
	prepareInboxWallet(t)
	previous := common.BatchUpdateEnabled
	common.BatchUpdateEnabled = true
	t.Cleanup(func() { common.BatchUpdateEnabled = previous })
	events := common.SubscribeConsoleEvents(804, false)
	require.NotNil(t, events)
	defer events.Close()
	addNewRecord(BatchUpdateTypeUserQuota, 804, 100)
	NotifyWalletThreshold(804)
	NotifyWalletThreshold(804)
	assert.Empty(t, events.Take())
	batchUpdate()
	require.Equal(t, []common.ConsoleTopic{common.ConsoleBalance}, events.Take())
	var user User
	require.NoError(t, DB.First(&user, 804).Error)
	assert.Equal(t, 100, user.Quota)
	batchUpdate()
	assert.Empty(t, events.Take())
}

func TestConsoleEventsLoginChangeOnlyAfterBaseline(t *testing.T) {
	prepareInboxWallet(t)
	events := common.SubscribeConsoleEvents(804, false)
	require.NotNil(t, events)
	defer events.Close()
	RecordSuccessfulLogin(804, "192.0.2.1", "password")
	RecordSuccessfulLogin(804, "::ffff:192.0.2.1", "password")
	assert.Empty(t, events.Take())
	RecordSuccessfulLogin(804, "192.0.2.2", "password")
	assert.Equal(t, []common.ConsoleTopic{common.ConsoleMessages}, events.Take())
}
