package controller

import (
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestMailBroadcastPolishUsesSelectedTokenGroupBeforeDistribution(t *testing.T) {
	previousDB, previousLogDB := model.DB, model.LOG_DB
	previousMemory, previousRedis := common.MemoryCacheEnabled, common.RedisEnabled
	previousPause := common.PauseAPICallEnabled
	common.PauseAPICallEnabled = false
	t.Cleanup(func() {
		model.DB, model.LOG_DB = previousDB, previousLogDB
		common.MemoryCacheEnabled, common.RedisEnabled = previousMemory, previousRedis
		common.PauseAPICallEnabled = previousPause
	})
	db := setupModelListControllerTestDB(t)
	common.MemoryCacheEnabled = false
	require.NoError(t, i18n.Init())
	require.NoError(t, db.AutoMigrate(&model.Token{}, &model.Log{}, &model.GroupCompensation{}))

	previousGroups := setting.UserUsableGroups2JSONString()
	previousRatios := ratio_setting.GroupRatio2JSONString()
	t.Cleanup(func() {
		require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(previousGroups))
		require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(previousRatios))
	})
	require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(`{"default":"Default","vip":"VIP","auto":"Auto"}`))
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":1,"vip":1}`))

	user := model.User{Id: 1101, Username: "polish-admin", Password: "password", Group: "default", Status: common.UserStatusEnabled}
	require.NoError(t, db.Create(&user).Error)
	token := model.Token{UserId: user.Id, Key: "polish-vip-token-key", Name: "vip-token", Group: "vip", Status: common.TokenStatusEnabled, ExpiredTime: -1, UnlimitedQuota: true}
	require.NoError(t, db.Create(&token).Error)
	channel := model.Channel{Id: 41, Name: "vip-only", Type: 1, Key: "test-upstream-key", Status: common.ChannelStatusEnabled, Models: "gpt-6-astra", Group: "vip", Priority: common.GetPointer(int64(1))}
	require.NoError(t, db.Create(&channel).Error)
	require.NoError(t, channel.AddAbilities(db))

	router := gin.New()
	router.POST("/polish", func(c *gin.Context) {
		c.Set("id", user.Id)
		c.Request.URL.Path = "/pg/chat/completions"
		c.Next()
	}, middleware.BodyStorageCleanup(), PrepareMailBroadcastPolishToken, middleware.Distribute(), func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{
			"group":       common.GetContextKeyString(c, constant.ContextKeyUsingGroup),
			"token_group": common.GetContextKeyString(c, constant.ContextKeyTokenGroup),
			"token_id":    c.GetInt("token_id"),
			"channel_id":  c.GetInt("channel_id"),
		})
	})

	request := httptest.NewRequest(http.MethodPost, "/polish", strings.NewReader(`{"model":"gpt-6-astra"}`))
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("X-Polish-Token-ID", strconv.Itoa(token.Id))
	recorder := httptest.NewRecorder()
	router.ServeHTTP(recorder, request)

	require.Equal(t, http.StatusOK, recorder.Code)
	assert.Contains(t, recorder.Body.String(), `"group":"vip"`)
	assert.Contains(t, recorder.Body.String(), `"token_id":`+strconv.Itoa(token.Id))
	assert.Contains(t, recorder.Body.String(), `"token_group":"vip"`)
	assert.Contains(t, recorder.Body.String(), `"channel_id":41`)

	wrongGroup := httptest.NewRequest(http.MethodPost, "/polish", strings.NewReader(`{"model":"gpt-6-astra","group":"default"}`))
	wrongGroup.Header.Set("Content-Type", "application/json")
	wrongGroup.Header.Set("X-Polish-Token-ID", strconv.Itoa(token.Id))
	rejected := httptest.NewRecorder()
	router.ServeHTTP(rejected, wrongGroup)

	require.Equal(t, http.StatusForbidden, rejected.Code)
	assert.NotContains(t, rejected.Body.String(), `"token_id"`)

	t.Run("token model limit is checked before selecting the channel", func(t *testing.T) {
		require.NoError(t, db.Model(&token).Updates(map[string]any{"model_limits_enabled": true, "model_limits": "different-model"}).Error)
		request := httptest.NewRequest(http.MethodPost, "/polish", strings.NewReader(`{"model":"gpt-6-astra"}`))
		request.Header.Set("Content-Type", "application/json")
		request.Header.Set("X-Polish-Token-ID", strconv.Itoa(token.Id))
		response := httptest.NewRecorder()
		router.ServeHTTP(response, request)
		require.Equal(t, http.StatusForbidden, response.Code)
		assert.NotContains(t, response.Body.String(), `"channel_id"`)
	})

	t.Run("model list follows token permissions including custom auto groups", func(t *testing.T) {
		withSelfUseModeEnabled(t)
		previousAutoGroups := setting.AutoGroups2JsonString()
		previousMax := setting.GetMaxTokenAutoGroups()
		t.Cleanup(func() {
			require.NoError(t, setting.UpdateAutoGroupsByJsonString(previousAutoGroups))
			require.NoError(t, setting.UpdateMaxTokenAutoGroups(strconv.Itoa(previousMax)))
		})
		require.NoError(t, setting.UpdateAutoGroupsByJsonString(`["default","vip"]`))
		require.NoError(t, setting.UpdateMaxTokenAutoGroups("5"))
		require.NoError(t, db.Create(&[]model.Ability{
			{Group: "vip", Model: "other-vip-model", ChannelId: channel.Id, Enabled: true},
			{Group: "default", Model: "default-only-model", ChannelId: channel.Id, Enabled: true},
		}).Error)
		router.GET("/polish/models", func(c *gin.Context) {
			c.Set("id", user.Id)
			c.Next()
		}, MailBroadcastPolishModels)
		for _, tc := range []struct {
			name          string
			group         string
			limitsEnabled bool
			limits        string
			autoGroups    string
			want          []string
		}{
			{"restricted token", "vip", true, "gpt-6-astra,default-only-model,not-enabled", "", []string{"gpt-6-astra"}},
			{"unrestricted token", "vip", false, "", "", []string{"gpt-6-astra", "other-vip-model"}},
			{"empty allowlist", "vip", true, "", "", []string{}},
			{"inherited group", "", false, "", "", []string{"default-only-model"}},
			{"custom auto group", "auto", true, "gpt-6-astra,default-only-model", `["vip"]`, []string{"gpt-6-astra"}},
		} {
			t.Run(tc.name, func(t *testing.T) {
				require.NoError(t, db.Model(&token).Updates(map[string]any{
					"group": tc.group, "model_limits_enabled": tc.limitsEnabled,
					"model_limits": tc.limits, "auto_groups": tc.autoGroups,
				}).Error)
				request := httptest.NewRequest(http.MethodGet, "/polish/models", nil)
				request.Header.Set("X-Polish-Token-ID", strconv.Itoa(token.Id))
				response := httptest.NewRecorder()
				router.ServeHTTP(response, request)
				require.Equal(t, http.StatusOK, response.Code, response.Body.String())
				var result listModelsResponse
				require.NoError(t, common.Unmarshal(response.Body.Bytes(), &result))
				require.True(t, result.Success)
				ids := make([]string, 0, len(result.Data))
				for _, item := range result.Data {
					ids = append(ids, item.Id)
				}
				assert.ElementsMatch(t, tc.want, ids)
			})
		}

		t.Run("global pause blocks relay but permits inspecting models", func(t *testing.T) {
			common.PauseAPICallEnabled = true
			defer func() { common.PauseAPICallEnabled = false }()
			for _, method := range []string{http.MethodGet, http.MethodPost} {
				path := "/polish"
				if method == http.MethodGet {
					path += "/models"
				}
				request := httptest.NewRequest(method, path, strings.NewReader(`{"model":"gpt-6-astra"}`))
				request.Header.Set("Content-Type", "application/json")
				request.Header.Set("X-Polish-Token-ID", strconv.Itoa(token.Id))
				response := httptest.NewRecorder()
				router.ServeHTTP(response, request)
				if method == http.MethodGet {
					require.Equal(t, http.StatusOK, response.Code, response.Body.String())
				} else {
					require.Equal(t, http.StatusServiceUnavailable, response.Code)
					assert.Contains(t, response.Body.String(), `"code":"api_calls_paused"`)
				}
			}
		})

		t.Run("cannot inspect another users token", func(t *testing.T) {
			foreignToken := model.Token{UserId: user.Id + 1, Key: "foreign-polish-token", Status: common.TokenStatusEnabled, ExpiredTime: -1, UnlimitedQuota: true}
			require.NoError(t, db.Create(&foreignToken).Error)
			request := httptest.NewRequest(http.MethodGet, "/polish/models", nil)
			request.Header.Set("X-Polish-Token-ID", strconv.Itoa(foreignToken.Id))
			response := httptest.NewRecorder()
			router.ServeHTTP(response, request)
			require.Equal(t, http.StatusForbidden, response.Code)
		})
	})
}
