package common

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestScaleQuotaByTopupGroupPayRatioPreservesWalletValue(t *testing.T) {
	original := TopupGroupRatio2JSONString()
	t.Cleanup(func() { require.NoError(t, UpdateTopupGroupRatioByJSONString(original)) })
	require.NoError(t, UpdateTopupGroupRatioByJSONString(`{"default":0.05,"svip":0.5}`))

	quota, err := ScaleQuotaByTopupGroupPayRatio(400, "default", "svip")
	require.NoError(t, err)
	require.Equal(t, 40, quota)

	amount, err := ScaleAmountByTopupGroupPayRatio(200, "default", "svip")
	require.NoError(t, err)
	require.Equal(t, int64(20), amount)

	quota, err = ScaleQuotaByTopupGroupPayRatio(40, "svip", "default")
	require.NoError(t, err)
	require.Equal(t, 400, quota)
}
