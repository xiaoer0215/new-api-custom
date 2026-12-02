package model

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestWebRegionOptionPersistence(t *testing.T) {
	db := useFrontendOptionMigrationDB(t)
	common.OptionMapRWMutex.Lock()
	previous := common.OptionMap
	common.OptionMap = map[string]string{}
	common.OptionMapRWMutex.Unlock()
	t.Cleanup(func() {
		common.OptionMapRWMutex.Lock()
		common.OptionMap = previous
		common.OptionMapRWMutex.Unlock()
	})
	key := system_setting.WebRegionRestrictionOptionKey
	countriesKey := system_setting.WebRegionCountriesOptionKey
	assert.Empty(t, system_setting.WebRegionRestrictedCountries())
	require.Error(t, UpdateOption(key, "true"))
	require.NoError(t, UpdateOption(countriesKey, "us, JP,us"))
	assert.Equal(t, []string{"JP", "US"}, system_setting.WebRegionRestrictedCountries())
	assert.Equal(t, "JP,US", requireOptionValue(t, db, countriesKey))
	for _, invalid := range []string{"XX", "CN,ZZ", "CN,,US", "USA"} {
		require.Error(t, UpdateOption(countriesKey, invalid))
		assert.Equal(t, "JP,US", requireOptionValue(t, db, countriesKey))
	}
	assert.False(t, system_setting.WebRegionRestrictionEnabled())
	require.NoError(t, UpdateOption(key, "true"))
	assert.True(t, system_setting.WebRegionRestrictionEnabled())
	require.Error(t, UpdateOption(countriesKey, ""))
	assert.Equal(t, "JP,US", requireOptionValue(t, db, countriesKey))
	assert.Equal(t, "true", requireOptionValue(t, db, key))
	require.Error(t, UpdateOption(key, "1"))
	assert.Equal(t, "true", requireOptionValue(t, db, key))
	require.NoError(t, UpdateOption(key, "false"))
	assert.False(t, system_setting.WebRegionRestrictionEnabled())
	require.NoError(t, UpdateOption(countriesKey, ""))
	assert.Empty(t, system_setting.WebRegionRestrictedCountries())
	assert.Empty(t, requireOptionValue(t, db, countriesKey))
	sqlDB, err := db.DB()
	require.NoError(t, err)
	require.NoError(t, sqlDB.Close())
	require.Error(t, UpdateOption(key, "true"))
	assert.False(t, system_setting.WebRegionRestrictionEnabled(), "failed writes must not enable the restriction")
}
