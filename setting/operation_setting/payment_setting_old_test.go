package operation_setting

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestNormalizePayMethodsJSONStringKeepsConfiguredMethods(t *testing.T) {
	original := PayMethods
	t.Cleanup(func() { PayMethods = original })

	normalized, err := NormalizePayMethodsJSONString(`[{"name":"Alipay","type":"alipay"}]`)
	require.NoError(t, err)

	var methods []map[string]string
	require.NoError(t, common.Unmarshal([]byte(normalized), &methods))
	require.Len(t, methods, 1)
	assert.Equal(t, "alipay", methods[0]["type"])
}

func TestNormalizePayMethodsJSONStringRemovesLegacyUSDTBEP20Method(t *testing.T) {
	original := PayMethods
	t.Cleanup(func() { PayMethods = original })

	normalized, err := NormalizePayMethodsJSONString(`[{"name":"USDT","type":"USDT-BEP20/BSC","icon":"LuCoins"},{"name":"Alipay","type":"alipay"}]`)
	require.NoError(t, err)

	var methods []map[string]string
	require.NoError(t, common.Unmarshal([]byte(normalized), &methods))
	require.Len(t, methods, 1)
	assert.Equal(t, "Alipay", methods[0]["name"])
}
