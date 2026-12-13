package model

import (
	"context"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"testing"
	"time"
)

func TestChannelCacheReportWindows(t *testing.T) {
	truncateTables(t)
	now := time.Date(2026, 12, 13, 2, 0, 0, 0, time.FixedZone("test", 28800))
	for i, other := range []string{`{"cache_tokens":50}`, `{"cache_tokens":25,"claude":true,"cache_write_tokens":15}`, `{"cache_tokens":0}`, `{"cache_tokens":80,"input_tokens_total":150}`, "{}", "bad", `{"cache_tokens":999}`} {
		age := []int{0, 2, 5, 24, 0, 0, 0}[i]
		require.NoError(t, LOG_DB.Create(&Log{Type: LogTypeConsume, ChannelId: 754, CreatedAt: now.Add(-time.Duration(age) * time.Hour).Unix(), PromptTokens: 100, Other: other}).Error)
	}
	report, err := ChannelCacheReport(context.Background(), now)
	require.NoError(t, err)
	assert.Equal(t, ChannelCacheUsage{50, 100}, report["1h"][754])
	assert.Equal(t, ChannelCacheUsage{75, 240}, report["today"][754])
	assert.Equal(t, ChannelCacheUsage{75, 340}, report["5h"][754])
	assert.Equal(t, ChannelCacheUsage{155, 490}, report["24h"][754])
}
