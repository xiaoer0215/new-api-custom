package model

import (
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/require"
)

func TestSelfUsageIncludesOwnPendingRowsExactlyOnceAcrossFlush(t *testing.T) {
	truncateTables(t)
	CacheQuotaDataLock.Lock()
	previous := CacheQuotaData
	CacheQuotaData = make(map[string]*QuotaData)
	CacheQuotaDataLock.Unlock()
	t.Cleanup(func() {
		CacheQuotaDataLock.Lock()
		CacheQuotaData = previous
		CacheQuotaDataLock.Unlock()
	})

	seedFlowQuotaData(t, QuotaData{UserID: 17, Username: "user", ModelName: "a", CreatedAt: 3600, Count: 1, Quota: 4, TokenUsed: 5})
	LogQuotaData(QuotaDataLogParams{UserID: 17, Username: "user", ModelName: "a", CreatedAt: 3620, TokenID: 2, Quota: 3, TokenUsed: 20, CacheReadTokens: 2})
	LogQuotaData(QuotaDataLogParams{UserID: 18, Username: "other", ModelName: "a", CreatedAt: 3620, Quota: 99})
	LogQuotaData(QuotaDataLogParams{UserID: 17, Username: "user", ModelName: "a", CreatedAt: 7400, Quota: 88})

	check := func() {
		t.Helper()
		rows, err := GetQuotaDataByUserId(17, 3600, 7199)
		require.NoError(t, err)
		require.Len(t, rows, 1)
		require.Equal(t, 2, rows[0].Count)
		require.Equal(t, 7, rows[0].Quota)
		require.Equal(t, 25, rows[0].TokenUsed)
		require.EqualValues(t, 2, rows[0].CacheReadTokens)
	}
	check()
	SaveQuotaDataCache()
	check()
}

func TestUsageAggregationsExcludeChannelTestLogs(t *testing.T) {
	truncateTables(t)
	CacheQuotaDataLock.Lock()
	previous := CacheQuotaData
	CacheQuotaData = make(map[string]*QuotaData)
	CacheQuotaDataLock.Unlock()
	t.Cleanup(func() {
		CacheQuotaDataLock.Lock()
		CacheQuotaData = previous
		CacheQuotaDataLock.Unlock()
	})

	now := time.Now().Unix()
	hour := now - now%3600
	start, end := hour, now
	logs := []Log{
		{UserId: 17, Username: "user", ModelName: "real", Type: LogTypeConsume, CreatedAt: now - 10, Quota: 100, PromptTokens: 10, CompletionTokens: 5, TokenId: 1, ChannelId: 7, Group: "default", Other: `{"channel_test":true}`},
		{UserId: 17, Username: "user", ModelName: "real", Type: LogTypeConsume, CreatedAt: now - 15, Quota: 200, PromptTokens: 20, CompletionTokens: 10, TokenId: 1, ChannelId: 7, Group: "default", TokenName: channelTestTokenName},
		{UserId: 17, Username: "user", ModelName: "real", Type: LogTypeConsume, CreatedAt: now - 20, Quota: 300, PromptTokens: 30, CompletionTokens: 15, TokenId: 1, ChannelId: 7, Group: "default"},
	}
	require.NoError(t, LOG_DB.Create(&logs).Error)
	stat, err := sumUsedQuota(LOG_DB, start, end, "", "", 0, "")
	require.NoError(t, err)
	require.Equal(t, 300, stat.Quota)
	require.Equal(t, 1, stat.Rpm)
	require.Equal(t, 45, stat.Tpm)
	seedFlowQuotaData(t, QuotaData{UserID: 17, Username: "user", ModelName: "real", CreatedAt: hour, UseGroup: "default", TokenID: 1, ChannelID: 7, NodeName: common.NodeName, Count: 3, Quota: 600, TokenUsed: 90})
	seedFlowQuotaData(t, QuotaData{UserID: 18, Username: "another", ModelName: "real", CreatedAt: hour, UseGroup: "default", TokenID: 2, ChannelID: 8, NodeName: common.NodeName, Count: 1, Quota: 50, TokenUsed: 5})

	userRows, err := GetQuotaDataByUserId(17, start, end)
	require.NoError(t, err)
	require.Len(t, userRows, 1)
	require.Equal(t, 1, userRows[0].Count)
	require.Equal(t, 300, userRows[0].Quota)
	require.Equal(t, 45, userRows[0].TokenUsed)

	modelRows, err := GetAllQuotaDates(start, end, "")
	require.NoError(t, err)
	require.Len(t, modelRows, 1)
	require.Equal(t, 350, modelRows[0].Quota)

	groupRows, err := GetFlowQuotaData(start, end, "", 17, common.RoleCommonUser)
	require.NoError(t, err)
	require.Len(t, groupRows, 1)
	require.Equal(t, 300, groupRows[0].Quota)

	adminFlowRows, err := GetFlowQuotaData(start, end, "user", 0, common.RoleAdminUser)
	require.NoError(t, err)
	require.Len(t, adminFlowRows, 1)
	require.Equal(t, 300, adminFlowRows[0].Quota)

	groupByUser, err := GetQuotaDataGroupByUser(start, end)
	require.NoError(t, err)
	require.Len(t, groupByUser, 2)
	groupQuotas := map[string]int{}
	for _, row := range groupByUser {
		groupQuotas[row.Username] = row.Quota
	}
	require.Equal(t, 300, groupQuotas["user"])
	require.Equal(t, 50, groupQuotas["another"])

	usernameRows, err := GetQuotaDataByUsername("user", start, end)
	require.NoError(t, err)
	require.Len(t, usernameRows, 1)
	require.Equal(t, 300, usernameRows[0].Quota)

	activity, err := GetUserActivity(t.Context(), 17, start, end)
	require.NoError(t, err)
	require.Len(t, activity, 1)
	require.EqualValues(t, 1, activity[0].Count)
	require.EqualValues(t, 300, activity[0].Quota)

	breakdown, err := GetUserTokenBreakdown(t.Context(), 17, start, end)
	require.NoError(t, err)
	require.Len(t, breakdown, 1)
	require.EqualValues(t, 30, breakdown[0].PromptTokens)
	require.EqualValues(t, 15, breakdown[0].CompletionTokens)
}
