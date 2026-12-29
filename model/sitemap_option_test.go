package model

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestSitemapEnabledOptionPersistence(t *testing.T) {
	db := useFrontendOptionMigrationDB(t)
	common.OptionMapRWMutex.Lock()
	previous := common.OptionMap
	common.OptionMap = map[string]string{system_setting.SitemapEnabledOptionKey: "false"}
	common.OptionMapRWMutex.Unlock()
	t.Cleanup(func() {
		common.OptionMapRWMutex.Lock()
		common.OptionMap = previous
		common.OptionMapRWMutex.Unlock()
	})

	key := system_setting.SitemapEnabledOptionKey
	require.NoError(t, UpdateOption(key, "true"))
	assert.Equal(t, "true", requireOptionValue(t, db, key))
	assert.Equal(t, "true", common.OptionMap[key])

	require.NoError(t, UpdateOption(key, "false"))
	assert.Equal(t, "false", requireOptionValue(t, db, key))
	assert.Equal(t, "false", common.OptionMap[key])
}
