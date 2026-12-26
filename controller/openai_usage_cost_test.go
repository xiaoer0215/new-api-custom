package controller

import (
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestUpstreamCostSamplingRespectsChannelExclusions(t *testing.T) {
	base := "https://example.invalid"
	ch := model.Channel{
		Status: common.ChannelStatusEnabled, Type: constant.ChannelTypeOpenAI,
		Key: "test", BaseURL: &base,
	}
	require.True(t, shouldSampleOpenAIUsage(&ch))
	ch.Status = common.ChannelStatusManuallyDisabled
	assert.False(t, shouldSampleOpenAIUsage(&ch))
	ch.Status = common.ChannelStatusEnabled
	disabled := `{"balance_query_method":"none"}`
	ch.Setting = &disabled
	assert.False(t, shouldSampleOpenAIUsage(&ch))
	ch.Setting = nil
	ch.ChannelInfo.IsMultiKey = true
	assert.False(t, shouldSampleOpenAIUsage(&ch))
}

func TestReadOpenAIActualUsageUsesMonthlyUTCWindowAndConvertsCents(t *testing.T) {
	var gotPath string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotPath = r.URL.RequestURI()
		_, _ = w.Write([]byte(`{"total_usage":10.25}`))
	}))
	defer server.Close()
	get := func(path string, authenticated bool) ([]byte, error) {
		assert.True(t, authenticated)
		resp, err := http.Get(server.URL + path)
		require.NoError(t, err)
		defer resp.Body.Close()
		var body []byte
		body, err = io.ReadAll(resp.Body)
		return body, err
	}
	cost, period, err := readOpenAIActualUsage(get, time.Date(2026, 12, 25, 1, 2, 3, 0, time.FixedZone("+8", 8*60*60)))
	require.NoError(t, err)
	assert.Equal(t, "2026-12", period)
	assert.InDelta(t, 0.1025, cost, 1e-12)
	assert.Equal(t, "/v1/dashboard/billing/usage?start_date=2026-12-01&end_date=2026-12-24", gotPath)
}

func TestReadOpenAIActualUsageRejectsMissingOrInvalidTotal(t *testing.T) {
	for _, body := range []string{`{}`, `{"total_usage":-1}`, `{"total_usage":1e20}`} {
		t.Run(body, func(t *testing.T) {
			get := func(string, bool) ([]byte, error) { return []byte(body), nil }
			_, _, err := readOpenAIActualUsage(get, time.Unix(1, 0))
			assert.Error(t, err)
		})
	}
}
