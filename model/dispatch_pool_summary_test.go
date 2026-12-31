package model

import (
	"context"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestDispatchPoolWalletAndCompleteBatchOnly(t *testing.T) {
	db := openCostMarginTestDB(t)
	ctx := context.Background()
	now := time.Now().Unix()
	require.NoError(t, db.Create(&[]Channel{{Id: 196, Balance: 12, BalanceUpdatedTime: now - 5}, {Id: 280, Balance: 11, BalanceUpdatedTime: now}}).Error)
	p := operation_setting.DefaultDispatchPolicy()
	p.Pools["A"] = operation_setting.DispatchLimit{Concurrency: 20}
	p.Channels["196"] = operation_setting.DispatchLimit{Pool: "A"}
	p.Channels["280"] = operation_setting.DispatchLimit{Pool: "A"}
	for i, channel := range []int{196, 280, 280, 196, 280} {
		metadata := ""
		switch i {
		case 2:
			metadata = `{"admin_info":{"upstream_cost_usd":0.1}}`
		case 3:
			metadata = `{"admin_info":{"channel_test":true,"upstream_cost_usd":5}}`
		case 4:
			metadata = `{"admin_info":{"upstream_cost_usd":2,"upstream_cost_source":"estimate"}}`
		}
		require.NoError(t, db.Create(&Log{Id: i + 1, ChannelId: channel, Type: LogTypeConsume, CreatedAt: now, PromptTokens: 10, CompletionTokens: 1, Other: metadata}).Error)
	}
	require.NoError(t, db.Create(&Sub2APIUsageCostBatch{ChannelID: 196, FirstLogID: 1, LastLogID: 2, GroupKey: "example", ChannelIDs: "[196,280]", LogIDs: "1,2", Calls: 2, CrossChannel: true, Cost: .3}).Error)
	s, err := GetDispatchPoolSummary(ctx, &p, "A")
	require.NoError(t, err)
	assert.Nil(t, s.Balance)
	assert.Equal(t, 4, s.Calls)
	assert.EqualValues(t, 44, s.Tokens)
	assert.Equal(t, 3, s.KnownCalls)
	assert.InDelta(t, .4, s.Cost, 1e-8)
	p.Pools["A"] = operation_setting.DispatchLimit{SharedWallet: true, Concurrency: 20}
	s, err = GetDispatchPoolSummary(ctx, &p, "A")
	require.NoError(t, err)
	require.NotNil(t, s.Balance)
	assert.Equal(t, 11., *s.Balance)
	delete(p.Channels, "196")
	s, err = GetDispatchPoolSummary(ctx, &p, "A")
	require.NoError(t, err)
	assert.Equal(t, 1, s.KnownCalls)
	assert.Equal(t, .1, s.Cost)
}

func TestDispatchSharedWalletAlertClearsAfterRecovery(t *testing.T) {
	db := openCostMarginTestDB(t)
	require.NoError(t, db.AutoMigrate(&UpstreamAlertRule{}, &UpstreamAlertAck{}, &AccountReminder{}))
	old, err := common.Marshal(operation_setting.GetDispatchPolicy())
	require.NoError(t, err)
	t.Cleanup(func() { require.NoError(t, operation_setting.LoadDispatchPolicy(string(old))) })
	require.NoError(t, operation_setting.LoadDispatchPolicy(`{"pools":{"A":{"shared_wallet":true}},"channels":{"196":{"pool":"A"},"280":{"pool":"A"}}}`))
	ctx := context.Background()
	now := time.Now().Unix() - 10
	for _, id := range []int{196, 280} {
		require.NoError(t, db.Create(&Channel{Id: id, Balance: 2, BalanceUpdatedTime: now}).Error)
		require.NoError(t, SaveUpstreamAlertRule(ctx, UpstreamAlertRule{ChannelID: id, Unit: "USD", Enabled: true, Threshold: 5}))
	}
	for i, amount := range []float64{2, 1, 7, 3} {
		require.NoError(t, db.Model(&Channel{}).Where("id IN ?", []int{196, 280}).Updates(map[string]interface{}{"balance_updated_time": now + int64(i), "balance": amount}).Error)
		require.NoError(t, CaptureAccountReminders(ctx))
	}
	var records []AccountReminder
	require.NoError(t, db.Order("id").Find(&records).Error)
	require.Len(t, records, 2)
	assert.Nil(t, records[0].ActiveWallet)
	assert.NotNil(t, records[1].ActiveWallet)
}
