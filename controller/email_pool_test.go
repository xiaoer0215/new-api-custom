package controller

import (
	"bytes"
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

func TestEmailPoolSettingsSaveAndRedaction(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(&model.Option{}, &model.SystemTask{}))
	previousDB, redis := model.DB, common.RedisEnabled
	model.DB, common.RedisEnabled = db, false
	t.Cleanup(func() {
		model.DB, common.RedisEnabled = previousDB, redis
		conn, err := db.DB()
		require.NoError(t, err)
		require.NoError(t, conn.Close())
	})
	configureEmailDelivery(t, map[string]string{})
	type result struct {
		Success bool                     `json:"success"`
		Data    common.EmailPoolSnapshot `json:"data"`
	}
	call := func(method string, handler gin.HandlerFunc, body any) result {
		t.Helper()
		data, err := common.Marshal(body)
		require.NoError(t, err)
		response := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(response)
		c.Request = httptest.NewRequest(method, "/api/option/email-pool", bytes.NewReader(data))
		handler(c)
		assert.NotContains(t, response.Body.String(), "private-credential")
		var r result
		require.NoError(t, common.Unmarshal(response.Body.Bytes(), &r))
		return r
	}
	initial := call(http.MethodGet, GetEmailPool, nil)
	require.True(t, initial.Success)
	assert.False(t, initial.Data.Config.Enabled)
	require.NotNil(t, initial.Data.Config.Channels)
	cfg := common.EmailPoolConfig{Enabled: true, Strategy: "weighted", Channels: []common.EmailRelay{
		{ID: "extra", Name: "邮件备用", Enabled: true, Type: "smtp", Host: "mail.example.org", From: "sender@example.org", Port: 587, Username: "account", Security: "starttls", Secret: "private-credential", Weight: 1},
	}}
	created := call(http.MethodPut, UpdateEmailPool, cfg)
	require.True(t, created.Success)
	require.Len(t, created.Data.Config.Channels, 1)
	assert.True(t, created.Data.Config.Channels[0].HasSecret)
	assert.Empty(t, created.Data.Config.Channels[0].Secret)
	all := httptest.NewRecorder()
	context, _ := gin.CreateTestContext(all)
	context.Request = httptest.NewRequest(http.MethodGet, "/api/option/", nil)
	GetOptions(context)
	assert.NotContains(t, all.Body.String(), common.EmailPoolOptionKey)
	assert.NotContains(t, all.Body.String(), "private-credential")
	assert.False(t, call(http.MethodPut, UpdateOption, OptionUpdateRequest{Key: common.EmailPoolOptionKey, Value: "{}"}).Success)
	// A fresh read must restore settings from storage after an in-memory reset.
	delete(common.OptionMap, common.EmailPoolOptionKey)
	require.NoError(t, model.LoadOptionsFromDatabase())
	loaded := call(http.MethodGet, GetEmailPool, nil)
	require.Equal(t, created.Data.Config, loaded.Data.Config)
	next := loaded.Data.Config
	next.Channels[0].Priority = 5
	saved := call(http.MethodPut, UpdateEmailPool, next)
	require.True(t, saved.Success)
	assert.Contains(t, common.OptionMap[common.EmailPoolOptionKey], "private-credential")
	assert.False(t, call(http.MethodPut, UpdateEmailPool, next).Success, "stale write")
	next = saved.Data.Config
	next.Channels[0].Host = "other.example.org"
	assert.False(t, call(http.MethodPut, UpdateEmailPool, next).Success, "credential must not follow a changed endpoint")
	next.Channels[0].Host = "mail.example.org"
	next.Channels = append(next.Channels, next.Channels[0])
	assert.False(t, call(http.MethodPut, UpdateEmailPool, next).Success, "duplicate identifiers")
	next.Channels = []common.EmailRelay{}
	next.Enabled = false
	require.True(t, call(http.MethodPut, UpdateEmailPool, next).Success)
	var row model.Option
	require.NoError(t, db.First(&row, &model.Option{Key: common.EmailPoolOptionKey}).Error)
	assert.False(t, strings.Contains(row.Value, "private-credential"))
}
