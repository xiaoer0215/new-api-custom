package billingexpr

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestExtractPricing(t *testing.T) {
	prices := ExtractPricing(`tier("base", p * 1 + c * 2 + cr * 3 + cc * 4)`)
	require.Equal(t, map[string]float64{
		"p":  1,
		"c":  2,
		"cr": 3,
		"cc": 4,
	}, prices)
}

func TestExtractPricingIgnoresDynamicCoefficients(t *testing.T) {
	prices := ExtractPricing(`tier("base", p * param("ratio") + c * 2)`)
	require.Equal(t, map[string]float64{"c": 2}, prices)
}

func TestExtractPricingReadsFixedRequestPrice(t *testing.T) {
	prices := ExtractPricing(`tier("request", fixed(0.25))`)
	require.Equal(t, map[string]float64{"request": 0.25}, prices)
}
