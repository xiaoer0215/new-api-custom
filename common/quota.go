package common

import "math"

// Personal balance reminders have a minimum of two account USD, in quota units.
// Normalize legacy zero/default and lower values without changing stored balances.
func ResolveQuotaWarningThreshold(value float64) float64 {
	minimum := float64(QuotaFromFloat(2 * QuotaPerUnit))
	if math.IsNaN(value) || math.IsInf(value, 0) || value < minimum {
		return minimum
	}
	return value
}

func GetTrustQuota() int {
	return int(10 * QuotaPerUnit)
}
