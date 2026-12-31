package controller

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func TestCapabilityRequestsUseFixedInputsAndFormats(t *testing.T) {
	for _, tt := range []struct{ feature, name, field, want string }{
		{"stream", "sample", "stream", "true"},
		{"structured", "sample", "response_format.json_schema.strict", "true"},
		{"structured", "codex", "text.format.type", "json_schema"},
		{"tools", "sample", "tools.0.function.name", "check_result"},
		{"tools", "codex", "tools.0.name", "check_result"},
		{"vision", "sample", "messages.0.content.1.image_url.url", "data:image/png;base64,"},
		{"vision", "codex", "input.0.content.1.image_url", "data:image/png;base64,"},
		{"compact", "sample", "input.0.content", "Keep the synthetic marker"},
	} {
		probe, err := buildCapabilityProbe(constant.ChannelTypeOpenAI, tt.name, tt.feature)
		require.NoError(t, err)
		data, err := common.Marshal(probe.request)
		require.NoError(t, err)
		assert.Equal(t, tt.name, gjson.GetBytes(data, "model").String())
		assert.True(t, strings.HasPrefix(gjson.GetBytes(data, tt.field).String(), tt.want), tt.field)
	}
	probe, err := buildCapabilityProbe(constant.ChannelTypeOpenAI, "sample", "long_context")
	require.NoError(t, err)
	data, err := common.Marshal(probe.request)
	require.NoError(t, err)
	content := gjson.GetBytes(data, "messages.0.content").String()
	assert.Contains(t, content, probe.want)
	assert.Greater(t, len(strings.Fields(content)), 8192)
	_, err = buildCapabilityProbe(constant.ChannelTypeOpenAI, "sample", "custom")
	assert.Error(t, err)
}

func TestCapabilityChecksRequireResponseEvidence(t *testing.T) {
	for _, tt := range []struct{ feature, body, status, evidence string }{
		{"stream", `data: {"choices":[{"delta":{"content":"OK"},"finish_reason":"stop"}]}`, "passed", "complete_stream"},
		{"stream", `data: {"choices":[{"delta":{"content":"OK"}}]}`, "failed", "invalid_output"},
		{"nonempty", `{"choices":[{"message":{"content":"   "}}]}`, "failed", "empty_output"},
		{"nonempty", `{"choices":[{"message":{"content":[]}}]}`, "failed", "empty_output"},
		{"nonempty", `{"status":"incomplete","output":[{"type":"message","content":[{"text":"OK"}]}]}`, "failed", "invalid_output"},
		{"nonempty", `{"choices":[{"message":{"content":"OK"}}]}`, "passed", "nonempty_output"},
		{"tools", `{"choices":[{"message":{"tool_calls":[{"function":{"name":"check_result","arguments":"{\"value\":\"OK\"}"}}]}}]}`, "passed", "schema_matched"},
		{"tools", `{"output":[{"type":"function_call","name":"check_result","arguments":"{\"value\":\"OK\"}"}]}`, "passed", "schema_matched"},
		{"tools", `{"choices":[{"message":{"content":"OK"}}]}`, "failed", "invalid_output"},
		{"structured", `{"choices":[{"message":{"content":"{\"value\":\"OK\"}"}}]}`, "passed", "schema_matched"},
		{"structured", `{"choices":[{"message":{"content":"{\"value\":\"OK\",\"extra\":1}"}}]}`, "failed", "invalid_output"},
		{"vision", `{"choices":[{"message":{"content":"RED"}}]}`, "passed", "answer_matched"},
		{"long_context", `{"choices":[{"message":{"content":"wrong marker"}}]}`, "failed", "invalid_output"},
		{"compact", `{"output":[{"type":"compaction","encrypted_content":"synthetic"}]}`, "passed", "compaction_item"},
		{"compact", `{"output":[{"type":"message","content":[{"text":"OK"}]}]}`, "failed", "invalid_output"},
		{"cache_read", `{"choices":[{"message":{"content":"OK"}}]}`, "unknown", "no_cache_usage"},
	} {
		row := capabilityResult(capabilityProbe{feature: tt.feature, want: "red", stream: tt.feature == "stream"}, testResult{qualityResponse: []byte(tt.body)})
		assert.Equal(t, tt.status, row.Status, tt.feature)
		assert.Equal(t, tt.evidence, row.Evidence, tt.feature)
	}
}

func TestCapabilityChecksDistinguishTimeoutAndUnsupported(t *testing.T) {
	probe := capabilityProbe{feature: "vision"}
	timeout := capabilityResult(probe, testResult{localErr: context.DeadlineExceeded})
	assert.Equal(t, "unknown", timeout.Status)
	assert.Equal(t, "timeout", timeout.Evidence)
	empty := capabilityResult(probe, testResult{newAPIError: types.NewError(errors.New("empty"), types.ErrorCodeEmptyResponse)})
	assert.Equal(t, "failed", empty.Status)
	assert.Equal(t, "empty_output", empty.Evidence)
	for _, tt := range []struct{ code, status string }{{"unsupported_feature", "unsupported"}, {"invalid_request", "unknown"}, {"unsupported_parameter", "unknown"}} {
		err := types.WithOpenAIError(types.OpenAIError{Code: tt.code}, 400)
		row := capabilityResult(probe, testResult{upstreamStatus: 400, localErr: err, newAPIError: types.NewOpenAIError(err, types.ErrorCodeBadResponse, 400)})
		assert.Equal(t, tt.status, row.Status)
	}
}

func TestCapabilityCacheReadAndWriteNeedSeparateEvidence(t *testing.T) {
	result := testResult{qualityResponse: []byte(`{"choices":[{"message":{"content":"OK"}}]}`), qualityUsage: &dto.Usage{InputTokensDetails: &dto.InputTokenDetails{CachedTokens: 512}}}
	read := capabilityResult(capabilityProbe{feature: "cache_read"}, result)
	assert.Equal(t, "passed", read.Status)
	assert.Equal(t, 512, read.Tokens)
	write := capabilityResult(capabilityProbe{feature: "cache_write"}, result)
	assert.Equal(t, "unknown", write.Status)
	result.qualityUsage.PromptTokensDetails.CacheWriteTokens = 128
	write = capabilityResult(capabilityProbe{feature: "cache_write"}, result)
	assert.Equal(t, "passed", write.Status)
	assert.Equal(t, 128, write.Tokens)
}

func TestCapabilityResultsKeepLatestPerModelAndChannel(t *testing.T) {
	db, _ := newAuditTestDatabase(t, "sqlite", "")
	previous := model.DB
	t.Cleanup(func() { model.DB = previous })
	model.DB = db
	require.NoError(t, db.AutoMigrate(&model.ChannelCapability{}))
	ctx := context.Background()
	row := model.ChannelCapability{ChannelID: 10, Model: "a", Feature: "cache_read", Recorded: 20, Status: "passed", Tokens: 128}
	require.NoError(t, model.SaveChannelCapability(ctx, row))
	row.Recorded, row.Status, row.Tokens = 30, "unknown", 0
	require.NoError(t, model.SaveChannelCapability(ctx, row))
	row.Model = "b"
	require.NoError(t, model.SaveChannelCapability(ctx, row))
	row.ChannelID = 11
	require.NoError(t, model.SaveChannelCapability(ctx, row))
	rows, err := model.ChannelCapabilities(ctx, 10)
	require.NoError(t, err)
	require.Len(t, rows, 2)
	assert.Equal(t, "unknown", rows[0].Status)
	assert.Zero(t, rows[0].Tokens)
	assert.Equal(t, "b", rows[1].Model)
}
