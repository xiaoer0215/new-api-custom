package model

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestFinalizeEmptyBucketsStartsAtFirstRequest(t *testing.T) {
	buckets := newGreenBuckets(5)
	buckets[2] = BucketStat{
		Index:        2,
		SuccessCount: 1,
		TotalCount:   1,
		SuccessRate:  100,
		Status:       "green",
	}

	finalizeEmptyBuckets(buckets, 2)

	require.Equal(t, "unknown", buckets[0].Status)
	require.Equal(t, "unknown", buckets[1].Status)
	require.Equal(t, "green", buckets[2].Status)
	require.Equal(t, "green", buckets[3].Status)
	require.Equal(t, "green", buckets[4].Status)
	require.Equal(t, float64(100), buckets[4].SuccessRate)
}

func TestFinalizeEmptyBucketsWithoutRequestsRemainsUnknown(t *testing.T) {
	buckets := newGreenBuckets(3)

	finalizeEmptyBuckets(buckets, -1)

	for _, bucket := range buckets {
		require.Equal(t, "unknown", bucket.Status)
		require.Zero(t, bucket.TotalCount)
	}
}

func TestFirstMonitorBucketUsesHistoryOutsideWindow(t *testing.T) {
	const (
		windowStart = int64(1_000)
		windowEnd   = int64(1_000 + 24*60*60)
		bucketSecs  = int64(60 * 60)
	)

	require.Equal(t, 0, firstMonitorBucket(windowStart-1, windowStart, windowEnd, bucketSecs, 24))
	require.Equal(t, 0, firstMonitorBucket(windowStart, windowStart, windowEnd, bucketSecs, 24))
	require.Equal(t, 5, firstMonitorBucket(windowStart+5*bucketSecs, windowStart, windowEnd, bucketSecs, 24))
	require.Equal(t, -1, firstMonitorBucket(windowEnd, windowStart, windowEnd, bucketSecs, 24))
}
