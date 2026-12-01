package controller

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/console_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestContactMethodsOptionAndPublicStatus(t *testing.T) {
	db := modelManagementDB(t, "sqlite", "")
	cs := console_setting.GetConsoleSetting()
	cs.ContactMethods, cs.ContactEnabled, cs.ContactTitle = "", true, "old support"
	status := func() map[string]any {
		response := httptest.NewRecorder()
		ctx, _ := gin.CreateTestContext(response)
		ctx.Request = httptest.NewRequest(http.MethodGet, "/api/status", nil)
		GetStatus(ctx)
		var payload struct{ Data map[string]any }
		require.NoError(t, common.Unmarshal(response.Body.Bytes(), &payload))
		return payload.Data
	}
	save := func(value any) bool {
		body, err := common.Marshal(OptionUpdateRequest{Key: console_setting.ContactMethodsOptionKey, Value: value})
		require.NoError(t, err)
		response := httptest.NewRecorder()
		ctx, _ := gin.CreateTestContext(response)
		ctx.Request = httptest.NewRequest(http.MethodPut, "/api/option/", bytes.NewReader(body))
		UpdateOption(ctx)
		var payload struct{ Success bool }
		require.NoError(t, common.Unmarshal(response.Body.Bytes(), &payload))
		return payload.Success
	}
	require.Nil(t, status()["contact_methods"])
	require.Equal(t, "old support", status()["contact_title"])
	const saved = `[{"kind":"ticket","enabled":true},{"kind":"email","enabled":false,"address":"draft@example.org"}]`
	require.True(t, save(saved))
	var persisted model.Option
	require.NoError(t, db.First(&persisted, model.Option{Key: console_setting.ContactMethodsOptionKey}).Error)
	require.Equal(t, saved, persisted.Value)
	visible := status()
	require.NotContains(t, visible, "contact_title")
	require.Equal(t, []any{map[string]any{"kind": "ticket", "enabled": true, "address": "/ticket", "title": "", "title_zh": "", "caption": "", "caption_zh": "", "image": ""}}, visible["contact_methods"])
	require.False(t, save(`[{"kind":"email","enabled":true}]`))
	require.False(t, save([]any{}))
	require.Equal(t, saved, cs.ContactMethods)
	require.True(t, save(`[]`))
	require.Equal(t, []any{}, status()["contact_methods"])
}
