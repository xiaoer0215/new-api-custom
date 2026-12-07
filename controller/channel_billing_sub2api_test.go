package controller

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

func TestDetectBalanceMethod(t *testing.T) {
	for _, tc := range []struct {
		name      string
		responses map[string]string
		want      string
	}{
		{"Sub2API", map[string]string{"/v1/usage": `{"remaining":0}`}, "sub2api"},
		{"New API", map[string]string{"/api/usage/token/": `{"code":true,"data":{"total_available":2}}`, "/api/status": `{"data":{"quota_per_unit":5}}`}, "newapi"},
		{"OpenAI is not detected", map[string]string{"/v1/dashboard/billing/subscription": `{"hard_limit_usd":0}`, "/v1/dashboard/billing/usage": `{"total_usage":0}`}, ""},
		{"success envelopes without balance", map[string]string{"/api/usage/token/": `{"code":true}`, "/api/status": `{"data":{"quota_per_unit":5}}`}, ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			setupSub2APIBalanceTest(t)
			require.NoError(t, model.DB.AutoMigrate(&model.SystemTask{}))
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Path == "/api/status" {
					assert.Empty(t, r.Header.Get("Authorization"))
				}
				response := tc.responses[r.URL.Path]
				if response == "" {
					response = `{}`
				}
				_, _ = w.Write([]byte(response))
			}))
			defer server.Close()
			settings := `{"future_setting":123}`
			channel := &model.Channel{Type: constant.ChannelTypeOpenAI, BaseURL: &server.URL, Key: "sk-test", Setting: &settings, Balance: 17}
			require.NoError(t, model.DB.Create(channel).Error)
			outcome, err := detectChannelBalanceMethod(context.Background(), channel)
			require.NoError(t, err)
			var saved model.Channel
			require.NoError(t, model.DB.First(&saved, channel.Id).Error)
			assert.Equal(t, 17.0, saved.Balance)
			assert.Contains(t, *saved.Setting, `"future_setting":123`)
			assert.Equal(t, tc.want, saved.GetSetting().BalanceQueryMethod)
			if tc.want == "" {
				assert.Equal(t, "unmatched", outcome)
			} else {
				assert.Equal(t, "configured", outcome)
				next, err := detectChannelBalanceMethod(context.Background(), &saved)
				require.NoError(t, err)
				assert.Equal(t, "skipped", next)
			}
		})
	}
}

func TestBalanceBlockProbeRequiresPositiveUpstreamBalance(t *testing.T) {
	setupSub2APIBalanceTest(t)
	for _, tc := range []struct {
		name, protocol, response string
		restores                 bool
	}{
		{"positive", "sub2api", `{"remaining":2}`, true},
		{"zero despite cached credit", "sub2api", `{"remaining":0}`, false},
		{"invalid response", "sub2api", `{}`, false},
		{"New API positive", "newapi", `{"code":true,"data":{"total_available":35}}`, true},
		{"New API key exhausted", "newapi", `{"code":true,"data":{"total_available":0}}`, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Path == "/api/status" {
					_, _ = w.Write([]byte(`{"data":{"quota_per_unit":5}}`))
					return
				}
				wantPath := "/v1/usage"
				if tc.protocol == "newapi" {
					wantPath = "/api/usage/token/"
				}
				assert.Equal(t, wantPath, r.URL.Path)
				_, _ = w.Write([]byte(tc.response))
			}))
			defer server.Close()
			settings := `{"balance_query_method":"` + tc.protocol + `"}`
			channel := &model.Channel{Type: constant.ChannelTypeOpenAI, Key: "sk-test", BaseURL: &server.URL, Setting: &settings, Balance: 100}
			require.NoError(t, model.DB.Create(channel).Error)
			err := probeBalanceBlockedChannel(context.Background(), channel)
			if tc.restores {
				require.NoError(t, err)
			} else {
				require.Error(t, err)
			}
		})
	}
}

// setupSub2APIBalanceTest wires an in-memory SQLite DB into model.DB so
// Channel.UpdateBalance can persist, mirroring the pattern used by other
// controller tests.
func setupSub2APIBalanceTest(t *testing.T) {
	t.Helper()
	originalDB := model.DB
	database, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{
		Logger: logger.Discard,
	})
	require.NoError(t, err)
	sqlDB, err := database.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	require.NoError(t, database.AutoMigrate(&model.Channel{}))
	model.DB = database
	t.Cleanup(func() {
		model.DB = originalDB
	})
}

func newSub2APITestChannel(t *testing.T, serverURL string) *model.Channel {
	t.Helper()
	channel := &model.Channel{
		Type:    constant.ChannelTypeSub2API,
		BaseURL: &serverURL,
		Key:     "sk-test",
		Name:    "sub2api-test",
	}
	require.NoError(t, model.DB.Create(channel).Error)
	return channel
}

func TestUpdateChannelSub2APIBalanceRemainingPreferred(t *testing.T) {
	setupSub2APIBalanceTest(t)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, "/v1/usage", r.URL.Path)
		assert.Equal(t, "Bearer sk-test", r.Header.Get("Authorization"))
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"balance": 100.0, "remaining": 986.17194888, "isValid": true, "unit": "USD"}`))
	}))
	defer server.Close()

	channel := newSub2APITestChannel(t, server.URL)
	balance, err := updateChannelSub2APIBalance(channel)
	require.NoError(t, err)
	assert.InDelta(t, 986.17194888, balance, 1e-9)
	assert.InDelta(t, 986.17194888, channel.Balance, 1e-9)
}

func TestOpenAIChannelWithSub2APIBalanceMethod(t *testing.T) {
	setupSub2APIBalanceTest(t)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, "/v1/usage", r.URL.Path)
		assert.Equal(t, "Bearer sk-test", r.Header.Get("Authorization"))
		_, _ = w.Write([]byte(`{"remaining":41.09}`))
	}))
	defer server.Close()
	settings := `{"balance_query_method":"sub2api"}`
	channel := &model.Channel{Type: constant.ChannelTypeOpenAI, BaseURL: &server.URL, Key: "sk-test", Setting: &settings}
	require.NoError(t, model.DB.Create(channel).Error)
	balance, err := updateStandardChannelBalance(channel)
	require.NoError(t, err)
	assert.Equal(t, 41.09, balance)
	var saved model.Channel
	require.NoError(t, model.DB.First(&saved, channel.Id).Error)
	assert.Equal(t, constant.ChannelTypeOpenAI, saved.Type)
	assert.Equal(t, 41.09, saved.Balance)
}

func TestUpdateChannelSub2APIBalanceWalletFallback(t *testing.T) {
	setupSub2APIBalanceTest(t)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"balance": 42.5, "isValid": true, "unit": "USD"}`))
	}))
	defer server.Close()

	channel := newSub2APITestChannel(t, server.URL)
	balance, err := updateChannelSub2APIBalance(channel)
	require.NoError(t, err)
	assert.InDelta(t, 42.5, balance, 1e-9)
}

func TestUpdateChannelSub2APIBalanceSubscriptionKeyMissingFields(t *testing.T) {
	setupSub2APIBalanceTest(t)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"balance": null, "remaining": null, "isValid": true, "mode": "unrestricted"}`))
	}))
	defer server.Close()

	channel := newSub2APITestChannel(t, server.URL)
	_, err := updateChannelSub2APIBalance(channel)
	require.Error(t, err)
}

func TestUpdateChannelSub2APIBalanceInvalidKey(t *testing.T) {
	setupSub2APIBalanceTest(t)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"isValid": false}`))
	}))
	defer server.Close()

	channel := newSub2APITestChannel(t, server.URL)
	_, err := updateChannelSub2APIBalance(channel)
	require.EqualError(t, err, "Sub2API key is invalid (isValid=false)")
}

func TestUpdateChannelSub2APIBalanceUnlimitedSubscription(t *testing.T) {
	setupSub2APIBalanceTest(t)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"remaining": -1, "isValid": true, "mode": "unrestricted", "subscription": {"daily_limit_usd": null, "weekly_limit_usd": null, "monthly_limit_usd": null}}`))
	}))
	defer server.Close()

	channel := newSub2APITestChannel(t, server.URL)
	require.NoError(t, model.DB.Model(channel).Update("balance", 12.5).Error)

	_, err := updateChannelSub2APIBalance(channel)
	require.EqualError(t, err, "Sub2API /v1/usage reports an unlimited subscription without a finite balance")

	stored := model.Channel{}
	require.NoError(t, model.DB.First(&stored, channel.Id).Error)
	assert.InDelta(t, 12.5, stored.Balance, 1e-9)
}

func TestUpdateChannelSub2APIBalanceNegativeWalletBalance(t *testing.T) {
	setupSub2APIBalanceTest(t)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"balance": -1, "remaining": -1, "isValid": true, "mode": "unrestricted", "unit": "USD"}`))
	}))
	defer server.Close()

	channel := newSub2APITestChannel(t, server.URL)
	balance, err := updateChannelSub2APIBalance(channel)
	require.NoError(t, err)
	assert.InDelta(t, -1, balance, 1e-9)
}

func TestUpdateChannelSub2APIBalanceMissingBaseURL(t *testing.T) {
	setupSub2APIBalanceTest(t)
	empty := ""
	channel := &model.Channel{BaseURL: &empty, Key: "sk-test"}
	_, err := updateChannelSub2APIBalance(channel)
	require.Error(t, err)
}

func TestUpdateStandardChannelBalanceRoutesSub2API(t *testing.T) {
	setupSub2APIBalanceTest(t)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"balance": 77.7, "isValid": true, "unit": "USD"}`))
	}))
	defer server.Close()

	channel := newSub2APITestChannel(t, server.URL)
	result, err := updateChannelBalance(channel)
	require.NoError(t, err)
	assert.InDelta(t, 77.7, result.Balance, 1e-9)
}
