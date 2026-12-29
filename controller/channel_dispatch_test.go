package controller

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestDispatchSettingsPersistAndRejectInvalidPool(t *testing.T) {
	original, err := common.Marshal(operation_setting.GetDispatchPolicy())
	require.NoError(t, err)
	options, db, logs := common.OptionMap, model.DB, model.LOG_DB
	common.OptionMap = make(map[string]string)
	t.Cleanup(func() {
		common.OptionMap, model.DB, model.LOG_DB = options, db, logs
		require.NoError(t, operation_setting.LoadDispatchPolicy(string(original)))
	})
	store := setupModelListControllerTestDB(t)
	require.NoError(t, store.AutoMigrate(&model.Option{}, &model.DispatchPriceState{}))
	require.NoError(t, store.Create(&model.Channel{Id: 42, Name: "example", Group: "test-scope", Key: "never-return-this-value"}).Error)
	route := gin.New()
	route.GET("/settings", GetDispatchSettings)
	route.PUT("/settings", SaveDispatchSettings)
	route.GET("/status", GetDispatchStatus)
	perform := func(method, path, body string, want bool) string {
		w := httptest.NewRecorder()
		route.ServeHTTP(w, httptest.NewRequest(method, path, bytes.NewBufferString(body)))
		require.Equal(t, http.StatusOK, w.Code)
		var result struct{ Success bool }
		require.NoError(t, common.Unmarshal(w.Body.Bytes(), &result))
		require.Equal(t, want, result.Success, w.Body.String())
		assert.NotContains(t, w.Body.String(), "never-return-this-value")
		return w.Body.String()
	}
	perform("PUT", "/settings", `{"enabled":true,"groups":["test-scope"],"channels":{"42":{"concurrency":1,"pool":"a"}},"pools":{"a":{"rpm":5}}}`, true)
	require.True(t, operation_setting.GetDispatchPolicy().Applies("test-scope"))
	require.False(t, operation_setting.GetDispatchPolicy().Applies("other"))
	assert.Contains(t, perform("GET", "/settings", "", true), "example")
	assert.Contains(t, perform("GET", "/status", "", true), "effective_concurrency")
	perform("PUT", "/settings", `{"enabled":false,"channels":{"42":{"pool":"missing"}},"pools":{}}`, false)
	perform("PUT", "/settings", `{"enabled":false}`, false)
	var saved model.Option
	require.NoError(t, store.Where(&model.Option{Key: operation_setting.DispatchPolicyKey}).First(&saved).Error)
	parsed, err := operation_setting.ParseDispatchPolicy(saved.Value)
	require.NoError(t, err)
	assert.True(t, parsed.Enabled)
	assert.Equal(t, 1, parsed.Channels["42"].Concurrency)
	assert.Equal(t, parsed, operation_setting.GetDispatchPolicy())
}
