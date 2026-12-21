package openai

import (
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/logger"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relay/helper"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/service"

	"github.com/MoeForge/moego/ojson"
	"github.com/gin-gonic/gin"
)

func OaiResponsesHandler(c *gin.Context, info *relaycommon.RelayInfo, resp *http.Response) (*dto.Usage, *types.NewAPIError) {
	defer service.CloseResponseBodyGracefully(resp)

	// read response body
	var responsesResponse dto.OpenAIResponsesResponse
	responseBody, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, types.NewOpenAIError(err, types.ErrorCodeReadResponseBodyFailed, http.StatusInternalServerError)
	}
	err = common.Unmarshal(responseBody, &responsesResponse)
	if cyberErr := service.CyberPolicyErrorFromPayload(c, responseBody, resp.StatusCode); cyberErr != nil {
		return nil, cyberErr
	}
	if err != nil {
		return nil, types.NewOpenAIError(err, types.ErrorCodeBadResponseBody, http.StatusInternalServerError)
	}
	if oaiError := responsesResponse.GetOpenAIError(); oaiError != nil && oaiError.Type != "" {
		return nil, types.WithOpenAIError(*oaiError, resp.StatusCode)
	}

	info.ObserveResponseModel(responsesResponse.Model)
	if !responsesOutputHasMeaningfulContent(responsesResponse.Output) {
		emptyErr := types.NewOpenAIError(errors.New("upstream returned an empty response"), types.ErrorCodeEmptyResponse, http.StatusOK)
		emptyErr.SetClientOverride(http.StatusBadGateway, "upstream returned an empty response")
		return nil, emptyErr
	}
	responseBody = rewriteSGLangResponsesCreatedAt(info, responseBody, "created_at", responsesResponse.CreatedAt)

	// 写入新的 response body
	service.IOCopyBytesGracefully(c, resp, responseBody)

	// compute usage
	usage := &dto.Usage{}
	service.ApplyResponsesUsage(usage, responsesResponse.Usage)
	// Count actual tool invocations from Output (not tool declarations).
	for _, output := range responsesResponse.Output {
		switch output.Type {
		case dto.BuildInCallWebSearchCall:
			info.CountBillableToolCall(dto.BuildInCallWebSearchCall, "")
		case dto.BuildInCallFileSearchCall:
			info.CountBillableToolCall(dto.BuildInCallFileSearchCall, "")
		case dto.BuildInCallFunctionCall:
			info.CountBillableToolCall(dto.BuildInCallFunctionCall, output.Name)
		}
	}

	imageCounter := &relaycommon.ImageGenerationCallCounter{}
	info.ApplyVendorToolUsage(responseBody)
	for i := range responsesResponse.Output {
		idx := i
		imageCounter.Observe(&responsesResponse.Output[i], &idx)
	}
	imageCounter.Commit(info)

	return usage, nil
}

func OaiResponsesStreamHandler(c *gin.Context, info *relaycommon.RelayInfo, resp *http.Response) (*dto.Usage, *types.NewAPIError) {
	if resp == nil || resp.Body == nil {
		logger.LogError(c, "invalid response or response body")
		return nil, types.NewError(fmt.Errorf("invalid response"), types.ErrorCodeBadResponse)
	}

	defer service.CloseResponseBodyGracefully(resp)

	accumulator := service.NewResponsesUsageAccumulator(info)
	meaningful := false

	helper.StreamScannerHandler(c, resp, info, func(data string, sr *helper.StreamResult) {

		// 检查当前数据是否包含 completed 状态和 usage 信息
		var streamResponse dto.ResponsesStreamResponse
		if err := common.UnmarshalJsonStr(data, &streamResponse); err != nil {
			logger.LogError(c, "failed to unmarshal stream response: "+err.Error())
			sr.Error(err)
			return
		}
		if streamResponse.Response != nil {
			data = string(rewriteSGLangResponsesCreatedAt(info, []byte(data), "response.created_at", streamResponse.Response.CreatedAt))
		}
		if !meaningful && ResponsesStreamHasMeaningfulContent(&streamResponse) {
			meaningful = true
			info.MarkDispatchOutput()
		}
		accumulator.Observe(&streamResponse, []byte(data))
		if err := helper.ResponseChunkData(c, streamResponse, data); err != nil {
			sr.Stop(err)
			return
		}
		if (streamResponse.Type == "response.completed" || streamResponse.Type == "response.done") &&
			streamResponse.Response != nil && info.StreamStatus.ResponseOutcome() == string(relaycommon.ResponseOutcomeCompleted) {
			sr.Done()
		}
	})

	common.SetContextKey(c, constant.ContextKeyResponseStreamStatus, info.StreamStatus)
	info.StreamStatus.RequireTerminal()
	usage := accumulator.Finish()
	if service.GetCyberPolicyMark(c) != nil {
		return usage, service.NormalizeCyberPolicyError(c, info, nil)
	}
	outcome := info.StreamStatus.ResponseOutcome()
	if !meaningful && (outcome == "" || outcome == string(relaycommon.ResponseOutcomeCompleted)) && (info.StreamStatus == nil || info.StreamStatus.EndReason != relaycommon.StreamEndReasonClientGone) {
		emptyErr := types.NewOpenAIError(errors.New("upstream returned an empty response"), types.ErrorCodeEmptyResponse, http.StatusOK)
		emptyErr.SetClientOverride(http.StatusBadGateway, "upstream returned an empty response")
		return usage, emptyErr
	}
	return usage, nil
}

func responsesOutputHasMeaningfulContent(output []dto.ResponsesOutput) bool {
	for _, item := range output {
		for _, content := range item.Content {
			if strings.TrimSpace(content.Text) != "" {
				return true
			}
		}
		for _, summary := range item.Summary {
			if strings.TrimSpace(summary.Text) != "" {
				return true
			}
		}
		switch item.Type {
		case dto.BuildInCallFunctionCall, dto.BuildInCallWebSearchCall, dto.BuildInCallFileSearchCall,
			dto.ResponsesOutputTypeImageGenerationCall, "mcp_call", "computer_call", "code_interpreter_call":
			return true
		}
		if strings.TrimSpace(item.Result) != "" || rawJSONHasValue(item.Output) || rawJSONHasValue(item.Outputs) {
			return true
		}
	}
	return false
}

func rawJSONHasValue(value []byte) bool {
	trimmed := strings.TrimSpace(string(value))
	return trimmed != "" && trimmed != "null" && trimmed != "[]" && trimmed != "{}" && trimmed != `""`
}

// ResponsesStreamHasMeaningfulContent excludes protocol preambles from timing.
func ResponsesStreamHasMeaningfulContent(response *dto.ResponsesStreamResponse) bool {
	if response == nil {
		return false
	}
	if strings.TrimSpace(response.Delta) != "" ||
		(response.Text != nil && strings.TrimSpace(*response.Text) != "") ||
		(response.Arguments != nil && strings.TrimSpace(*response.Arguments) != "") {
		return true
	}
	return response.Item != nil && responsesOutputHasMeaningfulContent([]dto.ResponsesOutput{*response.Item}) ||
		response.Response != nil && responsesOutputHasMeaningfulContent(response.Response.Output)
}

func rewriteSGLangResponsesCreatedAt(info *relaycommon.RelayInfo, payload []byte, path string, createdAt dto.IntValue) []byte {
	if info.GetChannelType() != constant.ChannelTypeSGLang {
		return payload
	}
	if !ojson.GetBytes(payload, path).Exists() {
		return payload
	}
	patched, err := ojson.SetBytes(payload, path, int(createdAt))
	if err != nil {
		return payload
	}
	return patched
}
