package model

import (
	"testing"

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
