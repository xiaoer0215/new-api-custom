package controller

import (
	"testing"

	"github.com/QuantumNous/new-api/model"
	perfmetrics "github.com/QuantumNous/new-api/pkg/perf_metrics"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestGroupMonitorWindowHours(t *testing.T) {
	t.Parallel()

	tests := []struct {
		window string
		hours  int
	}{
		{window: "1h", hours: 1},
		{window: "6h", hours: 6},
		{window: "12h", hours: 12},
		{window: "24h", hours: 24},
		{window: "30d", hours: 24 * 30},
		{window: "invalid", hours: 24},
	}

	for _, test := range tests {
		t.Run(test.window, func(t *testing.T) {
			t.Parallel()
			assert.Equal(t, test.hours, groupMonitorWindowHours(test.window))
		})
	}
}

func TestApplyGroupMonitorPerformanceUsesPreviousPeriodOnlyForEmptyCurrentPeriod(t *testing.T) {
	t.Parallel()

	stats := []*model.GroupMonitorStats{
		{Group: "empty", TotalCount: 0},
		{Group: "current", TotalCount: 2, AvgUseTime: 8},
		{Group: "logs", TotalCount: 2, AvgUseTime: 6},
	}
	current := map[string]perfmetrics.GroupSummary{
		"current": {
			Group:          "current",
			RequestCount:   2,
			TotalLatencyMs: 3000,
			OutputTokens:   120,
			GenerationMs:   2000,
		},
	}
	previous := map[string]perfmetrics.GroupSummary{
		"empty": {Group: "empty", RequestCount: 4, TotalLatencyMs: 10000},
		"logs":  {Group: "logs", RequestCount: 3, TotalLatencyMs: 3000},
	}

	applyGroupMonitorPerformance(stats, current, previous)

	require.Len(t, stats, 3)
	assert.InDelta(t, 2.5, stats[0].AvgUseTime, 0.001)
	assert.InDelta(t, 1.5, stats[1].AvgUseTime, 0.001)
	assert.InDelta(t, 60, stats[1].AvgOutputRate, 0.001)
	assert.InDelta(t, 6, stats[2].AvgUseTime, 0.001)
}
