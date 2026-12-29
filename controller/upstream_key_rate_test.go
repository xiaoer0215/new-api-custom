package controller

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	u "github.com/QuantumNous/new-api/pkg/upstreamsite"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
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
	require.NotNil(t, reading.effective)
	require.Equal(t, 0.2, *reading.effective)
}

func TestDispatchPriceSourceRejectsAmbiguousRates(t *testing.T) {
	t.Run("billing disabled with verified primary group", func(t *testing.T) {
		reading, err := readUpstreamRate("sub2api", func(path string) ([]byte, error) {
			if path == "/v1/sub2api/billing" {
				return nil, common.NewMessage("The upstream server denied access (HTTP 403).")
			}
			require.Equal(t, "/v1/sub2api/groups", path)
			return []byte(`{"groups":[{"bound_to_key":true,"primary":true,"effective_rate_multiplier":0.065}]}`), nil
		}, false)
		require.NoError(t, err)
		require.NotNil(t, reading.effective)
		assert.Equal(t, 0.065, *reading.effective)
	})
	for _, tc := range []struct{ name, kind, body string }{
		{"auto groups", "newapi", `{"data":{"group":"auto","group_ratio":20}}`},
		{"unsuccessful response", "newapi", `{"success":false,"data":{"group_ratio":0}}`},
		{"no key-level rate", "newapi", `{"data":{"group":"published-only"}}`},
		{"failed billing", "sub2api", `{"success":false,"effective_rate_multiplier":0}`},
		{"other groups", "sub2api", `{"groups":[{"primary":true,"bound_to_key":false,"effective_rate_multiplier":20}]}`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			reading, err := readUpstreamRate(tc.kind, func(path string) ([]byte, error) {
				require.NotEqual(t, "/api/pricing", path)
				return []byte(tc.body), nil
			}, false)
			require.NoError(t, err)
			require.Nil(t, reading.effective)
		})
	}
}

func TestDispatchPriceScheduledSampling(t *testing.T) {
	db := setupModelListControllerTestDB(t)
	require.NoError(t, db.AutoMigrate(&model.DispatchPriceState{}, &model.ObservedUpstreamRate{}))
	ctx := context.Background()
	previous, err := common.Marshal(operation_setting.GetDispatchPolicy())
	require.NoError(t, err)
	t.Cleanup(func() {
		assert.NoError(t, operation_setting.LoadDispatchPolicy(string(previous)))
		assert.NoError(t, model.RefreshDispatchPrices(ctx, operation_setting.GetDispatchPolicy()))
	})
	require.NoError(t, operation_setting.LoadDispatchPolicy(`{"enabled":true,"price_enabled":true,"groups":["public"],"channels":{"81":{"max_rate":0.085,"price_block":true,"auto_resume":true},"82":{"max_rate":0.1},"83":{"max_rate":0.2},"84":{"max_rate":0.5}}}`))
	p := operation_setting.GetDispatchPolicy()
	var calls atomic.Int32
	upstream := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, "/v1/sub2api/billing", r.URL.Path)
		assert.Equal(t, "Bearer fixture", r.Header.Get("Authorization"))
		switch calls.Add(1) {
		case 1:
			_, _ = w.Write([]byte(`{"effective_rate_multiplier":0.12}`))
		case 2:
			w.Header().Set("Retry-After", "900")
			w.WriteHeader(http.StatusTooManyRequests)
		default:
			_, _ = w.Write([]byte(`{"effective_rate_multiplier":0.065}`))
		}
	}))
	defer upstream.Close()
	setting := system_setting.GetFetchSetting()
	old := *setting
	t.Cleanup(func() { *setting = old })
	setting.AllowPrivateIp = true
	setting.AllowedPorts = []string{"1-65535"}
	service.InitHttpClient()
	client := service.GetSSRFProtectedHTTPClient()
	transport := client.Transport
	client.Transport = upstream.Client().Transport
	t.Cleanup(func() { client.Transport = transport })
	base := upstream.URL + "/v1"
	require.NoError(t, db.Create(&[]model.Channel{
		{Id: 81, Group: "public", Type: constant.ChannelTypeSub2API, Key: "fixture", BaseURL: &base},
		{Id: 82, Group: "public", Type: constant.ChannelTypeSub2API, Key: "fixture", BaseURL: &upstream.URL},
		{Id: 83, Group: "public", Type: constant.ChannelTypeOpenAI, Key: "other", BaseURL: &upstream.URL},
		{Id: 84, Group: "private", Type: constant.ChannelTypeSub2API, Key: "private", BaseURL: &upstream.URL},
	}).Error)
	refresh := func() {
		t.Helper()
		require.NoError(t, db.Model(&model.DispatchPriceState{}).Where("channel_id IN ?", []int{81, 82}).Update("next_check", 0).Error)
		require.NoError(t, model.RefreshDispatchPrices(ctx, p))
		require.NoError(t, sampleDispatchPrices(ctx, p))
	}
	refresh()
	require.NoError(t, sampleDispatchPrices(ctx, p))
	assert.Equal(t, int32(1), calls.Load())
	rates := model.DispatchPriceSnapshot(p)
	require.Len(t, rates, 4)
	assert.True(t, rates[0].Blocked)
	assert.True(t, rates[1].Alert)
	assert.False(t, rates[1].Blocked)
	assert.Equal(t, "unsupported", rates[2].Status)
	assert.Equal(t, "unknown", rates[3].Status)
	refresh()
	assert.Equal(t, int32(2), calls.Load())
	assert.True(t, model.DispatchPriceBlocked(p, 81))
	assert.Equal(t, "unavailable", model.DispatchPriceSnapshot(p)[0].Status)
	var saved model.DispatchPriceState
	require.NoError(t, db.First(&saved, 81).Error)
	assert.Equal(t, int64(900), saved.NextCheck-saved.CheckedAt)
	refresh()
	assert.Equal(t, int32(3), calls.Load())
	assert.False(t, model.DispatchPriceBlocked(p, 81))
	var count int64
	require.NoError(t, db.Model(&model.ObservedUpstreamRate{}).Count(&count).Error)
	assert.Equal(t, int64(4), count)
}
