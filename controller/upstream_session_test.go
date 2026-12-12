package controller

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"sync/atomic"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/model"
	u "github.com/QuantumNous/new-api/pkg/upstreamsite"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestActiveUpstreamSessionRotation(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "session.db")+"?_pragma=busy_timeout(5000)"), &gorm.Config{})
	require.NoError(t, err)
	conn, err := db.DB()
	require.NoError(t, err)
	old := model.DB
	model.DB = db
	t.Cleanup(func() { model.DB = old; _ = conn.Close() })
	require.NoError(t, db.AutoMigrate(&model.UpstreamLogin{}))
	setting := system_setting.GetFetchSetting()
	original := *setting
	t.Cleanup(func() { *setting = original })
	setting.AllowPrivateIp = true
	setting.AllowedPorts = []string{"1-65535"}
	service.InitHttpClient()
	var calls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		assert.Equal(t, http.MethodPost, r.Method)
		assert.Equal(t, "/api/user/auth/refresh", r.URL.Path)
		assert.Equal(t, "http://"+r.Host, r.Header.Get("Origin"))
		assert.Equal(t, "new_api_refresh=first", r.Header.Get("Cookie"))
		w.Header().Set("Set-Cookie", "new_api_refresh=second; HttpOnly; Path=/api/user/auth")
		fmt.Fprintf(w, `{"success":true,"data":{"user":{"id":4},"access_token":"renewed","access_expires_at":%d}}`, time.Now().Add(time.Hour).Unix())
	}))
	defer server.Close()
	ctx := context.Background()
	client := u.NewUpstreamChannelClient()
	client.SetPrivateTargetsAllowed(true)
	session := u.UpstreamChannelSession{AccessToken: "expired", ExpiresAt: time.Now().Add(-time.Hour), UserID: 4, AuthKind: "token", FeedScope: "feed", LastLoginAt: 123}
	binding := "newapi " + server.URL
	require.NoError(t, model.SaveUpstreamLogin(ctx, 1, 28, binding, &session))
	_, err = activeUpstreamSession(ctx, client, 1, 28, "newapi", server.URL)
	require.ErrorIs(t, err, u.ErrUpstreamLoginExpired)
	session.RefreshToken = "first"
	require.NoError(t, model.SaveUpstreamLogin(ctx, 1, 28, binding, &session))
	errs := make(chan error, 2)
	for range 2 {
		go func() {
			_, err := activeUpstreamSession(ctx, client, 1, 28, "newapi", server.URL)
			errs <- err
		}()
	}
	firstErr, secondErr := <-errs, <-errs
	require.NoError(t, firstErr)
	require.NoError(t, secondErr)
	assert.EqualValues(t, 1, calls.Load())
	var saved u.UpstreamChannelSession
	require.NoError(t, model.ReadUpstreamLogin(ctx, 1, 28, binding, &saved))
	assert.Equal(t, "second", saved.RefreshToken)
	assert.Equal(t, "renewed", saved.AccessToken)
	assert.Equal(t, session.FeedScope, saved.FeedScope)
	assert.Equal(t, session.LastLoginAt, saved.LastLoginAt)
}
