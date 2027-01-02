package model

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestSaveEmailTemplatesUsesRevisionAndPersistsConfig(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(&Option{}, &SystemTask{}))
	previousDB, previousOptions, redis := DB, common.OptionMap, common.RedisEnabled
	DB, common.RedisEnabled = db, false
	common.OptionMapRWMutex.Lock()
	common.OptionMap = make(map[string]string)
	common.OptionMapRWMutex.Unlock()
	t.Cleanup(func() {
		DB, common.RedisEnabled = previousDB, redis
		common.OptionMapRWMutex.Lock()
		common.OptionMap = previousOptions
		common.OptionMapRWMutex.Unlock()
		conn, err := db.DB()
		require.NoError(t, err)
		require.NoError(t, conn.Close())
	})

	defaults := common.DefaultEmailTemplates()
	var legacy []common.EmailTemplate
	for i, item := range defaults {
		switch item.Event {
		case common.EmailTemplateTopUpCredited, common.EmailTemplateAffiliateCommission,
			common.EmailTemplateAffiliateWithdrawal, common.EmailTemplateQuotaTimeWarning:
			defaults[i].Subject = "Custom " + item.Subject
		default:
			legacy = append(legacy, item)
		}
	}
	config := common.EmailTemplateConfig{Revision: 0, Templates: defaults}
	require.NoError(t, SaveEmailTemplates(config))
	assert.Contains(t, common.OptionMap[common.EmailTemplateOptionKey], "verification")

	config.Revision = 0
	assert.Error(t, SaveEmailTemplates(config), "stale revisions must not overwrite saved templates")
	config.Revision = 1
	config.Templates = legacy
	config.Templates[0].Subject = "Updated {{.SystemName}} verification"
	require.NoError(t, SaveEmailTemplates(config))

	var saved Option
	require.NoError(t, db.First(&saved, &Option{Key: common.EmailTemplateOptionKey}).Error)
	var stored common.EmailTemplateConfig
	require.NoError(t, common.UnmarshalJsonStr(saved.Value, &stored))
	assert.Equal(t, uint64(2), stored.Revision)
	assert.Equal(t, "Updated {{.SystemName}} verification", stored.Templates[0].Subject)
	defaults[0] = config.Templates[0]
	assert.ElementsMatch(t, defaults, stored.Templates, "saving from an older editor must preserve all dedicated templates")
}

func TestSaveEmailLanguagePolicyUsesRevisionAndUpdatesRuntimeOption(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(&Option{}))
	previousDB, previousOptions, redis := DB, common.OptionMap, common.RedisEnabled
	DB, common.RedisEnabled = db, false
	common.OptionMapRWMutex.Lock()
	common.OptionMap = make(map[string]string)
	common.OptionMapRWMutex.Unlock()
	t.Cleanup(func() {
		DB, common.RedisEnabled = previousDB, redis
		common.OptionMapRWMutex.Lock()
		common.OptionMap = previousOptions
		common.OptionMapRWMutex.Unlock()
		conn, err := db.DB()
		require.NoError(t, err)
		require.NoError(t, conn.Close())
	})

	policy := common.DefaultEmailLanguagePolicy()
	policy.EnglishAndOther = "zh-CN"
	require.NoError(t, SaveEmailLanguagePolicy(policy))
	assert.Equal(t, "zh-CN", common.ResolveEmailTemplateLanguage("en"))
	assert.NotEmpty(t, common.OptionMap[common.EmailLanguagePolicyOptionKey])

	var saved Option
	require.NoError(t, db.First(&saved, &Option{Key: common.EmailLanguagePolicyOptionKey}).Error)
	var stored common.EmailLanguagePolicy
	require.NoError(t, common.UnmarshalJsonStr(saved.Value, &stored))
	assert.Equal(t, uint64(1), stored.Revision)
	assert.Equal(t, "zh-CN", stored.EnglishAndOther)

	policy.Revision = 0
	assert.Error(t, SaveEmailLanguagePolicy(policy), "stale revisions must not overwrite the saved policy")
	policy.Revision = 1
	policy.SimplifiedChinese = "de"
	assert.Error(t, SaveEmailLanguagePolicy(policy), "only supported template languages can be selected")
}
