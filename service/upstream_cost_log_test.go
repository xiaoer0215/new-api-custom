package service

import (
	"encoding/json"
	"math"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestAppendUpstreamCostInfoStoresOnlyFiniteNonnegativeUSD(t *testing.T) {
	t.Parallel()

	for _, tc := range []struct {
		name  string
		value any
		want  *float64
	}{
		{name: "provider decimal", value: float64(0.000102), want: common.GetPointer(0.000102)},
		{name: "numeric string", value: "0.000102", want: common.GetPointer(0.000102)},
		{name: "json number", value: json.Number("0.000102"), want: common.GetPointer(0.000102)},
		{name: "explicit zero", value: float64(0), want: common.GetPointer(float64(0))},
		{name: "negative", value: -0.01},
		{name: "not finite", value: math.NaN()},
		{name: "infinite", value: math.Inf(1)},
		{name: "out of range", value: float64(1e12)},
		{name: "malformed string", value: "not-a-number"},
		{name: "unsupported type", value: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			other := model.NewLogOther()
			AppendUpstreamCostInfo(other, &dto.Usage{Cost: tc.value})

			var encoded map[string]any
			require.NoError(t, common.UnmarshalJsonStr(other.JSONString(), &encoded))
			admin, ok := encoded["admin_info"].(map[string]any)
			if tc.want == nil {
				assert.False(t, ok)
				return
			}

			require.True(t, ok)
			assert.InDelta(t, *tc.want, admin["upstream_cost_usd"], 1e-12)
			assert.NotContains(t, encoded, "upstream_cost_usd")
		})
	}
}

func TestAppendUpstreamCostInfoReadsCanonicalOpenAIUsage(t *testing.T) {
	t.Parallel()

	other := model.NewLogOther()
	AppendUpstreamCostInfo(other, &dto.Usage{
		BillingUsage: &dto.BillingUsage{OpenAIUsage: &dto.Usage{Cost: 0.000102}},
	})

	var encoded map[string]any
	require.NoError(t, common.UnmarshalJsonStr(other.JSONString(), &encoded))
	admin, ok := encoded["admin_info"].(map[string]any)
	require.True(t, ok)
	assert.InDelta(t, 0.000102, admin["upstream_cost_usd"], 1e-12)
	assert.Equal(t, "bill", admin["upstream_cost_source"])
}
