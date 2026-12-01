package perfmetrics

import (
	"github.com/stretchr/testify/require"
	"testing"
)

func TestRequestHistoryWeightsAndSortsHours(t *testing.T) {
	hours := map[int64]counters{}
	mergeRequestHour(hours, 7200, counters{requestCount: 1, successCount: 0})
	mergeRequestHour(hours, 7200, counters{requestCount: 9, successCount: 9})
	mergeRequestHour(hours, 3600, counters{requestCount: 2, successCount: 2})
	mergeRequestHour(hours, 10800, counters{})
	require.Equal(t, []RequestSuccessPoint{{Ts: 3600, SuccessRate: 100, RequestCount: 2}, {Ts: 7200, SuccessRate: 90, RequestCount: 10}}, requestSuccessSeries(hours))
}
