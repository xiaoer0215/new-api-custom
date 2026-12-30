package controller

import (
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestMigratedNotificationSettingsPreserveCustomPreferences(t *testing.T) {
	for _, role := range []int{common.RoleCommonUser, common.RoleAdminUser} {
		t.Run(strconv.Itoa(role), func(t *testing.T) {
			db := setupManageUserTestDB(t)
			on := true
			previous := dto.UserSetting{Language: "zhCN", SidebarModules: `{"custom":true}`, BillingPreference: "wallet_only", ChannelNotifyEnabled: &on, WebhookSecret: "test-not-a-real-secret"}
			encoded, err := common.Marshal(previous)
			require.NoError(t, err)
			user := model.User{Username: "settings-migration", AffCode: "settings-migration", Role: role, Status: common.UserStatusEnabled, Setting: string(encoded)}
			require.NoError(t, db.Create(&user).Error)
			recorder := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(recorder)
			c.Request = httptest.NewRequest(http.MethodPut, "/api/user/setting", strings.NewReader(`{"notify_type":"email","quota_warning_threshold":0,"quota_warning_enabled":false,"channel_notify_enabled":false}`))
			c.Request.Header.Set("Content-Type", "application/json")
			c.Set("id", user.Id)
			UpdateUserSetting(c)
			assert.Contains(t, recorder.Body.String(), `"success":true`)
			require.NoError(t, db.First(&user, user.Id).Error)
			current := user.GetSetting()
			assert.Equal(t, 2*common.QuotaPerUnit, current.QuotaWarningThreshold)
			assert.Equal(t, previous.Language, current.Language)
			assert.Equal(t, previous.SidebarModules, current.SidebarModules)
			assert.Equal(t, previous.BillingPreference, current.BillingPreference)
			assert.Equal(t, previous.WebhookSecret, current.WebhookSecret)
			require.NotNil(t, current.RecordIpLog)
			assert.True(t, *current.RecordIpLog, "an unset IP preference defaults to enabled")
			require.NotNil(t, current.QuotaWarningEnabled)
			assert.False(t, *current.QuotaWarningEnabled)
			require.NotNil(t, current.ChannelNotifyEnabled)
			assert.Equal(t, role < common.RoleAdminUser, *current.ChannelNotifyEnabled)
		})
	}
}

func TestUserSettingPreservesExplicitIPRecordingChoice(t *testing.T) {
	db := setupManageUserTestDB(t)
	user := model.User{Username: "ip-recording-choice", AffCode: "ip-recording-choice", Role: common.RoleCommonUser, Status: common.UserStatusEnabled}
	require.NoError(t, db.Create(&user).Error)

	for _, requestBody := range []string{
		`{"notify_type":"email","record_ip_log":false}`,
		`{"notify_type":"email"}`,
	} {
		recorder := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(recorder)
		c.Request = httptest.NewRequest(http.MethodPut, "/api/user/setting", strings.NewReader(requestBody))
		c.Request.Header.Set("Content-Type", "application/json")
		c.Set("id", user.Id)
		UpdateUserSetting(c)
		assert.Contains(t, recorder.Body.String(), `"success":true`)
		require.NoError(t, db.First(&user, user.Id).Error)
		setting := user.GetSetting()
		require.NotNil(t, setting.RecordIpLog)
		assert.False(t, *setting.RecordIpLog, "omitted updates preserve an explicit opt-out")
	}
}

func TestUserSettingIgnoresLegacyWalletTimeWarnings(t *testing.T) {
	db := setupManageUserTestDB(t)
	user := model.User{
		Username: "time-warning", AffCode: "time-warning", Role: common.RoleCommonUser, Status: common.UserStatusEnabled,
		Setting: `{"quota_time_warning_30m_enabled":false,"quota_time_warning_10m_enabled":true,"quota_warning_enabled":false}`,
	}
	require.NoError(t, db.Create(&user).Error)
	for _, body := range []string{
		`{"notify_type":"email","quota_time_warning_30m_enabled":true,"quota_time_warning_10m_enabled":false}`,
		`{"notify_type":"email","record_ip_log":false}`,
	} {
		recorder := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(recorder)
		c.Request = httptest.NewRequest(http.MethodPut, "/api/user/setting", strings.NewReader(body))
		c.Request.Header.Set("Content-Type", "application/json")
		c.Set("id", user.Id)
		UpdateUserSetting(c)
		require.Contains(t, recorder.Body.String(), `"success":true`)
		require.NoError(t, db.First(&user, user.Id).Error)
		assert.NotContains(t, user.Setting, "quota_time_warning_30m_enabled")
		assert.NotContains(t, user.Setting, "quota_time_warning_10m_enabled")
		require.NotNil(t, user.GetSetting().QuotaWarningEnabled)
		assert.False(t, *user.GetSetting().QuotaWarningEnabled)
	}
}

func TestUserSettingEnforcesMinimumBalanceReminder(t *testing.T) {
	db := setupManageUserTestDB(t)
	user := model.User{Username: "reminder-minimum", AffCode: "reminder-minimum", Role: common.RoleCommonUser, Status: common.UserStatusEnabled}
	require.NoError(t, db.Create(&user).Error)
	for _, input := range []float64{1, common.QuotaPerUnit, 2 * common.QuotaPerUnit, 3 * common.QuotaPerUnit} {
		encoded, err := common.Marshal(map[string]any{"notify_type": "email", "quota_warning_threshold": input})
		require.NoError(t, err)
		recorder := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(recorder)
		c.Request = httptest.NewRequest(http.MethodPut, "/api/user/setting", strings.NewReader(string(encoded)))
		c.Request.Header.Set("Content-Type", "application/json")
		c.Set("id", user.Id)
		UpdateUserSetting(c)
		assert.Contains(t, recorder.Body.String(), `"success":true`)
		require.NoError(t, db.First(&user, user.Id).Error)
		assert.Equal(t, max(2*common.QuotaPerUnit, input), user.GetSetting().QuotaWarningThreshold)
	}
}
