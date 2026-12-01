package model

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/stretchr/testify/require"
)

func TestAuthArtworkOptionPersistence(t *testing.T) {
	db := useFrontendOptionMigrationDB(t)
	common.OptionMapRWMutex.Lock()
	previous := common.OptionMap
	common.OptionMap = map[string]string{}
	common.OptionMapRWMutex.Unlock()
	t.Cleanup(func() { common.OptionMapRWMutex.Lock(); common.OptionMap = previous; common.OptionMapRWMutex.Unlock() })
	key := system_setting.AuthArtworkOptionKey
	value := `{"version":1,"enabled":true,"showText":true,"defaultLanguage":"en","svg":"","locales":{"en":{"title":"Welcome"},"zhTW":{"title":"歡迎"}}}`
	require.NoError(t, UpdateOption(key, value))
	require.Equal(t, value, requireOptionValue(t, db, key))
	require.Equal(t, value, common.OptionMap[key])
	require.Error(t, UpdateOption(key, `{"version":99}`))
	require.Equal(t, value, requireOptionValue(t, db, key))
	require.Error(t, UpdateOptionsBulk(map[string]string{key: `{"version":99}`}))
	require.Equal(t, value, common.OptionMap[key])
	sqlDB, err := db.DB()
	require.NoError(t, err)
	require.NoError(t, sqlDB.Close())
	require.Error(t, UpdateOption(key, ""))
	require.Equal(t, value, common.OptionMap[key])
}
