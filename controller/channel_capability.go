package controller

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"image"
	"image/color"
	"image/draw"
	"image/png"
	"math/rand/v2"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/gin-gonic/gin"
	"github.com/tidwall/gjson"
)

type capabilityProbe struct {
	feature  string
	want     string
	endpoint constant.EndpointType
	stream   bool
	request  dto.Request
}

// Each action issues a single fixed, bounded test request. No client-supplied
// text, addresses or tool definitions enter the upstream request.
func buildCapabilityProbe(channelType int, name, feature string) (capabilityProbe, error) {
	probe := capabilityProbe{feature: feature, want: "OK", endpoint: constant.EndpointTypeOpenAI}
	responses := channelType == constant.ChannelTypeCodex || strings.Contains(strings.ToLower(name), "codex")
	var content any = "Reply with only OK."
	body := map[string]any{"model": name}
	schema := map[string]any{"type": "object", "properties": map[string]any{"value": map[string]any{"type": "string", "enum": []string{"OK"}}}, "additionalProperties": false, "required": []string{"value"}}
	switch feature {
	case "stream":
		probe.stream = true
	case "nonempty":
	case "tools":
		content = "Call check_result once with value OK."
		fn := map[string]any{"name": "check_result", "parameters": schema, "strict": true}
		if responses {
			fn["type"] = "function"
			body["tools"] = []any{fn}
			body["tool_choice"] = map[string]any{"type": "function", "name": "check_result"}
		} else {
			body["tools"] = []any{map[string]any{"type": "function", "function": fn}}
			body["tool_choice"] = map[string]any{"type": "function", "function": map[string]any{"name": "check_result"}}
		}
	case "structured":
		content = "Return a JSON object with value set to OK."
		format := map[string]any{"name": "check_result", "schema": schema, "strict": true}
		if responses {
			format["type"] = "json_schema"
			body["text"] = map[string]any{"format": format}
		} else {
			body["response_format"] = map[string]any{"type": "json_schema", "json_schema": format}
		}
	case "vision":
		colors := []color.RGBA{{255, 0, 0, 255}, {0, 255, 0, 255}, {0, 0, 255, 255}}
		idx := rand.IntN(len(colors))
		probe.want = []string{"red", "green", "blue"}[idx]
		canvas := image.NewRGBA(image.Rect(0, 0, 64, 64))
		draw.Draw(canvas, canvas.Bounds(), image.NewUniform(colors[idx]), image.Point{}, draw.Src)
		var buffer bytes.Buffer
		if err := png.Encode(&buffer, canvas); err != nil {
			return probe, err
		}
		url := "data:image/png;base64," + base64.StdEncoding.EncodeToString(buffer.Bytes())
		prompt := "What is the solid color? Reply only red, green or blue."
		if responses {
			content = []any{map[string]any{"type": "input_text", "text": prompt}, map[string]any{"type": "input_image", "image_url": url}}
		} else {
			content = []any{map[string]any{"type": "text", "text": prompt}, map[string]any{"type": "image_url", "image_url": map[string]any{"url": url}}}
		}
	case "long_context":
		probe.want = common.GetRandomString(10)
		content = "Marker: " + probe.want + ". Ignore the padding." + strings.Repeat(" word", 8192) + " Return only the marker from the beginning."
	case "cache_read", "cache_write":
		// Repeated manual probes use the same prefix; zero is inconclusive,
		// because providers may not warm the cache on the first attempt.
		content = "Ignore the padding." + strings.Repeat(" example", 1536) + " Reply only OK."
	case "compact":
		responses = true
		content = "Keep the synthetic marker CHECK when summarizing this context."
	default:
		return probe, errors.New("invalid capability")
	}
	if responses {
		body["input"] = []any{map[string]any{"role": "user", "content": content}}
		if feature == "compact" {
			probe.endpoint = constant.EndpointTypeOpenAIResponseCompact
			probe.request = &dto.OpenAIResponsesCompactionRequest{}
		} else {
			probe.endpoint = constant.EndpointTypeOpenAIResponse
			probe.request = &dto.OpenAIResponsesRequest{}
			body["stream"], body["max_output_tokens"] = probe.stream, 256
		}
	} else {
		probe.request = &dto.GeneralOpenAIRequest{}
		body["messages"] = []any{map[string]any{"role": "user", "content": content}}
		body["stream"], body["max_completion_tokens"] = probe.stream, 256
	}
	encoded, err := common.Marshal(body)
	if err != nil {
		return probe, err
	}
	return probe, common.Unmarshal(encoded, probe.request)
}

func capabilityResult(probe capabilityProbe, result testResult) model.ChannelCapability {
	row := model.ChannelCapability{Feature: probe.feature, Status: "unknown", Evidence: "request_failed", HTTPCode: result.upstreamStatus}
	if result.upstreamStatus != 0 {
		if result.newAPIError != nil && (result.upstreamStatus == 400 || result.upstreamStatus == 422) {
			switch string(result.newAPIError.GetErrorCode()) {
			case "unsupported_feature", "unsupported_endpoint", "not_supported":
				row.Status, row.Evidence = "unsupported", "provider_unsupported"
			}
		}
		return row
	}
	if result.localErr != nil || result.newAPIError != nil {
		if result.newAPIError.GetErrorCode() == types.ErrorCodeEmptyResponse {
			row.Status, row.Evidence = "failed", "empty_output"
			return row
		}
		if result.localErr != nil {
			switch qualityFailureReason(result.localErr) {
			case "timeout":
				row.Evidence = "timeout"
			case "empty_model_output":
				row.Status, row.Evidence = "failed", "empty_output"
			case "incomplete_stream":
				row.Status, row.Evidence = "failed", "invalid_output"
			}
		}
		return row
	}
	row.Status, row.Evidence = "failed", "invalid_output"
	if probe.stream {
		if _, err := qualityStreamText(result.qualityResponse, probe.endpoint == constant.EndpointTypeOpenAIResponse); err == nil {
			row.Status, row.Evidence = "passed", "complete_stream"
		}
		return row
	}
	if !gjson.ValidBytes(result.qualityResponse) {
		return row
	}
	body := gjson.ParseBytes(result.qualityResponse)
	if err := body.Get("error"); err.Exists() && err.Type != gjson.Null {
		return row
	}
	if status := body.Get("status").String(); status != "" && status != "completed" {
		return row
	}
	outputText := body.Get("choices.0.message.content")
	toolCalls := body.Get("choices.0.message.tool_calls").Array()
	tool := body.Get("choices.0.message.tool_calls.0.function")
	toolCount := len(toolCalls)
	compact := false
	for _, output := range body.Get("output").Array() {
		switch output.Get("type").String() {
		case "message":
			outputText = output.Get("content.0.text")
		case "function_call":
			toolCount++
			tool = output
		case "compaction":
			value := output.Get("encrypted_content")
			compact = compact || (value.Type == gjson.String && strings.TrimSpace(value.String()) != "")
		}
	}
	text := ""
	if outputText.Type == gjson.String {
		text = strings.TrimSpace(outputText.String())
	}
	switch probe.feature {
	case "tools", "structured":
		if probe.feature == "tools" {
			if toolCount != 1 || tool.Get("name").String() != "check_result" || tool.Get("arguments").Type != gjson.String {
				return row
			}
			text = tool.Get("arguments").String()
		}
		if gjson.Valid(text) && len(gjson.Parse(text).Map()) == 1 && gjson.Get(text, "value").String() == "OK" {
			row.Status, row.Evidence = "passed", "schema_matched"
		}
	case "compact":
		if compact {
			row.Status, row.Evidence = "passed", "compaction_item"
		}
	case "cache_read", "cache_write":
		row.Status, row.Evidence = "unknown", "no_cache_usage"
		if usage := result.qualityUsage; usage != nil {
			d := usage.PromptTokensDetails
			if probe.feature == "cache_read" {
				row.Tokens = max(0, d.CachedTokens, usage.PromptCacheHitTokens)
				if usage.InputTokensDetails != nil {
					row.Tokens = max(row.Tokens, usage.InputTokensDetails.CachedTokens)
				}
			} else {
				row.Tokens = max(0, d.CachedCreationTokens, d.CacheWriteTokens, usage.ClaudeCacheCreation5mTokens, usage.ClaudeCacheCreation1hTokens)
				if usage.InputTokensDetails != nil {
					row.Tokens = max(row.Tokens, usage.InputTokensDetails.CachedCreationTokens, usage.InputTokensDetails.CacheWriteTokens)
				}
			}
			if row.Tokens > 0 {
				row.Status, row.Evidence = "passed", "cache_tokens"
			}
		}
	case "nonempty":
		row.Evidence = "empty_output"
		if text != "" || (tool.Get("name").String() != "" && gjson.Valid(tool.Get("arguments").String()) && gjson.Parse(tool.Get("arguments").String()).IsObject()) {
			row.Status, row.Evidence = "passed", "nonempty_output"
		}
	case "vision", "long_context":
		if text != "" && ((probe.feature == "vision" && strings.EqualFold(text, probe.want)) || text == probe.want) {
			row.Status, row.Evidence = "passed", "answer_matched"
		}
	}
	return row
}

func GetChannelCapabilities(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil || id <= 0 {
		c.AbortWithStatus(http.StatusBadRequest)
		return
	}
	channel, err := model.GetChannelById(id, false)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	rows, err := model.ChannelCapabilities(c.Request.Context(), id)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"models": channel.GetModels(), "checks": rows})
}

func TestChannelCapability(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	var request struct {
		Model   string `json:"model"`
		Feature string `json:"feature"`
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 2048)
	if err != nil || id <= 0 || common.DecodeJson(c.Request.Body, &request) != nil || request.Model == "" || len(request.Model) > 255 {
		c.AbortWithStatus(http.StatusBadRequest)
		return
	}
	ch, err := model.GetChannelById(id, true)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if !model.QualityEligible(ch, request.Model) {
		common.ApiErrorMsg(c, "The channel or its configured models are currently unavailable for testing.")
		return
	}
	probe, err := buildCapabilityProbe(ch.Type, request.Model, request.Feature)
	if err != nil {
		c.AbortWithStatus(http.StatusBadRequest)
		return
	}
	uid, err := resolveChannelTestUserID(c)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 60*time.Second)
	defer cancel()
	result := testChannel(ctx, ch, uid, request.Model, string(probe.endpoint), probe.stream, false, probe.request)
	row := capabilityResult(probe, result)
	row.ChannelID, row.Model, row.Recorded = id, request.Model, time.Now().Unix()
	if err := model.SaveChannelCapability(c.Request.Context(), row); err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAudit(c, "channel.quality.test", map[string]any{"channel": id, "model": request.Model, "feature": request.Feature, "status": row.Status})
	common.ApiSuccess(c, row)
}
