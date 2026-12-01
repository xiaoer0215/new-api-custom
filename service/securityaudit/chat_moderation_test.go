package securityaudit

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/QuantumNous/new-api/setting"
	"github.com/stretchr/testify/require"
)

func TestChatModeration(t *testing.T) {
	scores := map[string]float64{}
	for _, category := range setting.ModerationCategories {
		scores[category] = 0
	}
	scores["violence"] = 0.8
	content, err := json.Marshal(map[string]any{"category_scores": scores})
	require.NoError(t, err)
	body, err := json.Marshal(map[string]any{"choices": []any{map[string]any{"message": map[string]string{"content": string(content)}}}})
	require.NoError(t, err)
	result, err := parseChatModeration(body, map[string]float64{"violence": 0.7})
	require.NoError(t, err)
	require.Equal(t, "Block", result.Action)
	_, err = parseChatModeration([]byte(`{"choices":[{"message":{"content":"{}"}}]}`), nil)
	require.Error(t, err)
	m := fixture(t)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		require.Equal(t, "/v1/chat/completions", r.URL.Path)
		var request struct {
			Model    string              `json:"model"`
			Messages []map[string]string `json:"messages"`
		}
		require.NoError(t, json.NewDecoder(r.Body).Decode(&request))
		require.Len(t, request.Messages, 2)
		require.Equal(t, "system", request.Messages[0]["role"])
		_, _ = w.Write(body)
	}))
	defer server.Close()
	cfg := setting.DefaultSecurityAuditConfig(setting.RiskControlModule)
	cfg.Engine = "chat"
	cfg.Endpoints = []setting.AuditEndpoint{endpoint(server.URL)}
	require.NoError(t, setting.ValidateSecurityAuditConfig(setting.RiskControlModule, cfg))
	result, err = m.Evaluate(context.Background(), setting.RiskControlModule, cfg, Snapshot{Text: "test"})
	require.NoError(t, err)
	require.Equal(t, "chat", result.Engine)
	require.Equal(t, "Block", result.Action)
}
