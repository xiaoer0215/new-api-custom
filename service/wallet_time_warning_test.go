package service

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestWalletReminderPolicyFollowsAdminForExistingAndNewUsers(t *testing.T) {
	previousOptions, previousEnabled := common.OptionMap, common.QuotaRemindEnabled
	t.Cleanup(func() {
		common.OptionMap, common.QuotaRemindEnabled = previousOptions, previousEnabled
	})
	var legacy dto.UserSetting
	require.NoError(t, common.UnmarshalJsonStr(`{"quota_warning_enabled":false,"quota_time_warning_30m_enabled":false,"quota_time_warning_10m_enabled":false}`, &legacy))
	common.OptionMap = map[string]string{}
	common.QuotaRemindEnabled = true
	for _, tc := range []struct {
		name             string
		user             dto.UserSetting
		siteEnabled      bool
		early, urgent    string
		amount, m30, m10 bool
	}{
		{"default for new users", dto.UserSetting{}, true, "", "", true, true, true},
		{"legacy personal switches cannot block time tiers", legacy, true, "", "", false, true, true},
		{"only ten minutes enabled", legacy, true, "false", "true", false, false, true},
		{"only thirty minutes enabled", legacy, true, "true", "false", false, true, false},
		{"amount only", dto.UserSetting{}, true, "false", "false", true, false, false},
		{"site disabled", dto.UserSetting{}, false, "true", "true", false, false, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			common.QuotaRemindEnabled = tc.siteEnabled
			if tc.early != "" {
				common.OptionMap["QuotaTimeWarning30mEnabled"] = tc.early
				common.OptionMap["QuotaTimeWarning10mEnabled"] = tc.urgent
			}
			amount, warn30, warn10 := walletReminderPolicy(tc.user)
			assert.Equal(t, tc.amount, amount)
			assert.Equal(t, tc.m30, warn30)
			assert.Equal(t, tc.m10, warn10)
		})
	}
}

func TestWalletTimeNotice(t *testing.T) {
	require.NoError(t, i18n.Init())
	for _, lang := range []string{"zh-CN", "zh-TW", "en"} {
		notice := walletTimeNotice(lang, model.WalletTimeWarning{Tier: 10, Minutes: 8, RateUSD: 14.05, BalanceUSD: 2.30})
		assert.Equal(t, "quota_time_warning", notice.Type) // webhook and rate-limit key, independent of the email template
		assert.Contains(t, notice.Title, "10")
		assert.Contains(t, notice.Content, "$14.05")
		assert.Contains(t, notice.Content, "$2.30")
		assert.Contains(t, notice.Content, "8")
		assert.Contains(t, notice.Content, "10")
		assert.NotContains(t, notice.Content, "{{")
	}
}
