package common

import (
	"math"
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestResolveQuotaWarningThreshold(t *testing.T) {
	previous := QuotaPerUnit
	QuotaPerUnit = 500000
	t.Cleanup(func() { QuotaPerUnit = previous })
	for _, tc := range []struct {
		name  string
		input float64
		want  float64
	}{
		{"unset", 0, 1000000},
		{"legacy low value", 999999, 1000000},
		{"minimum", 1000000, 1000000},
		{"custom higher value", 1500000, 1500000},
		{"invalid persisted value", math.NaN(), 1000000},
	} {
		t.Run(tc.name, func(t *testing.T) {
			assert.Equal(t, tc.want, ResolveQuotaWarningThreshold(tc.input))
		})
	}
}
