package securityaudit

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/setting"
	"github.com/stretchr/testify/require"
)

func TestUpstreamFailureRetainsStatusAndNodeWithoutResponseSecrets(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(500)
		_, _ = w.Write([]byte("{\"error\":{\"message\":\"private-token echoed by upstream\"}}"))
	}))
	defer server.Close()
	m := NewManager([]byte(strings.Repeat("k", 32)))
	cfg := setting.DefaultSecurityAuditConfig(setting.RiskControlModule)
	cfg.KeywordMode = "api_only"
	cfg.Endpoints = []setting.AuditEndpoint{{ID: "node", Name: "Guard", BaseURL: server.URL, Model: "omni-moderation-latest", Token: "private-token", Enabled: true, TimeoutMS: 1000, InputLimit: 16000}}
	m.configs[setting.RiskControlModule] = cfg
	result, err := m.Evaluate(context.Background(), setting.RiskControlModule, cfg, Snapshot{Text: "test"})
	require.Error(t, err)
	require.Equal(t, "node", result.NodeID)
	require.Equal(t, 500, result.HTTPStatus)
	event := m.Event(setting.RiskControlModule, cfg, Snapshot{Text: "test"}, result, err)
	require.Contains(t, string(event.Result), "\"http_status\":500")
	require.NotContains(t, string(event.Result), "private-token")
	require.Equal(t, "audit_upstream_error", event.ErrorCode)
	require.Equal(t, int64(1), m.nodes["risk-control:node"].Failed)
	require.Equal(t, int64(0), m.nodes["risk-control:node"].Active)
}
