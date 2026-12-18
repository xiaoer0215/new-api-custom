package controller

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestUpdateOptionRejectsRetiredFrontendTheme(t *testing.T) {
	response := httptest.NewRecorder()
	context, _ := gin.CreateTestContext(response)
	context.Request = httptest.NewRequest(
		http.MethodPut,
		"/api/option/",
		strings.NewReader(`{"key":"theme.frontend","value":"classic"}`),
	)

	UpdateOption(context)

	assert.Equal(t, http.StatusOK, response.Code)
	assert.JSONEq(t, `{"success":false,"message":"The Classic frontend has been removed. The theme can only be set to default","message_key":"The Classic frontend has been removed. The theme can only be set to default"}`, response.Body.String())
}

func TestGetStatusAdvertisesDefaultDashboard(t *testing.T) {
	previousMap := common.OptionMap
	common.OptionMap = map[string]string{}
	t.Cleanup(func() { common.OptionMap = previousMap })
	response := httptest.NewRecorder()
	context, _ := gin.CreateTestContext(response)
	context.Request = httptest.NewRequest(http.MethodGet, "/api/status", nil)

	GetStatus(context)

	var payload struct {
		Success bool           `json:"success"`
		Data    map[string]any `json:"data"`
	}
	require.NoError(t, common.Unmarshal(response.Body.Bytes(), &payload))
	assert.True(t, payload.Success)
	assert.Equal(t, "default", payload.Data["theme"])
}

func consoleTestDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(&model.Option{}, &model.Log{}, &model.User{}))
	connection, err := db.DB()
	require.NoError(t, err)
	connection.SetMaxOpenConns(1)
	oldDB, oldMap := model.DB, common.OptionMap
	oldLogDB, oldRedis := model.LOG_DB, common.RedisEnabled
	model.LOG_DB, common.RedisEnabled = db, false
	model.DB, common.OptionMap = db, map[string]string{}
	t.Cleanup(func() {
		model.LOG_DB, common.RedisEnabled = oldLogDB, oldRedis
		model.DB, common.OptionMap = oldDB, oldMap
		_ = connection.Close()
	})
	return db
}

func TestSiteThemePersistsAndIsPublic(t *testing.T) {
	db := consoleTestDB(t)
	browser := common.SubscribeConsoleEvents(49, false)
	t.Cleanup(browser.Close)
	const theme = `{"preset":"forest-whisper","mode":"dark","accent":"#16835F","radius":"0.4","variant":"sidebar","layout":"default","contentLayout":"full","dir":"ltr"}`
	for _, tc := range []struct {
		value string
		valid bool
	}{
		{strings.TrimSuffix(theme, "}") + `,"private":"extra field"}`, true},
		{strings.Replace(theme, "forest-whisper", "unknown-preset", 1), false},
		{strings.Replace(theme, "#16835F", "url(example)", 1), false},
		{strings.Replace(theme, "0.4", "2rem", 1), false},
		{`{"mode":"system"}`, false},
	} {
		body, err := common.Marshal(map[string]string{"key": "SiteTheme", "value": tc.value})
		require.NoError(t, err)
		response := httptest.NewRecorder()
		ctx, _ := gin.CreateTestContext(response)
		ctx.Request = httptest.NewRequest(http.MethodPut, "/api/option/", strings.NewReader(string(body)))
		UpdateOption(ctx)
		var result struct{ Success bool }
		require.NoError(t, common.Unmarshal(response.Body.Bytes(), &result))
		require.Equal(t, tc.valid, result.Success, response.Body.String())
		changes := browser.Take()
		if tc.valid {
			assert.Equal(t, []common.ConsoleTopic{common.ConsoleAppearance}, changes)
		} else {
			assert.Empty(t, changes)
		}
	}
	var saved model.Option
	require.NoError(t, db.First(&saved, &model.Option{Key: "SiteTheme"}).Error)
	assert.JSONEq(t, theme, saved.Value)

	response := httptest.NewRecorder()
	ctx, _ := gin.CreateTestContext(response)
	ctx.Request = httptest.NewRequest(http.MethodGet, "/api/status", nil)
	GetStatus(ctx)
	var payload struct{ Data map[string]any }
	require.NoError(t, common.Unmarshal(response.Body.Bytes(), &payload))
	got, err := common.Marshal(payload.Data["site_theme"])
	require.NoError(t, err)
	assert.JSONEq(t, theme, string(got))
	assert.Equal(t, "0.4", payload.Data["site_corner_radius"])
}

func TestSiteCornerRadiusPersistsAndIsPublic(t *testing.T) {
	db := consoleTestDB(t)
	for _, value := range []string{"0.4", "9rem"} {
		body, err := common.Marshal(map[string]string{"key": "SiteCornerRadius", "value": value})
		require.NoError(t, err)
		response := httptest.NewRecorder()
		ctx, _ := gin.CreateTestContext(response)
		ctx.Request = httptest.NewRequest(http.MethodPut, "/api/option/", strings.NewReader(string(body)))
		UpdateOption(ctx)
		var result struct{ Success bool }
		require.NoError(t, common.Unmarshal(response.Body.Bytes(), &result))
		require.Equal(t, value == "0.4", result.Success)
	}
	var saved model.Option
	require.NoError(t, db.First(&saved, &model.Option{Key: "SiteCornerRadius"}).Error)
	assert.Equal(t, "0.4", saved.Value)
	response := httptest.NewRecorder()
	ctx, _ := gin.CreateTestContext(response)
	ctx.Request = httptest.NewRequest(http.MethodGet, "/api/status", nil)
	GetStatus(ctx)
	var payload struct{ Data map[string]any }
	require.NoError(t, common.Unmarshal(response.Body.Bytes(), &payload))
	assert.Equal(t, "0.4", payload.Data["site_corner_radius"])
}
