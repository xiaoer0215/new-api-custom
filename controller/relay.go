package controller

import (
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	taskdto "github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	pluginruntime "github.com/QuantumNous/new-api/pkg/jsplugin"
	perfmetrics "github.com/QuantumNous/new-api/pkg/perf_metrics"
	"github.com/QuantumNous/new-api/relay"
	"github.com/QuantumNous/new-api/relay/channel/task/taskcommon"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	relayconstant "github.com/QuantumNous/new-api/relay/constant"
	"github.com/QuantumNous/new-api/relay/helper"
	"github.com/QuantumNous/new-api/relay/requestplugin"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/service/securityaudit"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/gin-gonic/gin"
	"github.com/gorilla/websocket"
)

func relayHandler(c *gin.Context, info *relaycommon.RelayInfo) *types.NewAPIError {
	var err *types.NewAPIError
	switch info.RelayMode {
	case relayconstant.RelayModeImagesGenerations, relayconstant.RelayModeImagesEdits:
		err = relay.ImageHelper(c, info)
	case relayconstant.RelayModeAudioSpeech:
		fallthrough
	case relayconstant.RelayModeAudioTranslation:
		fallthrough
	case relayconstant.RelayModeAudioTranscription:
		err = relay.AudioHelper(c, info)
	case relayconstant.RelayModeRerank:
		err = relay.RerankHelper(c, info)
	case relayconstant.RelayModeEmbeddings:
		err = relay.EmbeddingHelper(c, info)
	case relayconstant.RelayModeResponses, relayconstant.RelayModeResponsesCompact:
		err = relay.ResponsesHelper(c, info)
	case relayconstant.RelayModeAlphaSearch:
		err = relay.AlphaSearchHelper(c, info)
	case relayconstant.RelayModeToolsSearch, relayconstant.RelayModeToolsFetch:
		err = relay.DeepSeekToolsHelper(c, info)
	default:
		err = relay.TextHelper(c, info)
	}
	return err
}

func geminiRelayHandler(c *gin.Context, info *relaycommon.RelayInfo) *types.NewAPIError {
	var err *types.NewAPIError
	if strings.Contains(c.Request.URL.Path, "embed") {
		err = relay.GeminiEmbeddingHandler(c, info)
	} else {
		err = relay.GeminiHelper(c, info)
	}
	return err
}

func Relay(c *gin.Context, relayFormat types.RelayFormat) {

	requestId := c.GetString(common.RequestIdKey)
	//group := common.GetContextKeyString(c, constant.ContextKeyUsingGroup)
	//originalModel := common.GetContextKeyString(c, constant.ContextKeyOriginalModel)

	var (
		newAPIError *types.NewAPIError
		ws          *websocket.Conn
	)

	if relayFormat == types.RelayFormatOpenAIRealtime {
		var err error
		ws, err = upgrader.Upgrade(c.Writer, c.Request, nil)
		if err != nil {
			helper.WssError(c, ws, types.NewError(err, types.ErrorCodeGetChannelFailed, types.ErrOptionWithSkipRetry()).ToOpenAIError())
			return
		}
		defer ws.Close()
	}

	var relayInfo *relaycommon.RelayInfo
	var ingressRecord []relaycommon.RequestPluginRecord
	// Registered first so that it runs last: the request plugins' report
	// hooks receive the request once the client has the whole response and
	// the request has settled.
	defer func() {
		requestplugin.Report(c, relayFormat, relayInfo, ingressRecord, newAPIError)
	}()

	defer func() {
		if newAPIError != nil {
			service.RecordRequestPolicyTermination(c, newAPIError)
			if service.IsCyberPolicyError(newAPIError) && c.Writer.Written() && relayFormat != types.RelayFormatOpenAIRealtime {
				return
			}
			if service.IsCyberPolicyError(newAPIError) {
				logger.LogError(c, "relay rejected by cyber policy")
			} else {
				logger.LogError(c, fmt.Sprintf("relay error: %s", common.LocalLogPreview(newAPIError.Error())))
			}
			clientMessage := newAPIError.ClientMessage
			if clientMessage == "" {
				clientMessage = newAPIError.Error()
			}
			clientMessage = common.MaskSensitiveInfo(common.MessageWithRequestId(clientMessage, requestId), common.UpstreamAddresses(c)...)
			newAPIError.SetClientOverride(newAPIError.ClientStatus(), clientMessage)
			if relayFormat != types.RelayFormatOpenAIRealtime && c.Writer.Written() &&
				strings.HasPrefix(c.Writer.Header().Get("Content-Type"), "text/event-stream") {
				helper.StreamErrorData(c, relayFormat, newAPIError)
				return
			}
			if relayFormat != types.RelayFormatOpenAIRealtime {
				c.Header("Content-Type", "application/json; charset=utf-8")
			}
			switch relayFormat {
			case types.RelayFormatOpenAIRealtime:
				newAPIError.SetClientOverride(newAPIError.ClientStatus(), clientMessage)
				helper.WssError(c, ws, newAPIError.ToClientOpenAIError())
			case types.RelayFormatClaude:
				newAPIError.SetClientOverride(newAPIError.ClientStatus(), clientMessage)
				c.JSON(newAPIError.ClientStatus(), gin.H{
					"type":  "error",
					"error": newAPIError.ToClientClaudeError(),
				})
			default:
				newAPIError.SetClientOverride(newAPIError.ClientStatus(), clientMessage)
				c.JSON(newAPIError.ClientStatus(), gin.H{
					"error": newAPIError.ToClientOpenAIError(),
				})
			}
		}
	}()

	// Ingress takes the request plugin plan and may patch the stored body
	// before it is parsed. A Realtime session runs its instances on its
	// events instead.
	var ingressSteps []relaycommon.RequestPluginStep
	if relayFormat == types.RelayFormatOpenAIRealtime {
		requestplugin.StartRealtime(c)
	} else if ingressSteps, ingressRecord, newAPIError = requestplugin.Ingress(c, relayFormat); newAPIError != nil {
		// The request reached no channel; its error log shows what the
		// plugins did.
		ingress := &relaycommon.RelayInfo{}
		ingress.SetRequestPluginIngress(ingressSteps, ingressRecord)
		service.RecordRelayErrorLog(c, 0, newAPIError, ingress)
		return
	}

	request, err := helper.GetAndValidateRequest(c, relayFormat)
	if err != nil {
		// Map "request body too large" to 413 so clients can handle it correctly
		if common.IsRequestBodyTooLargeError(err) || errors.Is(err, common.ErrRequestBodyTooLarge) {
			newAPIError = types.NewErrorWithStatusCode(err, types.ErrorCodeReadRequestBodyFailed, http.StatusRequestEntityTooLarge, types.ErrOptionWithSkipRetry())
		} else {
			newAPIError = types.NewError(err, types.ErrorCodeInvalidRequest, types.ErrOptionWithStatusCode(http.StatusBadRequest), types.ErrOptionWithSkipRetry())
		}
		return
	}

	relayInfo, err = relaycommon.GenRelayInfo(c, relayFormat, request, ws)
	if err != nil {
		newAPIError = types.NewError(err, types.ErrorCodeGenRelayInfoFailed)
		return
	}
	relayInfo.SetRequestPluginIngress(ingressSteps, ingressRecord)

	defer func() {
		recovered := recover()
		resultErr := newAPIError
		if recovered != nil {
			resultErr = types.NewError(fmt.Errorf("relay panic: %v", recovered), types.ErrorCodeBadResponse)
		}
		if relayFormat != types.RelayFormatOpenAIRealtime {
			perfmetrics.RecordRelayResult(c.Request.Context(), relayInfo, resultErr)
		}
		if recovered != nil {
			panic(recovered)
		}
	}()

	if relayFormat != types.RelayFormatOpenAIRealtime {
		if newAPIError = securityaudit.CheckRequest(c); newAPIError != nil {
			if newAPIError.GetErrorCode() == types.ErrorCode("prompt_guard_blocked") && securityaudit.Default != nil {
				cfg := securityaudit.Default.Config(setting.PromptAuditModule)
				if cfg.Mode == "blocking" {
					service.ChargePromptAuditViolationFee(c, relayInfo, cfg.ViolationExtraAmount)
				}
			}
			return
		}
		if newAPIError = service.CheckCyberSession(c); newAPIError != nil {
			return
		}
	}
	generalSettings := operation_setting.GetGeneralSetting()
	if relayFormat == types.RelayFormatClaude && relayInfo.IsStream && generalSettings.PingIntervalEnabled {
		stopKeepAlive := helper.StartStreamKeepAlive(c, time.Duration(generalSettings.PingIntervalSeconds)*time.Second)
		defer stopKeepAlive()
	}

	if newAPIError = relay.PrepareRequestBilling(c, relayInfo); newAPIError != nil {
		return
	}
	defer func() {
		newAPIError = relay.RefundFailedRequestBilling(c, relayInfo, newAPIError)
	}()

	retryParam := &service.RetryParam{
		Ctx:         c,
		TokenGroup:  relayInfo.TokenGroup,
		ModelName:   relayInfo.OriginModelName,
		RequestPath: common.NormalizeRelayPath(c.Request.URL.Path),
		Retry:       common.GetPointer(0),
	}
	relayInfo.RetryIndex = 0
	relayInfo.LastError = nil
	retryLimit := common.RetryTimes

	// Auto-group routing can reset its priority index. Keep the actual
	// number of upstream attempts bounded independently of that cursor.
	attempt := 0
	for ; retryParam.GetRetry() <= retryLimit && attempt <= retryLimit; retryParam.IncreaseRetry() {
		relayInfo.RetryIndex = retryParam.GetRetry()
		channel, channelErr := getChannel(c, relayInfo, retryParam)
		if channelErr != nil {
			logger.LogError(c, channelErr.Error())
			if newAPIError == nil {
				newAPIError = channelErr
			}
			break
		}
		service.AppendUsedChannel(c, channel.Id)
		if billingErr := service.PrepareTieredBillingForSelectedGroup(c, relayInfo); billingErr != nil {
			newAPIError = billingErr
			break
		}

		bodyStorage, bodyErr := common.GetBodyStorage(c)
		if bodyErr != nil {
			// Ensure consistent 413 for oversized bodies even when error occurs later (e.g., retry path)
			if common.IsRequestBodyTooLargeError(bodyErr) || errors.Is(bodyErr, common.ErrRequestBodyTooLarge) {
				newAPIError = types.NewErrorWithStatusCode(bodyErr, types.ErrorCodeReadRequestBodyFailed, http.StatusRequestEntityTooLarge, types.ErrOptionWithSkipRetry())
			} else {
				newAPIError = types.NewErrorWithStatusCode(bodyErr, types.ErrorCodeReadRequestBodyFailed, http.StatusBadRequest, types.ErrOptionWithSkipRetry())
			}
			break
		}
		c.Request.Body = io.NopCloser(bodyStorage)

		// The request plugins' reply checks read the answer this attempt
		// writes; without a reply instance nothing changes.
		attempt++
		service.BeginDispatchAttempt(c, relayInfo)
		if d := service.CurrentChannelDispatch(c); d != nil {
			d.AttemptStarted = true
		}
		finishReply := requestplugin.Reply(c, relayFormat, relayInfo)
		switch relayFormat {
		case types.RelayFormatOpenAIRealtime:
			newAPIError = relay.WssHelper(c, relayInfo)
		case types.RelayFormatClaude:
			newAPIError = relay.ClaudeHelper(c, relayInfo)
		case types.RelayFormatGemini:
			newAPIError = geminiRelayHandler(c, relayInfo)
		default:
			newAPIError = relayHandler(c, relayInfo)
		}
		finishReply()

		newAPIError = service.NormalizeCyberPolicyError(c, relayInfo, newAPIError)
		service.FinishDispatchAttempt(c, relayInfo, newAPIError)
		service.FinishDispatchRelay(c, newAPIError)
		if newAPIError == nil {
			service.MarkRequestPolicySuccess(c, relayInfo.StreamStatus)
			relayInfo.LastError = nil
			return
		}

		if service.IsCyberPolicyError(newAPIError) {
			relayInfo.LastError = newAPIError
			break
		}
		newAPIError = service.NormalizeViolationFeeError(newAPIError)
		channelError := *types.NewChannelError(channel.Id, channel.Type, channel.Name, channel.ChannelInfo.IsMultiKey, common.GetContextKeyString(c, constant.ContextKeyChannelKey), channel.GetAutoBan())
		applyUpstreamErrorMatchRule(c, channelError, newAPIError)
		relayInfo.LastError = newAPIError

		retryParam.RetryableMultiKeyChannel = 0
		if channel.ChannelInfo.IsMultiKey && errors.Is(newAPIError.Err, service.ErrPluginCredentialNeedsLogin) {
			retryParam.RetryableMultiKeyChannel = channel.Id
		}
		decision := service.DecideRelayRetry(c, newAPIError, retryLimit+1-attempt)
		if decision.Action == "retry" {
			service.CurrentChannelDispatch(c).Trace(channel.Id, "switch", "retry")
		}
		if decision.Action == "retry" && relayInfo.ChannelMeta == nil {
			service.NoteDispatchFailure(c, channel.Id)
		}
		service.RecordPolicyFailure(c, channel.Id, newAPIError, decision)
		// Persist the decision on this attempt, including the final failed attempt.
		processChannelError(c, channelError, newAPIError, relayInfo)
		if d := service.CurrentChannelDispatch(c); d != nil && d.Policy.Applies(d.Group) && newAPIError.StatusCode != http.StatusTooManyRequests && (model.IsChannelMonitorModelCircuitOpen(channel.Id, d.Model) || c.GetBool("channel_monitor_balance_dispatch_blocked")) {
			model.CooldownDispatchCapacity(d.Policy, channel.Id, false)
		}
		if decision.Action != "retry" {
			break
		}
	}

	useChannel := c.GetStringSlice("use_channel")
	if len(useChannel) > 1 {
		retryLogStr := fmt.Sprintf("retry route: %s", strings.Trim(strings.Join(strings.Fields(fmt.Sprint(useChannel)), "->"), "[]"))
		logger.LogInfo(c, retryLogStr)
	}
}

// CountClaudeTokens implements Anthropic's token-counting utility endpoint.
// It deliberately skips upstream generation and billing; callers use this
// endpoint to size prompts before creating a Message.
func CountClaudeTokens(c *gin.Context) {
	request, err := helper.GetAndValidateClaudeRequest(c)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"type": "error",
			"error": gin.H{
				"type":    "invalid_request_error",
				"message": common.MessageWithRequestId(common.PublicError(err).Error(), c.GetString(common.RequestIdKey)),
			},
		})
		return
	}

	info := relaycommon.GenRelayInfoClaude(c, request)
	inputTokens, err := service.CountRequestToken(c, request.GetTokenCountMeta(), info)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"type": "error",
			"error": gin.H{
				"type":    "api_error",
				"message": common.MessageWithRequestId(common.PublicError(err).Error(), c.GetString(common.RequestIdKey)),
			},
		})
		return
	}

	c.JSON(http.StatusOK, gin.H{"input_tokens": inputTokens})
}

var upgrader = websocket.Upgrader{
	Subprotocols: []string{"realtime", "responses"}, // WS 閹烩剝澧滈弨顖涘瘮閻ㄥ嫬宕楃拋顕嗙礉婵″倹鐏夐張澶夊▏閻?Sec-WebSocket-Protocol閿涘苯鍨箛鍛淬€忛崷銊︻劃婢圭増妲戠€电懓绨查惃?Protocol TODO add other protocol
	CheckOrigin: func(r *http.Request) bool {
		return true // 閸忎浇顔忕捄銊ョ厵
	},
}

func getChannel(c *gin.Context, info *relaycommon.RelayInfo, retryParam *service.RetryParam) (*model.Channel, *types.NewAPIError) {
	if info.ChannelMeta == nil && len(c.GetStringSlice("use_channel")) == 0 {
		autoBan := c.GetBool("auto_ban")
		autoBanInt := 1
		if !autoBan {
			autoBanInt = 0
		}
		channel := &model.Channel{
			Id:          c.GetInt("channel_id"),
			Type:        c.GetInt("channel_type"),
			Name:        c.GetString("channel_name"),
			AutoBan:     &autoBanInt,
			ChannelInfo: model.ChannelInfo{IsMultiKey: common.GetContextKeyBool(c, constant.ContextKeyChannelIsMultiKey)},
		}
		service.RequestPolicy(c).BeginAttempt(channel, info.UsingGroup)
		return channel, nil
	}
	channel, selectGroup, err := service.CacheGetRandomSatisfiedChannel(retryParam)
	if err != nil {
		return nil, types.NewError(fmt.Errorf("鑾峰彇鍒嗙粍 %s 涓嬫ā鍨?%s 鐨勫彲鐢ㄦ笭閬撳け璐ワ紙retry锛夛細%s", selectGroup, info.OriginModelName, err.Error()), types.ErrorCodeGetChannelFailed, types.ErrOptionWithSkipRetry())
	}
	if channel == nil {
		return nil, types.NewError(fmt.Errorf("分组 %s 下模型 %s 的可用渠道不存在（retry）", selectGroup, info.OriginModelName), types.ErrorCodeGetChannelFailed, types.ErrOptionWithSkipRetry())
	}

	service.RequestPolicy(c).BeginAttempt(channel, selectGroup)
	newAPIError := middleware.SetupContextForSelectedChannel(c, channel, info.OriginModelName)
	if newAPIError != nil {
		return nil, newAPIError
	}
	info.PriceData.GroupRatioInfo = helper.HandleGroupRatio(c, info)
	return channel, nil
}

func shouldRetry(c *gin.Context, openaiErr *types.NewAPIError, retryTimes int) bool {
	if openaiErr == nil {
		return false
	}
	if service.ShouldSkipRetryAfterChannelAffinityFailure(c) {
		return false
	}
	if types.IsChannelError(openaiErr) {
		return true
	}
	if types.IsSkipRetryError(openaiErr) {
		return false
	}
	if retryTimes <= 0 {
		return false
	}
	if _, ok := c.Get("specific_channel_id"); ok {
		return false
	}
	code := openaiErr.StatusCode
	if code >= 200 && code < 300 {
		return false
	}
	if code < 100 || code > 599 {
		return true
	}
	if operation_setting.IsAlwaysSkipRetryCode(openaiErr.GetErrorCode()) {
		return false
	}
	return operation_setting.ShouldRetryByStatusCode(code)
}

func recordRelayErrorLog(c *gin.Context, err *types.NewAPIError) bool {
	if !constant.ErrorLogEnabled || !types.IsRecordErrorLog(err) || c == nil || err == nil {
		return false
	}
	userId := c.GetInt("id")
	if userId <= 0 {
		return false
	}
	modelName := c.GetString("original_model")
	if modelName == "" {
		modelName = common.GetContextKeyString(c, constant.ContextKeyOriginalModel)
	}
	if modelName == "" {
		request := &middleware.ModelRequest{}
		if parseErr := common.UnmarshalBodyReusable(c, request); parseErr == nil {
			modelName = request.Model
		}
	}
	userGroup := common.GetContextKeyString(c, constant.ContextKeyUsingGroup)
	if userGroup == "" {
		userGroup = c.GetString("group")
	}
	channelId := c.GetInt("channel_id")
	other := model.NewLogOther()
	if c.Request != nil && c.Request.URL != nil {
		other.SetPublic("request_path", c.Request.URL.Path)
	}
	if channelBaseURL := strings.TrimSuffix(common.GetContextKeyString(c, constant.ContextKeyChannelBaseUrl), "/"); channelBaseURL != "" {
		other.SetAdmin("upstream_site", channelBaseURL)
	}
	other.SetPublic("error_type", err.GetErrorType())
	other.SetPublic("error_code", err.GetErrorCode())
	other.SetPublic("status_code", err.ClientStatus())
	other.SetAdmin("upstream_status_code", err.StatusCode)
	logContent := err.MaskSensitiveErrorWithStatusCode()
	if matched, _ := c.Get("upstream_error_rule_matched"); matched == true {
		other.SetAdmin("upstream_error_rule_matched", true)
		other.SetAdmin("upstream_error_rule_id", c.GetString("upstream_error_rule_id"))
		other.SetAdmin("upstream_error_rule_name", c.GetString("upstream_error_rule_name"))
		other.SetAdmin("upstream_error_rule_disable_channel", c.GetBool("upstream_error_rule_disable_channel"))
		other.SetAdmin("upstream_error_rule_matched_status_code", c.GetInt("upstream_error_rule_matched_status_code"))
		if matchedKeywords, exists := c.Get("upstream_error_rule_matched_keywords"); exists {
			other.SetAdmin("upstream_error_rule_matched_keywords", matchedKeywords)
		}
		if action := c.GetString("upstream_error_rule_dispatch_action"); action != "" {
			other.SetAdmin("upstream_error_rule_dispatch_action", action)
		}
		other.SetPublic("client_status_code", err.ClientStatus())
		if err.ClientMessage != "" {
			clientMessage := common.MaskSensitiveInfo(strings.TrimSpace(err.ClientMessage))
			if clientMessage == "" {
				logContent = fmt.Sprintf("status_code=%d", err.ClientStatus())
			} else {
				logContent = fmt.Sprintf("status_code=%d, %s", err.ClientStatus(), clientMessage)
			}
			other.SetPublic("client_error_message", clientMessage)
		}
	}
	if c.GetBool("channel_monitor_balance_dispatch_blocked") {
		other.SetAdmin("channel_monitor_balance_dispatch_blocked", true)
	}
	if channelId != 0 {
		other.SetAdmin("channel_id", channelId)
		other.SetAdmin("channel_name", c.GetString("channel_name"))
		other.SetAdmin("channel_type", c.GetInt("channel_type"))
	}
	// Keep the upstream failure separate from the downstream replacement message.
	// This remains inside admin_info so regular users never receive it.
	other.SetAdmin("upstream_error_message", common.MaskSensitiveInfo(err.ErrorWithStatusCode()))
	other.SetAdmin("use_channel", c.GetStringSlice("use_channel"))
	if common.GetContextKeyBool(c, constant.ContextKeyChannelIsMultiKey) {
		other.SetAdmin("is_multi_key", true)
		other.SetAdmin("multi_key_index", common.GetContextKeyInt(c, constant.ContextKeyChannelMultiKeyIndex))
	}
	service.AppendChannelAffinityAdminInfo(c, other)
	startTime := common.GetContextKeyTime(c, constant.ContextKeyRequestStartTime)
	if startTime.IsZero() {
		startTime = time.Now()
	}
	model.RecordErrorLog(c, userId, channelId, modelName, c.GetString("token_name"), logContent, c.GetInt("token_id"), int(time.Since(startTime).Seconds()), common.GetContextKeyBool(c, constant.ContextKeyIsStream), userGroup, other)
	return true
}

func applyUpstreamErrorMatchRule(c *gin.Context, channelError types.ChannelError, err *types.NewAPIError) bool {
	if err == nil {
		return false
	}
	if c != nil {
		c.Set("upstream_error_rule_matched", false)
		c.Set("upstream_error_rule_id", "")
		c.Set("upstream_error_rule_name", "")
		c.Set("upstream_error_rule_disable_channel", false)
		c.Set("upstream_error_rule_matched_status_code", 0)
		c.Set("upstream_error_rule_matched_keywords", []string{})
		c.Set("upstream_error_rule_dispatch_action", "")
		c.Set("channel_monitor_balance_dispatch_blocked", false)
	}
	detail, ok := operation_setting.MatchUpstreamErrorRuleDetail(err.StatusCode, err.ErrorWithStatusCode())
	if !ok {
		return false
	}
	rule := detail.Rule
	err.SetClientOverride(rule.ReturnStatus, rule.ReturnMessage)
	if c != nil {
		c.Set("upstream_error_rule_matched", true)
		c.Set("upstream_error_rule_id", rule.Id)
		c.Set("upstream_error_rule_name", rule.Name)
		c.Set("upstream_error_rule_disable_channel", rule.DisableChannel)
		c.Set("upstream_error_rule_matched_status_code", detail.MatchedStatus)
		c.Set("upstream_error_rule_matched_keywords", detail.MatchedKeywords)
	}
	if rule.DisableChannel {
		if err.StatusCode == http.StatusTooManyRequests {
			// HTTP 429 is a rate-limit signal, not a balance signal. Keep it on
			// the dedicated temporary-block path so it is probed independently.
			if operation_setting.GetChannelMonitorSetting().RateLimit429TemporaryBlockEnabled {
				if c != nil {
					c.Set("upstream_error_rule_dispatch_action", "rate_limit_429")
				}
			} else {
				if c != nil {
					c.Set("upstream_error_rule_dispatch_action", "priority_-1")
				}
				if updateErr := model.UpdateChannelPriorityFromMonitor(channelError.ChannelId, -1); updateErr != nil {
					common.SysError(fmt.Sprintf("failed to set channel #%d priority to -1 after upstream rule matched: %v", channelError.ChannelId, updateErr))
				}
			}
		} else if isBalanceInsufficientDispatchError(err) || (err.StatusCode == http.StatusForbidden && channelSupportsBalanceRecovery(channelError.ChannelId)) {
			if c != nil {
				c.Set("channel_monitor_balance_403_observed", true)
				c.Set("upstream_error_rule_dispatch_action", "balance_403_observed")
			}
			setting := operation_setting.GetChannelMonitorSetting()
			blocked, updateErr := model.RegisterChannelMonitorBalance403Failure(
				channelError.ChannelId,
				setting.Balance403FailureThreshold,
				setting.Balance403FailureWindowSeconds,
				err.ErrorWithStatusCode(),
			)
			if updateErr != nil {
				common.SysError(fmt.Sprintf("failed to record channel #%d balance-403 failure: %v", channelError.ChannelId, updateErr))
			} else if blocked {
				if c != nil {
					c.Set("channel_monitor_balance_dispatch_blocked", true)
					c.Set("upstream_error_rule_dispatch_action", "temporary_priority_-1")
				}
				if _, _, enqueueErr := service.EnqueueSystemTask(model.SystemTaskTypeChannelBalance403Recovery, nil); enqueueErr != nil {
					common.SysError(fmt.Sprintf("failed to enqueue immediate balance-403 recovery probe for channel #%d: %v", channelError.ChannelId, enqueueErr))
				}
				common.SysLog(fmt.Sprintf("channel %s (#%d) temporarily blocked after repeated balance-403 failures", channelError.ChannelName, channelError.ChannelId))
			}
		} else {
			if c != nil {
				c.Set("upstream_error_rule_dispatch_action", "priority_-1")
			}
			if updateErr := model.UpdateChannelPriorityFromMonitor(channelError.ChannelId, -1); updateErr != nil {
				common.SysError(fmt.Sprintf("failed to set channel #%d priority to -1 after upstream rule matched: %v", channelError.ChannelId, updateErr))
			}
		}
	}
	return true
}

func applyBalanceInsufficientDispatchBlock(c *gin.Context, channelError types.ChannelError, err *types.NewAPIError) bool {
	if !isBalanceInsufficientDispatchError(err) || !operation_setting.GetChannelMonitorSetting().BalanceInsufficientBlockEnabled {
		return false
	}
	if c != nil {
		c.Set("channel_monitor_balance_403_observed", true)
	}
	setting := operation_setting.GetChannelMonitorSetting()
	blocked, updateErr := model.RegisterChannelMonitorBalance403Failure(channelError.ChannelId, setting.Balance403FailureThreshold, setting.Balance403FailureWindowSeconds, err.ErrorWithStatusCode())
	if updateErr != nil {
		common.SysError(fmt.Sprintf("failed to record channel #%d balance-403 failure: %v", channelError.ChannelId, updateErr))
	} else if blocked {
		if c != nil {
			c.Set("channel_monitor_balance_dispatch_blocked", true)
		}
		if _, _, enqueueErr := service.EnqueueSystemTask(model.SystemTaskTypeChannelBalance403Recovery, nil); enqueueErr != nil {
			common.SysError(fmt.Sprintf("failed to enqueue immediate balance-403 recovery probe for channel #%d: %v", channelError.ChannelId, enqueueErr))
		}
		common.SysLog(fmt.Sprintf("channel %s (#%d) temporarily blocked after repeated balance failures", channelError.ChannelName, channelError.ChannelId))
	}
	// Keep this request on the normal retry path until the configurable
	// threshold is reached; the channel is only removed from dispatch once the
	// persisted temporary block is created.
	return true
}

func isBalanceInsufficientDispatchError(err *types.NewAPIError) bool {
	return err != nil &&
		(err.StatusCode == http.StatusForbidden || err.StatusCode == http.StatusPaymentRequired) &&
		model.IsChannelMonitorBalanceInsufficientError(err.ErrorWithStatusCode())
}

func channelSupportsBalanceRecovery(id int) bool {
	channel, err := model.CacheGetChannel(id)
	return err == nil && channel.MonitorBalanceProtocol() != ""
}

func processChannelError(c *gin.Context, channelError types.ChannelError, err *types.NewAPIError, relayInfos ...*relaycommon.RelayInfo) {
	logger.LogError(c, fmt.Sprintf("channel error (channel #%d, status code: %d): %s", channelError.ChannelId, err.StatusCode, common.LocalLogPreview(err.Error())))
	dispatchBlocked := false
	temporaryRuleMatched := c != nil && c.GetBool("channel_monitor_balance_dispatch_blocked") &&
		c.GetBool("upstream_error_rule_matched") &&
		c.GetBool("upstream_error_rule_disable_channel")
	if temporaryRuleMatched {
		// Rule-based monitor blocks are restored after a successful system test.
		// They still take precedence over the dedicated 429 handling while active.
		dispatchBlocked = true
	} else if applyBalanceInsufficientDispatchBlock(c, channelError, err) {
		// Balance exhaustion must take precedence over generic 429 handling.
		dispatchBlocked = c != nil && c.GetBool("channel_monitor_balance_dispatch_blocked")
	} else if err.StatusCode == http.StatusTooManyRequests && operation_setting.GetChannelMonitorSetting().RateLimit429TemporaryBlockEnabled {
		if updateErr := model.UpdateChannelMonitor429TemporaryBlock(channelError.ChannelId, err.StatusCode, err.ErrorWithStatusCode()); updateErr != nil {
			common.SysError(fmt.Sprintf("failed to temporarily block channel #%d after HTTP 429: %v", channelError.ChannelId, updateErr))
		} else {
			common.SysLog(fmt.Sprintf("channel #%d temporarily blocked after HTTP 429; it will be tested every 30 seconds", channelError.ChannelId))
		}
		dispatchBlocked = true
	} else {
		dispatchBlocked = c != nil && c.GetBool("upstream_error_rule_matched")
	}
	// Balance exhaustion was evaluated before the generic 429 branch above.
	if dispatchBlocked {
		channelError.AutoBan = false
	}
	if c != nil && c.GetBool("channel_monitor_balance_403_observed") {
		channelError.AutoBan = false
	}
	var relayInfo *relaycommon.RelayInfo
	if len(relayInfos) > 0 {
		relayInfo = relayInfos[0]
	}
	service.ProcessChannelError(c, channelError, err, relayInfo)
}

func RelayMidjourney(c *gin.Context) {
	policy := service.RequestPolicy(c)
	defer func() {
		if policy.Attempts > 0 && !policy.Successful {
			service.RecordRequestPolicyTermination(c, types.NewErrorWithStatusCode(errors.New("Midjourney submission failed"), types.ErrorCodeBadResponseStatusCode, http.StatusBadGateway, types.ErrOptionWithSkipRetry()))
		}
	}()
	var relayInfo *relaycommon.RelayInfo
	var reportErr *types.NewAPIError
	// Registered first so that it runs last: the request plugins' report
	// hooks receive a submission once the client has the response.
	defer func() {
		requestplugin.Report(c, types.RelayFormatMjProxy, relayInfo, nil, reportErr)
	}()
	relayInfo, err := relaycommon.GenRelayInfo(c, types.RelayFormatMjProxy, nil, nil)

	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"description": fmt.Sprintf("failed to generate relay info: %s", common.PublicError(err)),
			"type":        "upstream_error",
			"code":        4,
		})
		return
	}

	var mjErr *taskdto.MidjourneyResponse
	switch relayInfo.RelayMode {
	case relayconstant.RelayModeMidjourneyNotify:
		mjErr = relay.RelayMidjourneyNotify(c)
	case relayconstant.RelayModeMidjourneyTaskFetch, relayconstant.RelayModeMidjourneyTaskFetchByCondition:
		mjErr = relay.RelayMidjourneyTask(c, relayInfo.RelayMode)
	case relayconstant.RelayModeMidjourneyTaskImageSeed:
		mjErr = relay.RelayMidjourneyTaskImageSeed(c)
	default:
		if reportErr = midjourneyRequestPlugins(c, relayInfo); reportErr != nil {
			code := constant.MjRequestError
			if reportErr.StatusCode >= http.StatusInternalServerError {
				code = constant.MjErrorUnknown
			}
			c.JSON(reportErr.StatusCode, gin.H{
				"description": common.MessageWithRequestId(reportErr.Error(), c.GetString(common.RequestIdKey)),
				"type":        string(reportErr.GetErrorCode()),
				"code":        code,
			})
			return
		}
		if relayInfo.RelayMode == relayconstant.RelayModeSwapFace {
			mjErr = relay.RelaySwapFace(c, relayInfo)
		} else {
			mjErr = relay.RelayMidjourneySubmit(c, relayInfo)
		}
	}
	//err = relayMidjourneySubmit(c, relayMode)
	log.Println(mjErr)
	if mjErr != nil {
		policy.Successful = false
		statusCode := http.StatusBadRequest
		if mjErr.Code == 30 {
			mjErr.Result = i18n.T(c, i18n.MsgRelayGroupSaturated)
			statusCode = http.StatusTooManyRequests
		}
		reportErr = types.NewErrorWithStatusCode(fmt.Errorf("%s %s", mjErr.Description, mjErr.Result), types.ErrorCodeBadResponseStatusCode, statusCode)
		c.JSON(statusCode, gin.H{
			"description": common.PublicErrorText(fmt.Sprintf("%s %s", mjErr.Description, mjErr.Result)),
			"type":        "upstream_error",
			"code":        mjErr.Code,
		})
		channelId := c.GetInt("channel_id")
		logger.LogError(c, common.LogText("relay error (channel #%d, status code %d): %s", channelId, statusCode, fmt.Sprintf("%s %s", mjErr.Description, mjErr.Result)))
	}
}

// midjourneyRequestPlugins runs the request plugins of a Midjourney
// submission on its client body before the body is read: the request's
// ingress, then the late ingress of its channel. A Midjourney submission
// has one attempt, so the late record stays with the request's. A stop is
// written to the error log.
func midjourneyRequestPlugins(c *gin.Context, relayInfo *relaycommon.RelayInfo) *types.NewAPIError {
	_, steps, record, apiErr := requestplugin.SubmitIngress(c, types.RelayFormatMjProxy, common.GetContextKeyString(c, constant.ContextKeyOriginalModel))
	relayInfo.SetRequestPluginIngress(steps, record)
	channelID := 0
	if apiErr == nil {
		relayInfo.InitChannelMeta(c)
		channelID = relayInfo.ChannelId
		_, apiErr = requestplugin.TaskAttempt(c, relayInfo)
		relayInfo.SetRequestPluginIngress(relayInfo.RequestPluginSteps, relayInfo.RequestPluginRecord)
	}
	if apiErr != nil {
		service.RecordRelayErrorLog(c, channelID, apiErr, relayInfo)
	}
	return apiErr
}

func RelayNotImplemented(c *gin.Context) {
	err := types.OpenAIError{
		Message: "API not implemented",
		Type:    "new_api_error",
		Param:   "",
		Code:    "api_not_implemented",
	}
	c.JSON(http.StatusNotImplemented, gin.H{
		"error": err,
	})
}

func RelayNotFound(c *gin.Context) {
	// The web fallback may already have applied static-asset cache headers.
	// A missing API or asset can appear after an upgrade; never cache its 404.
	c.Header("Cache-Control", "no-store, no-cache, must-revalidate, private, max-age=0")
	c.Header("Pragma", "no-cache")
	c.Header("Expires", "0")
	err := types.OpenAIError{
		Message: fmt.Sprintf("Invalid URL (%s %s)", c.Request.Method, c.Request.URL.Path),
		Type:    "invalid_request_error",
		Param:   "",
		Code:    "",
	}
	c.JSON(http.StatusNotFound, gin.H{
		"error": err,
	})
}

// RelayTaskPluginEndpoint keeps unclaimed shared-endpoint traffic on its
// existing handler while claimed requests enter the generation-pinned
// host-owned protocol bridge.
func RelayTaskPluginEndpoint(c *gin.Context, fallback gin.HandlerFunc) {
	pinnedValue, exists := c.Get(pluginruntime.ContextKeyPinnedEndpoint)
	if !exists {
		fallback(c)
		return
	}
	pinned, ok := pinnedValue.(pluginruntime.PinnedEndpoint)
	if !ok || pinned.Plugin == nil || pinned.Generation == nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": gin.H{
				"message": "Task protocol request failed",
				"type":    "new_api_error",
				"code":    "task_protocol_error",
			},
		})
		return
	}
	switch pinned.Protocol {
	case "openai_responses":
		serveTaskPluginProtocol(c, pinned, defaultPluginProtocolBridgeDeps())
	case pluginruntime.ProtocolOpenAIImage:
		serveTaskPluginImageProtocol(c, pinned, defaultPluginProtocolBridgeDeps())
	default:
		fallback(c)
	}
}

func RelayTaskFetch(c *gin.Context) {
	relayInfo, err := relaycommon.GenRelayInfo(c, types.RelayFormatTask, nil, nil)
	if err != nil {
		respondTaskError(c, &taskdto.TaskError{
			Code:       "gen_relay_info_failed",
			Message:    err.Error(),
			StatusCode: http.StatusInternalServerError,
		})
		return
	}
	if taskErr := relay.RelayTaskFetch(c, relayInfo.RelayMode); taskErr != nil {
		respondTaskError(c, taskErr)
	}
}

type taskSubmissionOutcome struct {
	Result    *relay.TaskSubmitResult
	Task      *model.Task
	RelayInfo *relaycommon.RelayInfo
}

func RelayTask(c *gin.Context) {
	var relayInfo *relaycommon.RelayInfo
	var taskErr *taskdto.TaskError
	// Registered first so that it runs last: the request plugins' report
	// hooks receive the submission once the client has the response.
	defer func() {
		requestplugin.Report(c, types.RelayFormatTask, relayInfo, nil, taskReportError(taskErr))
	}()
	relayInfo, err := relaycommon.GenRelayInfo(c, types.RelayFormatTask, nil, nil)
	if err != nil {
		respondTaskSubmissionError(c, &taskdto.TaskError{
			Code:       "gen_relay_info_failed",
			Message:    err.Error(),
			StatusCode: http.StatusInternalServerError,
		})
		return
	}
	if action := c.GetString("task_action"); action != "" {
		relayInfo.Action = action
	}

	if taskErr = relay.ResolveOriginTask(c, relayInfo); taskErr != nil {
		respondTaskSubmissionError(c, taskErr)
		return
	}
	if taskErr = relay.ApplyOriginTaskAffinity(c, relayInfo); taskErr != nil {
		respondTaskSubmissionError(c, taskErr)
		return
	}

	var outcome *taskSubmissionOutcome
	outcome, taskErr = executeTaskSubmission(c, relayInfo)
	if taskErr != nil {
		respondTaskSubmissionError(c, taskErr)
		return
	}
	presentTaskSubmission(c, outcome)
}

// taskReportError is the error a task submission's client received, as the
// request plugins' report record shows it; nil when it succeeded.
func taskReportError(taskErr *taskdto.TaskError) *types.NewAPIError {
	if taskErr == nil {
		return nil
	}
	err := taskErr.Error
	if err == nil {
		err = errors.New(taskErr.Message)
	}
	return types.NewErrorWithStatusCode(err, types.ErrorCode(taskErr.Code), taskErr.StatusCode)
}

// executeTaskSubmission owns the retry, billing, and persistence lifecycle.
// It deliberately performs no client response writes so JSON and protocol
// presenters share the same durable task barrier. Its cancellation semantics
// come from c.Request.Context: native task endpoints use the client context,
// while the Responses bridge supplies an independently bounded context.
func executeTaskSubmission(c *gin.Context, relayInfo *relaycommon.RelayInfo) (*taskSubmissionOutcome, *taskdto.TaskError) {
	return executeTaskSubmissionWith(c, relayInfo, relay.RelayTaskSubmit)
}

type taskSubmitAttempt func(*gin.Context, *relaycommon.RelayInfo) (*relay.TaskSubmitResult, *taskdto.TaskError)

func executeTaskSubmissionWith(
	c *gin.Context,
	relayInfo *relaycommon.RelayInfo,
	submit taskSubmitAttempt,
) (*taskSubmissionOutcome, *taskdto.TaskError) {
	policy := service.RequestPolicy(c)
	diagnostics := newTaskPluginSubmitDiagnostics(c)
	diagnostics.start(relayInfo)
	var result *relay.TaskSubmitResult
	var taskErr *taskdto.TaskError
	durable := false
	stage := "start"
	defer func() {
		// The client of a relayed event stream already holds the vendor's
		// work, so the submission is billed instead of refunded.
		if !durable && relayInfo.Billing != nil && !c.Writer.Written() {
			diagnostics.refund(stage)
			relayInfo.Billing.Refund(c)
		}
	}()
	stage = "before_attempt"
	if requestErr := c.Request.Context().Err(); requestErr != nil {
		diagnostics.cancelled("before_attempt", 0)
		return nil, service.TaskErrorWrapperLocal(requestErr, "request_cancelled", http.StatusRequestTimeout)
	}

	// The request plugins' ingress runs once, on the client body, before the
	// submission is validated, priced or reserved; a changed body is decoded
	// again.
	stage = "request_plugins"
	var format types.RelayFormat = types.RelayFormatTask
	if pinnedValue, exists := c.Get(pluginruntime.ContextKeyPinnedEndpoint); exists {
		if pinned, ok := pinnedValue.(pluginruntime.PinnedEndpoint); ok && (pinned.Protocol == string(types.RelayFormatOpenAIResponses) || pinned.Protocol == pluginruntime.ProtocolOpenAIImage) {
			format = types.RelayFormat(pinned.Protocol)
		}
	}
	ingressModel := relayInfo.OriginModelName
	if ingressModel == "" {
		ingressModel = common.GetContextKeyString(c, constant.ContextKeyOriginalModel)
	}
	changed, ingressSteps, ingressRecord, ingressErr := requestplugin.SubmitIngress(c, format, ingressModel)
	relayInfo.SetRequestPluginIngress(ingressSteps, ingressRecord)
	if ingressErr != nil {
		// The submission reached no channel and reserved nothing; its error
		// log shows what the plugins did.
		service.RecordRelayErrorLog(c, 0, ingressErr, relayInfo)
		taskErr = requestplugin.TaskError(ingressErr)
		diagnostics.failed(stage, "request_plugin", taskErr, false)
		return nil, taskErr
	}
	if changed {
		if taskErr = middleware.RefreshTaskPluginRequest(c); taskErr != nil {
			diagnostics.failed(stage, "request_decode", taskErr, false)
			return nil, taskErr
		}
	}

	retryParam := &service.RetryParam{
		Ctx:         c,
		TokenGroup:  relayInfo.TokenGroup,
		ModelName:   relayInfo.OriginModelName,
		RequestPath: common.NormalizeRelayPath(c.Request.URL.Path),
		Retry:       common.GetPointer(0),
	}
	retryLimit := common.RetryTimes

	for attempt := 0; attempt <= retryLimit; attempt++ {
		relayInfo.RetryIndex = attempt
		relayInfo.RuntimeHeadersOverride = nil
		relayInfo.UseRuntimeHeadersOverride = false
		stage = "select_channel"
		if requestErr := c.Request.Context().Err(); requestErr != nil {
			diagnostics.cancelled("before_attempt", attempt+1)
			taskErr = service.TaskErrorWrapperLocal(requestErr, "request_cancelled", http.StatusRequestTimeout)
			break
		}
		var channel *model.Channel

		if lockedCh, ok := relayInfo.LockedChannel.(*model.Channel); ok && lockedCh != nil {
			channel = lockedCh
			policy.BeginAttempt(channel, relayInfo.UsingGroup)
			service.CurrentChannelDispatch(c).Reserve(channel.Id)
			if attempt == 0 {
				if d := service.CurrentChannelDispatch(c); d != nil && d.AdmittedID != channel.Id {
					if setupErr := service.AdmitSelectedChannel(c, channel.Id, relayInfo.OriginModelName); setupErr != nil {
						service.RecordDispatchReject(c, "setup_failed", setupErr.StatusCode)
						taskErr = service.TaskErrorWrapperLocal(setupErr.Err, "setup_locked_channel_failed", setupErr.StatusCode)
						break
					}
				}
			}
			if attempt > 0 {
				if setupErr := middleware.SetupContextForSelectedChannel(c, channel, relayInfo.OriginModelName); setupErr != nil {
					service.RecordDispatchReject(c, "setup_failed", setupErr.StatusCode)
					taskErr = service.TaskErrorWrapperLocal(setupErr.Err, "setup_locked_channel_failed", setupErr.StatusCode)
					break
				}
			}
		} else {
			var channelErr *types.NewAPIError
			channel, channelErr = getChannel(c, relayInfo, retryParam)
			if channelErr != nil {
				logger.LogError(c, channelErr.Error())
				taskErr = service.TaskErrorWrapperLocal(channelErr.Err, "get_channel_failed", channelErr.StatusCode)
				break
			}
		}
		diagnostics.attempt(attempt+1, channel, relayInfo.LockedChannel != nil)

		service.AppendUsedChannel(c, channel.Id)
		bodyStorage, bodyErr := common.GetBodyStorage(c)
		if bodyErr != nil {
			stage = "read_body"
			if common.IsRequestBodyTooLargeError(bodyErr) || errors.Is(bodyErr, common.ErrRequestBodyTooLarge) {
				taskErr = service.TaskErrorWrapperLocal(bodyErr, "read_request_body_failed", http.StatusRequestEntityTooLarge)
			} else {
				taskErr = service.TaskErrorWrapperLocal(bodyErr, "read_request_body_failed", http.StatusBadRequest)
			}
			break
		}
		c.Request.Body = io.NopCloser(bodyStorage)

		stage = "submit"
		if d := service.CurrentChannelDispatch(c); d != nil {
			d.AttemptStarted = true
		}
		result, taskErr = submit(c, relayInfo)
		if taskErr == nil {
			service.CompleteDispatch(c, "success", false)
		} else if taskErr.LocalError || c.Request.Context().Err() != nil || taskErr.StatusCode < 500 && taskErr.StatusCode != http.StatusTooManyRequests {
			service.CompleteDispatch(c, "neutral", false)
		} else {
			service.CompleteDispatch(c, "failure", taskErr.StatusCode == http.StatusTooManyRequests)
		}
		if requestErr := c.Request.Context().Err(); requestErr != nil {
			diagnostics.cancelled("after_submit", attempt+1)
			taskErr = service.TaskErrorWrapperLocal(requestErr, "request_cancelled", http.StatusRequestTimeout)
			break
		}
		if taskErr == nil {
			diagnostics.attemptSucceeded(attempt+1, result)
			break
		}

		taskAPIError := taskSubmissionAPIError(taskErr)
		relayInfo.LastError = taskAPIError
		if !taskErr.LocalError {
			channelError := *types.NewChannelError(channel.Id, channel.Type, channel.Name, channel.ChannelInfo.IsMultiKey,
				common.GetContextKeyString(c, constant.ContextKeyChannelKey), channel.GetAutoBan())
			if applyUpstreamErrorMatchRule(c, channelError, taskAPIError) {
				taskErr.StatusCode = taskAPIError.ClientStatus()
				if taskAPIError.ClientMessage != "" {
					taskErr.Message = common.MaskSensitiveInfo(strings.TrimSpace(taskAPIError.ClientMessage))
				}
			}
			processChannelError(c, channelError, taskAPIError, relayInfo)
		} else if requestplugin.Stopped(taskErr) {
			// A request plugin stopped the attempt; its error log shows what
			// the plugins did.
			service.RecordRelayErrorLog(c, channel.Id, taskReportError(taskErr), relayInfo)
		}

		decision := decideTaskRetry(c, taskErr, retryLimit-attempt)
		service.RecordPolicyFailure(c, channel.Id, taskAPIError, decision)
		willRetry := decision.Action == "retry"
		if willRetry {
			service.CurrentChannelDispatch(c).Trace(channel.Id, "switch", "retry")
		}
		diagnostics.attemptFailed(attempt+1, channel, taskErr, willRetry)
		if !willRetry {
			break
		}
		retryParam.IncreaseRetry()
	}

	useChannel := c.GetStringSlice("use_channel")
	if len(useChannel) > 1 {
		retryLogStr := fmt.Sprintf("retry route: %s", strings.Trim(strings.Join(strings.Fields(fmt.Sprint(useChannel)), "->"), "[]"))
		logger.LogInfo(c, retryLogStr)
	}

	// 閳光偓閳光偓 閹存劕濮涢敍姘辩波缁?+ 閺冦儱绻?+ 閹绘帒鍙嗘禒璇插 閳光偓閳光偓
	if taskErr != nil {
		diagnostics.failed(stage, "task_error", taskErr, false)
		return nil, taskErr
	}
	if result == nil {
		taskErr = service.TaskErrorWrapperLocal(errors.New("task submission returned no result"), "task_submit_failed", http.StatusInternalServerError)
		diagnostics.failed("submit", "missing_result", taskErr, false)
		return nil, taskErr
	}
	if requestErr := c.Request.Context().Err(); requestErr != nil {
		diagnostics.cancelled("before_reserve", retryParam.GetRetry()+1)
		return nil, service.TaskErrorWrapperLocal(requestErr, "request_cancelled", http.StatusRequestTimeout)
	}

	// Reserve any submit-time upward billing adjustment before persistence.
	// This keeps insertion failures fully refundable while ensuring settlement
	// after the barrier normally has a zero positive delta. A relayed event
	// stream is billed even when this reserve fails: settlement then charges
	// past the available quota, as it does for any usage above its reservation.
	if relayInfo.Billing != nil {
		stage = "reserve"
		diagnostics.reserve("reserve_start", result.Quota)
		if reserveErr := relayInfo.Billing.Reserve(result.Quota); reserveErr != nil {
			common.SysError(common.LogText("reserve adjusted task billing error: %s", reserveErr.Error()))
			if !c.Writer.Written() {
				taskErr = service.TaskErrorWrapperLocal(errors.New("insufficient quota for adjusted task cost"), string(types.ErrorCodeInsufficientUserQuota), http.StatusForbidden)
				diagnostics.failed("reserve", "insufficient_quota", taskErr, false)
				return nil, taskErr
			}
		} else {
			diagnostics.reserve("reserve_complete", result.Quota)
		}
	}
	if requestErr := c.Request.Context().Err(); requestErr != nil {
		diagnostics.cancelled("before_insert", retryParam.GetRetry()+1)
		return nil, service.TaskErrorWrapperLocal(requestErr, "request_cancelled", http.StatusRequestTimeout)
	}

	stage = "insert"
	task := model.InitTask(result.Platform, relayInfo)
	task.PrivateData.Execution = service.TaskExecutionSnapshotFromContext(c)
	task.PrivateData.UpstreamTaskID = result.UpstreamTaskID
	task.PrivateData.BillingSource = relayInfo.BillingSource
	task.PrivateData.SubscriptionId = relayInfo.SubscriptionId
	task.PrivateData.TokenId = relayInfo.TokenId
	task.PrivateData.NodeName = common.NodeName
	task.PrivateData.BillingContext = &model.TaskBillingContext{
		CompensationID:        relayInfo.PriceData.GroupRatioInfo.CompensationID,
		CompensationExpiresAt: relayInfo.PriceData.GroupRatioInfo.CompensationExpiresAt,
		ModelPrice:            relayInfo.PriceData.ModelPrice,
		GroupRatio:            relayInfo.PriceData.GroupRatioInfo.GroupRatio,
		ModelRatio:            relayInfo.PriceData.ModelRatio,
		OtherRatios:           relayInfo.PriceData.OtherRatios(),
		OriginModelName:       relayInfo.OriginModelName,
		PerCallBilling:        common.StringsContains(constant.TaskPricePatches, relayInfo.OriginModelName) || relayInfo.PriceData.UsePrice,
		TieredSnapshot:        relayInfo.TieredBillingSnapshot,
	}
	task.Quota = result.Quota
	task.Data = result.TaskData
	if len(result.PluginState) > 0 {
		task.PrivateData.PluginState = result.PluginState
	}
	// A request plugin instance that may report the task gets it once, at
	// its final state.
	task.PrivateData.RequestPlugins = requestplugin.TaskReport(c, relayInfo)
	task.Action = relayInfo.Action
	if immediate := result.Immediate; immediate != nil {
		task.Status = model.TaskStatus(immediate.Status)
		task.Progress = immediate.Progress
		if immediate.Status == model.TaskStatusSuccess || immediate.Status == model.TaskStatusFailure {
			task.FinishTime = time.Now().Unix()
		}
		if immediate.Status == model.TaskStatusFailure {
			task.FailReason = immediate.Reason
		}
		if immediate.Url != "" {
			task.PrivateData.ResultURL = immediate.Url
		} else if immediate.Status == model.TaskStatusSuccess {
			task.PrivateData.ResultURL = taskcommon.BuildProxyURL(task.TaskID)
		}
	}
	// The presenter reads the in-memory snapshot. Asynchronous tasks also
	// need it in storage for polling and retrieval.
	var insertOmits []string
	immediateTerminal := result.Immediate != nil && (result.Immediate.Status == model.TaskStatusSuccess || result.Immediate.Status == model.TaskStatusFailure)
	if pluginruntime.DiscardsImmediateResult(c) {
		if immediateTerminal {
			task.PrivateData.ResultDiscarded = true
			insertOmits = append(insertOmits, "data")
		} else if pinned, ok := common.GetContextKeyType[pluginruntime.PinnedRoute](c, pluginruntime.ContextKeyPinnedRoute); ok {
			logger.LogWarn(c, common.LogText("task plugin route %s %s declares retainResult: false but returned an asynchronous result; retaining task %s", pinned.Route.Method, pinned.Route.Path, task.TaskID))
		}
	}
	diagnostics.insertStart(task)
	if insertErr := task.InsertWithContext(c.Request.Context(), insertOmits...); insertErr != nil {
		common.SysError("insert task error: " + insertErr.Error())
		taskErr = service.TaskErrorWrapperLocal(errors.New("failed to persist task"), "task_insert_failed", http.StatusInternalServerError)
		diagnostics.failed("insert", "database_error", taskErr, false)
		// The client of a relayed event stream already holds the vendor's
		// work, so it is settled and logged without a task row.
		if c.Writer.Written() {
			if settleErr := service.SettleBilling(c, relayInfo, result.Quota); settleErr != nil {
				common.SysError(common.LogText("settle task billing error: %s", settleErr.Error()))
				return nil, taskErr
			}
			service.LogTaskConsumption(c, relayInfo, task)
		}
		return nil, taskErr
	}
	durable = true
	requestplugin.TaskCreated(c)
	if immediateTerminal {
		// Reported once settled, whatever the settlement did.
		defer requestplugin.ReportTask(task)
	}
	stage = "settle"
	diagnostics.durable(task)
	diagnostics.settleStart(task, result.Quota)

	if settleErr := service.SettleBilling(c, relayInfo, result.Quota); settleErr != nil {
		common.SysError("settle task billing error: " + settleErr.Error())
		taskErr = service.TaskErrorWrapperLocal(errors.New("failed to settle task billing"), "task_billing_settlement_failed", http.StatusInternalServerError)
		diagnostics.failed("settle", "billing_error", taskErr, true)
		return nil, taskErr
	}
	perfmetrics.RecordImmediateTaskResult(relayInfo, result.Immediate)
	if task.Status != model.TaskStatusFailure {
		service.MarkRequestPolicySuccess(c, nil)
	} else {
		policy.AddEvent(service.PolicyEvent{Decision: service.PolicyDecision{Action: "stop", Reason: "task_failed", Source: "upstream"}})
	}
	service.LogTaskConsumption(c, relayInfo, task)
	diagnostics.complete(task, result.Quota)

	return &taskSubmissionOutcome{Result: result, Task: task, RelayInfo: relayInfo}, nil
}

func presentTaskSubmission(c *gin.Context, outcome *taskSubmissionOutcome) {
	diagnostics := newTaskPluginSubmitDiagnostics(c)
	// A native route that relayed the vendor's event stream has answered.
	if c.Writer.Written() {
		diagnostics.present(outcome.Task, "native_stream")
		return
	}
	otherRatios := outcome.RelayInfo.PriceData.OtherRatios()
	if otherRatios == nil {
		otherRatios = map[string]float64{}
	}
	if ratiosJSON, err := common.Marshal(otherRatios); err == nil {
		c.Header("X-New-Api-Other-Ratios", string(ratiosJSON))
	}
	if pinnedValue, exists := c.Get(pluginruntime.ContextKeyPinnedRoute); exists {
		if pinned, ok := pinnedValue.(pluginruntime.PinnedRoute); ok && pinned.Plugin != nil && pinned.Route.Render != "" {
			view, err := service.BuildTaskPluginView(outcome.Task)
			requestValue, _ := c.Get(pluginruntime.ContextKeyRouteRequest)
			requestContext, _ := requestValue.(pluginruntime.RouteRequestContext)
			if err == nil {
				viewValue, valueErr := taskPluginProtocolJSONValue(view)
				if valueErr == nil {
					if body, callErr := pinned.Plugin.Engine.CallPath(c.Request.Context(), "native", []string{pinned.Route.Render}, requestContext.JSValue(), viewValue); callErr == nil {
						if replyErr := middleware.WriteNativeReply(c, http.StatusOK, body); replyErr == nil {
							diagnostics.present(outcome.Task, "native_presenter")
							return
						} else {
							logger.LogError(c, common.LogText("task plugin native submit presenter failed: %s", replyErr.Error()))
						}
					} else {
						logger.LogError(c, common.LogText("task plugin native submit presenter failed: %s", callErr.Error()))
					}
				} else {
					logger.LogError(c, common.LogText("encode task plugin native submit view failed: %s", valueErr.Error()))
				}
			} else {
				logger.LogError(c, common.LogText("build task plugin native submit view failed: %s", err.Error()))
			}
		}
	}
	if pinnedValue, exists := c.Get(pluginruntime.ContextKeyPinnedEndpoint); exists {
		if pinned, ok := pinnedValue.(pluginruntime.PinnedEndpoint); ok && pinned.Protocol == "openai_video" && pinned.Operation.Name == "create" {
			diagnostics.present(outcome.Task, "openai_video_create")
			c.JSON(http.StatusOK, outcome.Task.ToOpenAIVideo())
			return
		}
	}
	createdAt := outcome.Task.CreatedAt
	if createdAt == 0 {
		createdAt = outcome.Task.SubmitTime
	}
	diagnostics.present(outcome.Task, "host_fallback")
	c.JSON(http.StatusOK, map[string]any{
		"id":         outcome.Task.TaskID,
		"task_id":    outcome.Task.TaskID,
		"status":     "queued",
		"model":      outcome.RelayInfo.OriginModelName,
		"created_at": createdAt,
	})
}

func respondTaskSubmissionError(c *gin.Context, taskErr *taskdto.TaskError) {
	service.RecordRequestPolicyTermination(c, taskSubmissionAPIError(taskErr))
	newTaskPluginSubmitDiagnostics(c).presentError(taskErr)
	// The client of a relayed event stream already has the vendor's events,
	// including any error event; nothing can follow them.
	if c.Writer.Written() {
		return
	}
	if middleware.RespondTaskPluginError(c, taskErr) {
		return
	}
	respondTaskError(c, taskErr)
}

// respondTaskError 统一输出 Task 错误响应（含 429 限流提示改写）。
func respondTaskError(c *gin.Context, taskErr *taskdto.TaskError) {
	public := *taskErr
	public.Message = common.PublicErrorText(taskErr.Message)
	if taskErr.StatusCode == http.StatusTooManyRequests {
		public.Message = i18n.T(c, i18n.MsgRelayGroupUpstreamSaturated)
	}
	c.JSON(public.StatusCode, &public)
}

// taskSubmissionAPIError adapts a task error for the shared relay error paths.
// TaskError.Error is nil for many local rejections, so fall back to the message.
func taskSubmissionAPIError(taskErr *taskdto.TaskError) *types.NewAPIError {
	err := taskErr.Error
	if err == nil {
		err = errors.New(taskErr.Message)
	}
	return types.NewOpenAIError(err, types.ErrorCodeBadResponseStatusCode, taskErr.StatusCode)
}

// decideTaskRetry is the single retry decision for task submissions. The
// reason is recorded in the request policy decision events of the log details.
func decideTaskRetry(c *gin.Context, taskErr *taskdto.TaskError, retryTimes int) service.PolicyDecision {
	stop := service.PolicyDecision{Action: "stop", Source: "system"}
	retry := service.PolicyDecision{Action: "retry", Reason: "retry_status_matched", Source: "system"}
	var transport *types.NewAPIError
	switch {
	case taskErr == nil:
		stop.Reason = "request_completed"
		return stop
	case taskErr.NoRetry:
		stop.Reason = "task_accepted"
		return stop
	case requestplugin.Stopped(taskErr):
		stop.Reason, stop.Source = "local_rejection", "plugin"
		return stop
	case service.ShouldSkipRetryAfterChannelAffinityFailure(c):
		stop.Reason, stop.Source = "strict_session", "session_rule"
		if source := service.RequestPolicy(c).SessionModeSource; source != "" {
			stop.Source = source
		}
		return stop
	case retryTimes <= 0:
		stop.Reason, stop.Source = "attempt_budget_exhausted", "global"
		return stop
	case service.GetChannelConstraints(c).SuppressesRetry():
		stop.Reason, stop.Source = "pinned_channel", "channel_constraint"
		return stop
	case taskErr.LocalError:
		stop.Reason = "local_rejection"
		return stop
	case service.RelayOutputStarted(c) || service.HasResponsesContinuation(c) ||
		(errors.As(taskErr.Error, &transport) && types.IsSkipRetryError(transport)):
		stop.Reason = "non_retryable_error"
		return stop
	case taskErr.StatusCode == http.StatusUnauthorized || taskErr.StatusCode == http.StatusForbidden:
		if operation_setting.ShouldRetryByStatusCode(taskErr.StatusCode) {
			return retry
		}
	case taskErr.StatusCode == http.StatusTooManyRequests, taskErr.StatusCode == 307:
		return retry
	case taskErr.StatusCode/100 == 5:
		// 超时不重试
		if operation_setting.IsAlwaysSkipRetryStatusCode(taskErr.StatusCode) {
			stop.Reason = "system_retry_exclusion"
			return stop
		}
		return retry
	}
	if taskErr.StatusCode/100 == 2 {
		stop.Reason = "system_retry_exclusion"
		return stop
	}
	stop.Reason = "status_not_retryable"
	return stop
}
