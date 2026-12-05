package controller

import (
	"context"
	_ "embed"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"net"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/tidwall/gjson"
	"golang.org/x/net/html"
)

//go:embed quality-prompt.txt
var qualityPrompt string

const qualityRubric = `只返回一个可作为图片展示的完整 SVG，使用 SVG 原生动画或内联 CSS，禁止脚本、外部资源和 HTML 包装。完成图形后，按实际源码自评所有动作和切换：wheels 两轮完整且可辨轮圈、轮毂与辐条；pedals 蹼足与同轴反相踏板始终对齐、膝盖自然弯折；profile 鸟和车保持统一侧视方向并共同翻转；pouch 长上喙及下垂的喉囊在特技中清晰。脚踏项按可见动作判定。脚和对应踏板同步、两侧绕同轴相差半圈、膝盖连续自然弯折且翻转仍对齐时，评 pass。允许关键帧近似圆轨迹和轻微腿段长度变化。评 marginal 或 fail 时须指出具体动作中可见的缺陷，例如脱踏、同相踩踏或膝盖明显跳动。为近腿、远腿、近脚踏组、远脚踏组分别标明 data-quality-part="near-leg"、"far-leg"、"near-foot"、"far-foot"。复核时检查髋点是否脱离身体，并检查实际变换后的两轮和喙在空翻中是否越出 viewBox。每项必须返回 grade（pass 完全满足、marginal 部分满足、fail 未满足）及 evidence（具体中文源码依据或缺陷）。在根 svg 的末尾、闭合标签前，写入一个 <metadata id="quality-review"><![CDATA[四项评分的 JSON 对象]]></metadata>。JSON 顶层键恰为 wheels、pedals、profile、pouch。`

var qualityWake = make(chan struct{}, 1)

type qualityFailure string

func (failure qualityFailure) Error() string { return string(failure) }

// Only store diagnostic categories and HTTP status codes. Provider errors can
// contain credentials, URLs, or excerpts of the request.
func qualityFailureReason(err error) string {
	var known qualityFailure
	var transport net.Error
	switch {
	case errors.As(err, &known):
		return string(known)
	case errors.Is(err, context.DeadlineExceeded) || (errors.As(err, &transport) && transport.Timeout()):
		return "timeout"
	case errors.Is(err, io.ErrUnexpectedEOF) || errors.Is(err, io.EOF) || strings.Contains(err.Error(), "unexpected EOF"):
		return "unexpected EOF"
	case errors.As(err, &transport):
		return "transport_error"
	default:
		return "request_failed"
	}
}

func WakeQualityWorker() {
	select {
	case qualityWake <- struct{}{}:
	default:
	}
}

func qualityCompletion(ctx context.Context, ch *model.Channel, uid int, name, system, input string, limit uint) (string, error) {
	messages := []dto.Message{}
	if system != "" {
		messages = append(messages, dto.Message{Role: "system", Content: system})
	}
	messages = append(messages, dto.Message{Role: "user", Content: input})
	endpoint := constant.EndpointTypeOpenAI
	stream := true
	var request dto.Request = &dto.GeneralOpenAIRequest{Model: name, Messages: messages, MaxCompletionTokens: &limit, Stream: &stream}
	if ch.Type == constant.ChannelTypeCodex || strings.Contains(strings.ToLower(name), "codex") {
		endpoint = constant.EndpointTypeOpenAIResponse
		userInput, err := common.Marshal([]dto.Message{{Role: "user", Content: input}})
		if err != nil {
			return "", err
		}
		instruction, err := common.Marshal(system)
		if err != nil {
			return "", err
		}
		request = &dto.OpenAIResponsesRequest{Model: name, Input: userInput, Instructions: instruction, MaxOutputTokens: &limit, Stream: &stream}
	}
	r := testChannel(ctx, ch, uid, name, string(endpoint), true, false, request)
	if r.upstreamStatus != 0 {
		reason := fmt.Sprintf("HTTP %d", r.upstreamStatus)
		message := strings.ToLower(r.localErr.Error())
		if strings.Contains(message, "insufficient_balance") || strings.Contains(message, "insufficient account balance") {
			reason += " / insufficient_balance"
		}
		return "", qualityFailure(reason)
	}
	if r.localErr != nil {
		return "", r.localErr
	}
	if r.newAPIError != nil {
		return "", r.newAPIError
	}
	return qualityStreamText(r.qualityResponse, endpoint == constant.EndpointTypeOpenAIResponse)
}

func qualityStreamText(body []byte, responses bool) (string, error) {
	var out strings.Builder
	completed := false
	for line := range strings.SplitSeq(string(body), "\n") {
		payload, ok := strings.CutPrefix(strings.TrimSpace(line), "data:")
		payload = strings.TrimSpace(payload)
		if !ok || payload == "" || payload == "[DONE]" {
			continue
		}
		if !gjson.Valid(payload) {
			return "", qualityFailure("invalid_stream_event")
		}
		event := gjson.Parse(payload)
		if event.Get("error").Exists() {
			return "", qualityFailure("upstream_stream_error")
		}
		if responses {
			switch event.Get("type").String() {
			case "response.output_text.delta":
				out.WriteString(event.Get("delta").String())
			case "response.failed", "response.incomplete", "error":
				return "", qualityFailure("incomplete_stream")
			case "response.completed", "response.done":
				status := event.Get("response.status").String()
				if status != "" && status != "completed" {
					return "", qualityFailure("incomplete_stream")
				}
				completed = true
				if out.Len() == 0 {
					for _, item := range event.Get("response.output").Array() {
						for _, part := range item.Get("content").Array() {
							if part.Get("type").String() == "output_text" {
								out.WriteString(part.Get("text").String())
							}
						}
					}
				}
			}
		} else {
			for _, choice := range event.Get("choices").Array() {
				if choice.Get("index").Int() != 0 {
					continue
				}
				out.WriteString(choice.Get("delta.content").String())
				switch choice.Get("finish_reason").String() {
				case "stop":
					completed = true
				case "":
				default:
					return "", qualityFailure("incomplete_stream")
				}
			}
		}
		if out.Len() > 256<<10 {
			return "", qualityFailure("model_output_too_large")
		}
	}
	if strings.TrimSpace(out.String()) == "" {
		return "", qualityFailure("empty_model_output")
	}
	if !completed {
		return "", qualityFailure("incomplete_stream")
	}
	return out.String(), nil
}

func qualityVerdict(raw string) (string, map[string]model.QualityCriterion, error) {
	var scores map[string]model.QualityCriterion
	if common.UnmarshalJsonStr(strings.TrimSpace(raw), &scores) != nil || len(scores) != 4 {
		return "", nil, errors.New("invalid quality evaluation")
	}
	status := "pass"
	for _, key := range []string{"wheels", "pedals", "profile", "pouch"} {
		score := scores[key]
		if strings.TrimSpace(score.Evidence) == "" || len(score.Evidence) > 2000 {
			return "", nil, errors.New("missing quality evidence")
		}
		switch score.Grade {
		case "pass":
		case "marginal", "fail":
			status = "degraded"
		default:
			return "", nil, errors.New("invalid quality grade")
		}
	}
	return status, scores, nil
}

// The browser renders the extracted SVG in image mode; generated HTML and JS never run.
func qualitySVG(source string) (string, string) {
	tokens := html.NewTokenizer(strings.NewReader(source))
	var svg strings.Builder
	depth := 0
	for {
		tt := tokens.Next()
		if tt == html.ErrorToken {
			return "", "missing_or_incomplete_svg"
		}
		raw := string(tokens.Raw())
		opening := tt == html.StartTagToken || tt == html.SelfClosingTagToken
		closing := tt == html.EndTagToken
		name := ""
		if opening || closing {
			b, _ := tokens.TagName()
			name = string(b)
		}
		if name == "svg" && opening {
			depth++
		}
		if depth == 0 {
			continue
		}
		if svg.Len()+len(raw) > 60000 {
			return "", "svg_exceeds_60000_bytes"
		}
		svg.WriteString(raw)
		if name == "svg" && (closing || tt == html.SelfClosingTagToken) {
			depth--
			if depth == 0 {
				return svg.String(), ""
			}
		}
	}
}

type qualityCaller func(context.Context, *model.Channel, int, string, string, string, uint) (string, error)

func evaluateQuality(ctx context.Context, target *model.Channel, uid int, task model.ChannelQualityTask, c model.ChannelQualityConfig, call qualityCaller) *model.ChannelQualityRun {
	prompt := c.Prompt
	if strings.TrimSpace(prompt) == "" {
		prompt = qualityPrompt
	}
	src, err := call(ctx, target, uid, task.Model, qualityRubric, prompt, 12000)
	if err != nil {
		return &model.ChannelQualityRun{Status: "generator_error", FailureReason: qualityFailureReason(err)}
	}
	svg, reason := qualitySVG(src)
	if reason != "" {
		return &model.ChannelQualityRun{Status: "generator_error", FailureReason: reason}
	}
	run := &model.ChannelQualityRun{SVG: svg, Status: "self_review_error"}
	var document struct {
		XMLName  xml.Name `xml:"svg"`
		Metadata []struct {
			ID      string `xml:"id,attr"`
			Content string `xml:",chardata"`
		} `xml:"metadata"`
	}
	if xml.Unmarshal([]byte(run.SVG), &document) != nil {
		return &model.ChannelQualityRun{Status: "generator_error", FailureReason: "invalid_svg_xml"}
	}
	var review string
	found := false
	for _, meta := range document.Metadata {
		if meta.ID == "quality-review" {
			if found {
				return run
			}
			found, review = true, meta.Content
		}
	}
	status, scores, err := qualityVerdict(review)
	if err == nil {
		if checked := inspectQualityPedals(svg); checked != nil {
			original := scores["pedals"].Grade
			if checked.Grade == "fail" || (checked.Grade == "pass" && original == "marginal") {
				scores["pedals"] = *checked
				status = "pass"
				for _, score := range scores {
					if score.Grade != "pass" {
						status = "degraded"
						break
					}
				}
			}
		}
		run.Status, run.Criteria = status, scores
	}
	return run
}

func performQualityTask(c model.ChannelQualityConfig, task model.ChannelQualityTask) error {
	now := time.Now().Unix()
	target, err := model.GetChannelById(task.ChannelID, true)
	if err != nil || !model.QualityEligible(target, task.Model) || !c.MatchesGroup(target) || (model.IsQualityBlocked(task.ChannelID) && !task.Blocked) {
		return model.FinishQualityTask(task, nil, now+60)
	}
	uid, err := resolveChannelTestUserID(nil)
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
	defer cancel()
	started := time.Now()
	run := evaluateQuality(ctx, target, uid, task, c, qualityCompletion)
	run.DurationMS = time.Since(started).Milliseconds()
	target, err = model.GetChannelById(task.ChannelID, false)
	if err != nil || !model.QualityEligible(target, task.Model) || !c.MatchesGroup(target) {
		return model.FinishQualityTask(task, nil, now+60)
	}
	next := time.Now().Add(time.Duration(c.Hours * float64(time.Hour))).Unix()
	return model.FinishQualityTask(task, run, next)
}

const qualityConcurrency = 4

func StartQualityTests() {
	report := func(err error) {
		if err != nil {
			common.SysError("channel quality: " + err.Error())
		}
	}
	report(model.RefreshQualityBlocks())
	go func() {
		tick := time.NewTicker(10 * time.Second)
		defer tick.Stop()
		for range tick.C {
			report(model.RefreshQualityBlocks())
		}
	}()
	if !common.IsMasterNode {
		return
	}
	go func() {
		tick := time.NewTicker(time.Minute)
		defer tick.Stop()
		for {
			report(model.DB.Where("recorded <= ?", time.Now().Add(-48*time.Hour).Unix()).Delete(&model.ChannelQualityRun{}).Error)
			<-tick.C
		}
	}()
	go func() {
		tick := time.NewTicker(20 * time.Second)
		defer tick.Stop()
		active := make(map[int]bool)
		done := make(chan int, qualityConcurrency)
		discover := true
		for {
			if discover {
				report(model.DiscoverQualityTasks())
			}
			if len(active) < qualityConcurrency {
				var ids []int
				for id := range active {
					ids = append(ids, id)
				}
				cfg, due, err := model.ClaimQualityTasks(ids, qualityConcurrency-len(active))
				report(err)
				if err == nil {
					for _, task := range due {
						active[task.ChannelID] = true
						go func() {
							report(performQualityTask(cfg, task))
							report(model.RefreshQualityBlocks())
							done <- task.ChannelID
						}()
					}
				}
			}
			discover = true
			select {
			case id := <-done:
				delete(active, id)
				discover = false
			case <-qualityWake:
			case <-tick.C:
			}
		}
	}()
}
