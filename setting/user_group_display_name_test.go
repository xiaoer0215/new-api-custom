package setting

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestGetUserGroupDisplayNamesEnglishCopyUsesOnlyEnglishAliases(t *testing.T) {
	original := UserGroupDisplayNames2JSONString()
	t.Cleanup(func() {
		require.NoError(t, UpdateUserGroupDisplayNamesByJSONString(original))
	})

	require.NoError(t, UpdateUserGroupDisplayNamesByJSONString(
		"{\"vip\":{\"en\":\"VIP\",\"zh_tw\":\"貴賓\"},\"regional\":{\"zh_tw\":\"區域\"}}",
	))

	englishNames := GetUserGroupDisplayNamesEnglishCopy()
	assert.Equal(t, "VIP", englishNames["vip"])
	assert.Equal(t, "regional", englishNames["regional"])
	assert.NotContains(t, englishNames, "貴賓")
	assert.NotContains(t, englishNames, "區域")
}
