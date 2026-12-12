package controller

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	u "github.com/QuantumNous/new-api/pkg/upstreamsite"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestUpstreamKeyRateReportsUpstreamDenial(t *testing.T) {
	db := setupModelListControllerTestDB(t)
	upstream := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost && r.URL.Path == "/api/user/auth/refresh" {
			http.Error(w, "private upstream diagnostic", http.StatusForbidden)
			return
		}
		if r.URL.Path != "/api/usage/token/" || r.Header.Get("Authorization") != "Bearer fixture" {
			http.NotFound(w, r)
			return
		}
		http.Error(w, "private upstream diagnostic", http.StatusForbidden)
	}))
	defer upstream.Close()
	setting := system_setting.GetFetchSetting()
	original := *setting
	t.Cleanup(func() { *setting = original })
	setting.AllowPrivateIp = true
	setting.AllowedPorts = []string{"1-65535"}
	service.InitHttpClient()
	client := service.GetSSRFProtectedHTTPClient()
	transport := client.Transport
	client.Transport = upstream.Client().Transport
	t.Cleanup(func() { client.Transport = transport })
	require.NoError(t, db.Create(&model.Channel{Id: 28, Type: constant.ChannelTypeNewAPI, Key: "fixture", BaseURL: &upstream.URL}).Error)
	router := gin.New()
	router.GET("/:id/rate", GetUpstreamKeyRate)
	router.POST("/:id/:operation", func(c *gin.Context) { c.Set("id", 1); ManageUpstreamSite(c) })
	response := httptest.NewRecorder()
	router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/28/rate", nil))
	require.Equal(t, http.StatusBadGateway, response.Code)
	require.JSONEq(t, `{"success":false,"message":"The upstream server denied access (HTTP 403).","message_key":"The upstream server denied access (HTTP 403)."}`, response.Body.String())

	t.Run("saved connection survives refresh denial", func(t *testing.T) {
		require.NoError(t, db.AutoMigrate(&model.UpstreamLogin{}))
		session := u.UpstreamChannelSession{AccessToken: "old", RefreshToken: "refresh", ExpiresAt: time.Now().Add(-time.Minute), AuthKind: "token", UserID: 4, LastLoginAt: 123}
		binding := "newapi " + upstream.URL
		require.NoError(t, model.SaveUpstreamLogin(context.Background(), 1, 28, binding, &session))
		req := httptest.NewRequest(http.MethodPost, "/28/connection", strings.NewReader(`{"origin":"`+upstream.URL+`"}`))
		response := httptest.NewRecorder()
		router.ServeHTTP(response, req)
		require.Equal(t, http.StatusOK, response.Code)
		require.JSONEq(t, `{"success":true,"message":"","data":{"connected":null,"check_error_key":"The upstream server denied access (HTTP 403).","user_id":4,"last_login_at":123}}`, response.Body.String())
		var saved u.UpstreamChannelSession
		require.NoError(t, model.ReadUpstreamLogin(context.Background(), 1, 28, binding, &saved))
		require.Equal(t, session.RefreshToken, saved.RefreshToken)
	})
}

func TestUpstreamKeyRateSources(t *testing.T) {
	for _, tc := range []struct {
		name, kind, path, body string
		rate                   float64
		used                   int64
	}{
		{"free", "sub2api", "/v1/sub2api/billing", `{"effective_rate_multiplier":0}`, 0, 0},
		{"primary", "sub2api", "/v1/sub2api/groups", `{"groups":[{"effective_rate_multiplier":9},{"primary":true,"bound_to_key":true,"effective_rate_multiplier":1.5}]}`, 1.5, 0},
		{"current key rate", "newapi", "/api/usage/token/", `{"data":{"group_ratio":0.6}}`, 0.6, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r, e := readUpstreamKeyRate(tc.kind, func(path string) ([]byte, error) {
				if path == tc.path {
					return []byte(tc.body), nil
				}
				return nil, nil
			})
			require.NoError(t, e)
			require.NotNil(t, r.Rate)
			require.Equal(t, tc.rate, *r.Rate)
			require.Equal(t, tc.used, r.UsedAt)
		})
	}
}

func TestUpstreamKeyRateUsesPublishedPriceForBoundGroup(t *testing.T) {
	reading, err := readUpstreamKeyRate("newapi", func(path string) ([]byte, error) {
		if path == "/api/usage/token/" {
			return []byte(`{"data":{"group":"Codex-Pro","group_ratio":0.2}}`), nil
		}
		require.Equal(t, "/api/pricing", path)
		return []byte(`{"group_ratio":{"other":1.2,"Codex-Pro":0.21}}`), nil
	})
	require.NoError(t, err)
	require.Equal(t, "Codex-Pro", reading.GroupName)
	require.NotNil(t, reading.Rate)
	require.Equal(t, 0.21, *reading.Rate)
}
