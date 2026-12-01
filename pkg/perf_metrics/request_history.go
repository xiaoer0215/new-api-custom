package perfmetrics

import (
	"math"
	"sort"
)

// Count requests across models, rather than averaging their percentages.
func mergeRequestHour(hours map[int64]counters, ts int64, value counters) {
	ts -= ts % 3600
	current := hours[ts]
	current.requestCount += value.requestCount
	current.successCount += value.successCount
	hours[ts] = current
}

func requestSuccessSeries(hours map[int64]counters) []RequestSuccessPoint {
	points := make([]RequestSuccessPoint, 0, len(hours))
	for ts, value := range hours {
		if value.requestCount <= 0 {
			continue
		}
		points = append(points, RequestSuccessPoint{Ts: ts, RequestCount: value.requestCount, SuccessRate: math.Round(float64(value.successCount)/float64(value.requestCount)*10000) / 100})
	}
	sort.Slice(points, func(i, j int) bool { return points[i].Ts < points[j].Ts })
	return points
}
