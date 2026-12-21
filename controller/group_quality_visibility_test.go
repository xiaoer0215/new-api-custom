package controller

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestGroupQualityVisibilityPreservesOtherModules(t *testing.T) {
	db := setupModelListControllerTestDB(t)
	require.NoError(t, db.AutoMigrate(&model.Option{}, &model.SystemTask{}, &model.AuditLog{}))
	const key = "SidebarModulesAdmin"
	const initial = `{"console":{"enabled":true,"token":false},"chat":{"enabled":false}}`
	require.NoError(t, db.Create(&model.Option{Key: key, Value: initial}).Error)
	old := common.OptionMap
	common.OptionMap = map[string]string{key: initial}
	t.Cleanup(func() { common.OptionMap = old })
	events := common.SubscribeConsoleEvents(17, false)
	require.NotNil(t, events)
	defer events.Close()
	call := func(body string, status int) {
		t.Helper()
		w := httptest.NewRecorder()
		ctx, _ := gin.CreateTestContext(w)
		ctx.Request = httptest.NewRequest(http.MethodPut, "/api/channel/quality/visibility", strings.NewReader(body))
		ctx.Set("id", 3)
		ctx.Set("role", common.RoleAdminUser)
		SetGroupQualityVisibility(ctx)
		require.Equal(t, status, w.Code, w.Body.String())
	}
	call(`{}`, http.StatusBadRequest)
	assert.Empty(t, events.Take())
	call(`{"visible":false,"chat":{"enabled":true}}`, http.StatusOK)
	assert.Contains(t, events.Take(), common.ConsoleAppearance)
	var option model.Option
	require.NoError(t, db.First(&option, &model.Option{Key: key}).Error)
	assert.JSONEq(t, `{"console":{"enabled":true,"token":false,"group_quality":false},"chat":{"enabled":false}}`, option.Value)
	visible, enabled := model.GroupQualityVisibility()
	assert.False(t, visible)
	assert.True(t, enabled)
	call(`{"visible":true}`, http.StatusOK)
	assert.Contains(t, events.Take(), common.ConsoleAppearance)
	visible, enabled = model.GroupQualityVisibility()
	assert.True(t, visible && enabled)
	require.NoError(t, model.UpdateOption(key, initial))
	assert.Contains(t, events.Take(), common.ConsoleAppearance)
	visible, enabled = model.GroupQualityVisibility()
	assert.False(t, visible)
	assert.True(t, enabled)
}
