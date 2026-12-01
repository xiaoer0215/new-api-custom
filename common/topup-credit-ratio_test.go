package common

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestScaleQuotaByTopupGroupCreditRatioPreservesConfiguredGroupValue(t *testing.T) {
	original := TopupGroupCreditRatio2JSONString()
	t.Cleanup(func() {
		require.NoError(t, UpdateTopupGroupCreditRatioByJSONString(original))
	})
	require.NoError(t, UpdateTopupGroupCreditRatioByJSONString(`{"default":1,"svip":0.1}`))

	require.Equal(t, 20, ScaleQuotaByTopupGroupCreditRatio(200, "default", "svip"))
	require.Equal(t, 200, ScaleQuotaByTopupGroupCreditRatio(20, "svip", "default"))
	require.Equal(t, 200, ScaleQuotaByTopupGroupCreditRatio(200, "default", "default"))
}
