package controller

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/setting/billing_setting"
	"github.com/QuantumNous/new-api/setting/config"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestModelsDevPricingCacheWrite(t *testing.T) {
	data, _, err := convertModelsDevToRatioData(strings.NewReader(`{
		"first": {"models": {
			"priced": {"cost": {"input": 3, "output": 15, "cache_read": 0.3, "cache_write": 3.75}},
			"no-cache": {"cost": {"input": 1}},
			"free-write": {"cost": {"input": 2, "cache_write": 0}},
			"invalid-write": {"cost": {"input": 2, "cache_write": -1}},
			"free": {"cost": {"input": 0, "output": 0, "cache_write": 0}},
			"no-price": {},
			"no-input": {"cost": {"output": 0, "cache_write": 1}},
			"no-baseline": {"cost": {"input": 0, "output": 1}}
		}},
		"second": {"models": {
			"priced": {"cost": {"input": 4, "cache_write": 10}},
			"no-cache": {"cost": {"input": 2, "cache_write": 2}}
		}}
	}`), "")
	require.NoError(t, err)
	assert.Equal(t, map[string]any{
		"model_ratio":        map[string]any{"priced": 1.5, "no-cache": 0.5, "free-write": 1.0, "free": 0.0},
		"completion_ratio":   map[string]any{"priced": 5.0},
		"cache_ratio":        map[string]any{"priced": 0.1},
		"create_cache_ratio": map[string]any{"priced": 1.25, "free-write": 0.0},
	}, data)
}

func TestModelsDevCompactPreview(t *testing.T) {
	const models = `{
		"openai": {"models": {
			"gpt-5.4": {"cost": {"input": 2.5, "output": 15}},
			"gpt-5.4-openai-compact": {"cost": {"input": 3, "output": 18}},
			"gpt-5.4-mini": {"cost": {"input": 0.75, "output": 4.5}}
		}},
		"jzstoken": {"models": {
			"gpt-5.4": {"cost": {"input": 0.2, "output": 1}},
			"gpt-5.4-openai-compact": {"cost": {"input": 0.1, "output": 0.5}},
			"gpt-5.4-mini": {"cost": {"input": 0.15, "output": 0.9}}
		}}
	}`
	for _, tc := range []struct {
		model, source string
		input         float64
	}{
		{"gpt-5.4-openai-compact", "gpt-5.4-openai-compact", 3},
		{"gpt-5.4-mini-openai-compact", "gpt-5.4-mini", 0.75},
	} {
		ratios, cost, err := convertModelsDevToRatioData(strings.NewReader(models), tc.model)
		require.NoError(t, err)
		require.NotNil(t, cost)
		assert.Equal(t, tc.source, cost.Model)
		assert.Equal(t, "openai", cost.Provider)
		assert.Equal(t, tc.input, cost.Input)
		assert.Equal(t, map[string]any{tc.model: tc.input / 2}, ratios["model_ratio"])
	}
}

func TestModelsDevSinglePricePreview(t *testing.T) {
	before := config.GlobalConfig.ExportAllConfigs()
	t.Cleanup(func() {
		config.UpdateConfigFromMap(config.GlobalConfig.Get("billing_setting"), map[string]string{"billing_mode": before["billing_setting.billing_mode"], "billing_expr": before["billing_setting.billing_expr"]})
	})
	config.UpdateConfigFromMap(config.GlobalConfig.Get("billing_setting"), map[string]string{
		"billing_mode": `{"gpt-6.1-terra":"tiered_expr"}`,
		"billing_expr": `{"gpt-6.1-terra":"tier(\"base\", p * 2)"}`,
	})
	client := &http.Client{Transport: http.NewFileTransportFS(fstest.MapFS{
		"api.json": {Data: []byte(`{
			"openai": {"models": {
				"gpt-6.1-terra": {"cost": {
					"input": 1, "output": 5, "cache_read": 0.05, "cache_write": 1.25,
					"tiers": [{"input": 2, "output": 7.5, "cache_read": 0.1, "cache_write": 2.5,
						"tier": {"type": "context", "size": 272000}}]
				}},
				"gpt-5.4-mini": {"cost": {"input": 0.75, "output": 4.5, "cache_read": 0.075}},
				"gpt-6.1-terra-no-price": {"cost": {"output": 5}},
				"gpt-6.1-terra-negative-cache-read": {"cost": {"input": 1, "cache_read": -0.01}},
				"gpt-6.1-terra-negative-cache-write": {"cost": {"input": 1, "cache_write": -0.01}}
			}},
			"jzstoken": {"models": {
				"gpt-6.1-terra": {"cost": {"input": 0.1557, "output": 0.7784, "cache_read": 0.0156, "cache_write": 0.1557}},
				"gpt-6.1-terra-reseller-only": {"cost": {"input": 0.1, "output": 0.5}}
			}}
		}`)},
	})}
	handler := func(c *gin.Context) { fetchUpstreamRatios(c, client) }
	source := dto.UpstreamDTO{ID: -101, Name: "models.dev 价格预设", BaseURL: "https://models.dev", Endpoint: "/api.json"}
	other := dto.UpstreamDTO{ID: 1, Name: "Other", BaseURL: "https://models.dev", Endpoint: "/api.json"}
	const sourceName = "models.dev 价格预设(-101)"
	for _, tc := range []struct {
		name      string
		model     string
		upstreams []dto.UpstreamDTO
		cost      map[string]any
		source    string
	}{
		{"local expression selects the official price over a cheaper reseller", "gpt-6.1-terra", []dto.UpstreamDTO{source}, map[string]any{
			"input": 1.0, "output": 5.0, "cache_read": 0.05, "cache_write": 1.25,
			"tiers": []any{map[string]any{
				"input": 2.0, "output": 7.5, "cache_read": 0.1, "cache_write": 2.5,
				"tier": map[string]any{"type": "context", "size": 272000.0},
			}},
		}, "openai"},
		{"unpriced locally", "gpt-5.4-mini", []dto.UpstreamDTO{source}, map[string]any{"input": 0.75, "output": 4.5, "cache_read": 0.075}, "openai"},
		{"case mismatch", "GPT-5.4-Mini", []dto.UpstreamDTO{source}, nil, ""},
		{"no official quote does not fall back to a reseller", "gpt-6.1-terra-reseller-only", []dto.UpstreamDTO{source}, nil, ""},
		{"invalid official quote", "gpt-6.1-terra-no-price", []dto.UpstreamDTO{source}, nil, ""},
		{"negative official cache-read quote", "gpt-6.1-terra-negative-cache-read", []dto.UpstreamDTO{source}, nil, ""},
		{"negative official cache-write quote", "gpt-6.1-terra-negative-cache-write", []dto.UpstreamDTO{source}, nil, ""},
		{"batch", "", []dto.UpstreamDTO{source}, nil, ""},
		{"multiple sources", "gpt-6.1-terra", []dto.UpstreamDTO{source, other}, nil, ""},
		{"custom source", "gpt-6.1-terra", []dto.UpstreamDTO{other}, nil, ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var response struct {
				Success bool
				Data    struct {
					Prices map[string]struct {
						Current   map[string]any
						Upstreams map[string]map[string]any
					}
					Cost        map[string]any   `json:"models_dev_cost"`
					Model       string           `json:"models_dev_model"`
					Provider    string           `json:"models_dev_provider"`
					TestResults []dto.TestResult `json:"test_results"`
				}
			}
			body := map[string]any{"upstreams": tc.upstreams, "include_unchanged": true, "model_name": tc.model}
			recorder := modelManagementRequest(t, handler, http.MethodPost, "/api/ratio_sync/fetch", body, &response)
			require.True(t, response.Success, recorder.Body.String())
			require.Len(t, response.Data.TestResults, len(tc.upstreams))
			for _, result := range response.Data.TestResults {
				require.Equal(t, "success", result.Status, result.Error)
			}
			assert.Equal(t, tc.cost, response.Data.Cost)
			if tc.cost != nil {
				assert.Equal(t, tc.model, response.Data.Model)
				assert.Equal(t, tc.source, response.Data.Provider)
			} else {
				assert.Empty(t, response.Data.Model)
				assert.Empty(t, response.Data.Provider)
			}
			prices := response.Data.Prices
			switch {
			case tc.cost != nil && tc.model == "gpt-6.1-terra":
				require.Len(t, prices, 1)
				assert.Equal(t, "tiered_expr", prices[tc.model].Current["billing_mode"])
				assert.Equal(t, map[string]any{
					"billing_mode": "ratio", "model_ratio": 0.5, "completion_ratio": 5.0,
					"cache_ratio": 0.05, "create_cache_ratio": 1.25,
				}, prices[tc.model].Upstreams[sourceName])
			case tc.model == "GPT-5.4-Mini" || tc.model == "gpt-6.1-terra-reseller-only" ||
				tc.model == "gpt-6.1-terra-no-price" ||
				tc.model == "gpt-6.1-terra-negative-cache-read" ||
				tc.model == "gpt-6.1-terra-negative-cache-write":
				assert.Empty(t, prices)
			case tc.model == "gpt-5.4-mini":
				require.Len(t, prices, 1)
				assert.Equal(t, map[string]any{
					"billing_mode": "ratio", "model_ratio": 0.375, "completion_ratio": 6.0, "cache_ratio": 0.1,
				}, prices[tc.model].Upstreams[sourceName])
			default:
				require.Contains(t, prices, "gpt-5.4-mini")
				for _, result := range response.Data.TestResults {
					assert.Contains(t, prices["gpt-5.4-mini"].Upstreams, result.Name)
				}
				if tc.name == "batch" {
					assert.InDelta(t, 0.375, prices["gpt-5.4-mini"].Upstreams[sourceName]["model_ratio"], 1e-6)
				}
				if tc.name == "multiple sources" || tc.name == "custom source" {
					for _, result := range response.Data.TestResults {
						assert.InDelta(t, 0.375, prices["gpt-5.4-mini"].Upstreams[result.Name]["model_ratio"], 1e-6)
					}
				}
			}
		})
	}
}

func TestPricingSyncExpressionPriority(t *testing.T) {
	expression := `tier("base", p * 2 + c * 8 + cr * 0)`
	cases := []struct {
		name       string
		local      map[string]any
		source     map[string]any
		wantFields []string
	}{
		{"equal expressions suppress stale ratios", map[string]any{"billing_mode": map[string]string{"m": "tiered_expr"}, "billing_expr": map[string]string{"m": expression}}, map[string]any{"billing_mode": map[string]string{"m": "tiered_expr"}, "billing_expr": map[string]string{"m": expression}, "model_ratio": map[string]float64{"m": 3}, "model_price": map[string]float64{"m": 2}}, nil},
		{"local expression excludes legacy-only source", map[string]any{"billing_mode": map[string]string{"m": "tiered_expr"}, "billing_expr": map[string]string{"m": expression}}, map[string]any{"model_ratio": map[string]float64{"m": 3}, "completion_ratio": map[string]float64{"m": 2}}, nil},
		{"expression imports without legacy conflicts", map[string]any{"model_ratio": map[string]float64{"m": 1}}, map[string]any{"billing_mode": map[string]string{"m": "tiered_expr"}, "billing_expr": map[string]string{"m": expression}, "model_ratio": map[string]float64{"m": 3}, "model_price": map[string]float64{"m": 2}}, []string{"billing_mode", "billing_expr"}},
		{"inactive expression follows explicit ratio mode", map[string]any{"model_ratio": map[string]float64{"m": 1}}, map[string]any{"billing_mode": map[string]string{"m": "ratio"}, "billing_expr": map[string]string{"m": expression}, "model_ratio": map[string]float64{"m": 3}}, []string{"model_ratio"}},
		{"empty active expression never imports a false free price", map[string]any{}, map[string]any{"billing_mode": map[string]string{"m": "tiered_expr"}, "billing_expr": map[string]string{"m": " "}, "model_ratio": map[string]float64{"m": 0}}, nil},
	}
	for _, tt := range cases {
		t.Run(tt.name, func(t *testing.T) {
			diff := buildDifferences(tt.local, []struct {
				name string
				data map[string]any
			}{{"source", tt.source}})
			fields := make([]string, 0, len(diff["m"]))
			for field := range diff["m"] {
				fields = append(fields, field)
			}
			assert.ElementsMatch(t, tt.wantFields, fields)
		})
	}
}

func TestRatioConfigExportsEffectiveExpressions(t *testing.T) {
	before := config.GlobalConfig.ExportAllConfigs()
	expose := ratio_setting.IsExposeRatioEnabled()
	t.Cleanup(func() {
		config.UpdateConfigFromMap(config.GlobalConfig.Get("billing_setting"), map[string]string{"billing_mode": before["billing_setting.billing_mode"], "billing_expr": before["billing_setting.billing_expr"]})
		ratio_setting.SetExposeRatioEnabled(expose)
	})
	config.UpdateConfigFromMap(config.GlobalConfig.Get("billing_setting"), map[string]string{"billing_mode": `{"sync-export":"tiered_expr"}`, "billing_expr": `{"sync-export":"tier(\"base\", p * 2)"}`})
	ratio_setting.SetExposeRatioEnabled(true)
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	c.Request = httptest.NewRequest(http.MethodGet, "/api/ratio_config", nil)
	GetRatioConfig(c)
	var response struct {
		Success bool
		Data    map[string]any
	}
	require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &response))
	require.True(t, response.Success)
	assert.Equal(t, billing_setting.BillingModeTieredExpr, valueMap(response.Data["billing_mode"])["sync-export"])
	assert.Equal(t, `tier("base", p * 2)`, valueMap(response.Data["billing_expr"])["sync-export"])
}

func TestPricingSyncCompleteSourcesAndArrayFormats(t *testing.T) {
	before := config.GlobalConfig.ExportAllConfigs()
	oldRatios, oldCompletion := ratio_setting.ModelRatio2JSONString(), ratio_setting.CompletionRatio2JSONString()
	t.Cleanup(func() {
		config.UpdateConfigFromMap(config.GlobalConfig.Get("billing_setting"), map[string]string{"billing_mode": before["billing_setting.billing_mode"], "billing_expr": before["billing_setting.billing_expr"]})
		require.NoError(t, ratio_setting.UpdateModelRatioByJSONString(oldRatios))
		require.NoError(t, ratio_setting.UpdateCompletionRatioByJSONString(oldCompletion))
	})
	require.NoError(t, ratio_setting.UpdateModelRatioByJSONString(`{"sync-token":1}`))
	require.NoError(t, ratio_setting.UpdateCompletionRatioByJSONString(`{"sync-token":2}`))
	expression := `len <= 200000 ? tier("short", p * 2 + c * 8 + cr * 0) : tier("long", p * 4 + c * 12)`
	expressions, err := common.Marshal(map[string]string{"sync-already": expression})
	require.NoError(t, err)
	config.UpdateConfigFromMap(config.GlobalConfig.Get("billing_setting"), map[string]string{"billing_mode": `{"sync-already":"tiered_expr"}`, "billing_expr": string(expressions)})
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var data any
		if r.URL.Path == "/ratio_config" {
			data = map[string]any{
				"billing_mode":     map[string]string{"sync-already": "tiered_expr", "sync-expression": "tiered_expr"},
				"billing_expr":     map[string]string{"sync-already": expression, "sync-expression": expression},
				"model_ratio":      map[string]float64{"sync-already": 9, "sync-expression": 9, "sync-token": 1},
				"model_price":      map[string]float64{"sync-expression": 4},
				"completion_ratio": map[string]float64{"sync-token": 4},
				"cache_ratio":      map[string]float64{"sync-token": 0},
			}
		} else {
			data = []map[string]any{
				{"model_name": "sync-already", "model_ratio": 5, "completion_ratio": 3},
				{"model_name": "sync-expression", "model_ratio": 2, "model_price": 1},
				{"model_name": "sync-array-expression", "billing_mode": "tiered_expr", "billing_expr": expression, "quota_type": 1, "model_price": 0},
				{"model_name": "sync-unpriced"},
				{"model_name": "sync-invalid-expression", "billing_mode": "tiered_expr", "billing_expr": "", "model_ratio": 0},
				{"model_name": "sync-free", "model_ratio": 0, "completion_ratio": 0},
			}
		}
		encoded, err := common.Marshal(map[string]any{"success": true, "data": data})
		require.NoError(t, err)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(encoded)
	}))
	defer server.Close()
	var response struct {
		Success bool
		Data    struct {
			Differences map[string]map[string]dto.DifferenceItem
			Prices      map[string]struct {
				Current   map[string]any
				Upstreams map[string]map[string]any
			}
			TestResults []dto.TestResult `json:"test_results"`
		}
	}
	body := map[string]any{"upstreams": []map[string]any{
		{"id": 1, "name": "Expressions", "base_url": server.URL, "endpoint": "/ratio_config"},
		{"id": 2, "name": "Legacy", "base_url": server.URL, "endpoint": "/pricing"},
	}}
	recorder := modelManagementRequest(t, FetchUpstreamRatios, http.MethodPost, "/api/channel/fetch_upstream_ratios", body, &response)
	require.True(t, response.Success, recorder.Body.String())
	require.Len(t, response.Data.TestResults, 2)
	for _, result := range response.Data.TestResults {
		require.Equal(t, "success", result.Status, result.Error)
	}
	assert.NotContains(t, response.Data.Differences, "sync-already")
	assert.NotContains(t, response.Data.Differences, "sync-unpriced")
	assert.NotContains(t, response.Data.Differences, "sync-invalid-expression")
	assert.Equal(t, map[string]any{"billing_mode": "tiered_expr", "billing_expr": expression}, response.Data.Prices["sync-expression"].Upstreams["Expressions(1)"])
	assert.NotContains(t, response.Data.Prices["sync-expression"].Upstreams, "Legacy(2)")
	assert.Equal(t, map[string]any{"billing_mode": "tiered_expr", "billing_expr": expression}, response.Data.Prices["sync-array-expression"].Upstreams["Legacy(2)"])
	assert.Equal(t, float64(1), response.Data.Prices["sync-token"].Upstreams["Expressions(1)"]["model_ratio"], "unchanged base prices are included for a complete price preview")
	assert.Equal(t, float64(4), response.Data.Prices["sync-token"].Upstreams["Expressions(1)"]["completion_ratio"])
	assert.Equal(t, float64(0), response.Data.Prices["sync-token"].Upstreams["Expressions(1)"]["cache_ratio"])
	assert.Equal(t, float64(0), response.Data.Prices["sync-free"].Upstreams["Legacy(2)"]["model_ratio"])
	assert.NotContains(t, response.Data.Prices, "sync-already")
	body["include_unchanged"] = true
	recorder = modelManagementRequest(t, FetchUpstreamRatios, http.MethodPost, "/api/ratio_sync/fetch", body, &response)
	require.True(t, response.Success, recorder.Body.String())
	assert.Equal(t, map[string]any{"billing_mode": "tiered_expr", "billing_expr": expression}, response.Data.Prices["sync-already"].Upstreams["Expressions(1)"])
	assert.NotContains(t, response.Data.Prices["sync-already"].Upstreams, "Legacy(2)")
	assert.NotContains(t, response.Data.Prices, "sync-unpriced")
	assert.NotContains(t, response.Data.Prices, "sync-invalid-expression")
	assert.NotContains(t, response.Data.Differences, "sync-already")
}
