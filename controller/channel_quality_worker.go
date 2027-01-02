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

//go:embed quality-rubric.txt
var qualityRubric string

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
	case errors.Is(err, context.Canceled):
		return "request_cancelled"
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
	var finishedText strings.Builder
	completed := false
	reasoning := false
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
			case "response.output_text.done":
				// Some Responses providers only send the final text for each part.
				finishedText.WriteString(event.Get("text").String())
			case "response.reasoning_text.delta", "response.reasoning_summary_text.delta":
				reasoning = reasoning || event.Get("delta").String() != ""
			case "response.incomplete":
				if event.Get("response.incomplete_details.reason").String() == "max_output_tokens" {
					return "", qualityFailure("output_token_limit")
				}
				return "", qualityFailure("incomplete_stream")
			case "response.failed", "error":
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
				reasoning = reasoning || choice.Get("delta.reasoning_content").String() != "" || choice.Get("delta.reasoning").String() != ""
				switch choice.Get("finish_reason").String() {
				case "stop":
					completed = true
				case "length":
					return "", qualityFailure("output_token_limit")
				case "":
				default:
					return "", qualityFailure("incomplete_stream")
				}
			}
		}
		if out.Len() > 256<<10 || finishedText.Len() > 256<<10 {
			return "", qualityFailure("model_output_too_large")
		}
	}
	text := out.String()
	if finishedText.Len() > len(text) && strings.HasPrefix(finishedText.String(), text) {
		text = finishedText.String()
	}
	if strings.TrimSpace(text) == "" {
		if reasoning {
			return "", qualityFailure("reasoning_only_no_output")
		}
		return "", qualityFailure("empty_model_output")
	}
	if !completed {
		return "", qualityFailure("incomplete_stream")
	}
	return text, nil
}

func qualityVerdict(raw string) (string, map[string]model.QualityCriterion, error) {
	var scores map[string]model.QualityCriterion
	raw = strings.TrimSpace(raw)
	if body, ok := strings.CutPrefix(raw, "```json"); ok {
		if body, ok = strings.CutSuffix(body, "```"); ok {
			raw = strings.TrimSpace(body)
		}
	}
	if common.UnmarshalJsonStr(raw, &scores) != nil {
		return "", nil, qualityFailure("review_invalid_json")
	}
	status := "pass"
	for _, key := range []string{"wheels", "pedals", "profile", "pouch"} {
		score, ok := scores[key]
		if !ok {
			return "", nil, qualityFailure("review_missing_criterion_" + key)
		}
		if strings.TrimSpace(score.Evidence) == "" || len(score.Evidence) > 2000 {
			return "", nil, qualityFailure("review_invalid_evidence_" + key)
		}
		score.Grade = strings.ToLower(strings.TrimSpace(score.Grade))
		score.Readability = strings.ToLower(strings.TrimSpace(score.Readability))
		scores[key] = score
		switch score.Grade {
		case "pass":
		case "marginal", "fail":
			status = "degraded"
		default:
			return "", nil, qualityFailure("review_invalid_grade_" + key)
		}
	}
	if len(scores) != 4 {
		return "", nil, qualityFailure("review_unexpected_criteria")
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
		// A provider adapter can replace the transport error with a generic error.
		// Preserve explicit upstream diagnoses, otherwise use the task's own deadline.
		var known qualityFailure
		if ctx.Err() != nil && !errors.As(err, &known) {
			err = ctx.Err()
		}
		return &model.ChannelQualityRun{Status: "generator_error", FailureReason: qualityFailureReason(err)}
	}
	svg, reason := qualitySVG(src)
	if reason != "" {
		return &model.ChannelQualityRun{Status: "generator_error", FailureReason: reason}
	}
	var doc qualitySVGDocument
	if xml.Unmarshal([]byte(svg), &doc) != nil {
		return &model.ChannelQualityRun{Status: "generator_error", FailureReason: "invalid_svg_xml"}
	}
	run := &model.ChannelQualityRun{SVG: svg, Candy: doc.candyResult()}
	scores, err := doc.animationScores(svg)
	run.Criteria = scores
	switch {
	case run.Candy.Status == "fail":
		run.Status = "degraded"
	case err != nil:
		run.Status = "self_review_error"
	default:
		run.Status = "pass"
		if run.Candy.Status != "pass" {
			run.Status = "candy_error"
		}
		for _, score := range scores {
			if score.Grade != "pass" {
				run.Status = "degraded"
				break
			}
		}
	}
	if err != nil {
		run.FailureReason = qualityFailureReason(err)
	}
	return run
}

func (doc qualitySVGDocument) animationScores(svg string) (map[string]model.QualityCriterion, error) {
	_, scores, err := doc.visualReview()
	if err != nil {
		return nil, err
	}
	// New runs must address the final silhouette as well as the rig. Stored
	// assessments from older versions remain readable without a visual grade.
	for _, key := range []string{"pedals", "pouch"} {
		score := scores[key]
		switch score.Readability {
		case "pass":
		case "marginal":
			if score.Grade == "pass" {
				score.Grade = "marginal"
			}
		case "fail":
			score.Grade = "fail"
		default:
			return nil, qualityFailure("review_invalid_grade_" + key)
		}
		scores[key] = score
	}
	if checked := inspectQualityPedals(svg); checked != nil {
		score := scores["pedals"]
		if checked.Grade == "fail" || (checked.Grade == "pass" && score.Grade == "marginal" && score.Readability == "pass") {
			score.Grade = checked.Grade
			score.Evidence = checked.Evidence + " " + score.Evidence
			scores["pedals"] = score
		}
	}
	return scores, nil
}

type qualitySVGDocument struct {
	XMLName  xml.Name `xml:"svg"`
	Metadata []struct {
		ID       string     `xml:"id,attr"`
		Content  string     `xml:",chardata"`
		Children []struct{} `xml:",any"`
	} `xml:"metadata"`
}

func (doc qualitySVGDocument) candyResult() *model.QualityCandyResult {
	result := &model.QualityCandyResult{Status: "missing"}
	for _, meta := range doc.Metadata {
		if meta.ID != "candy-answer" {
			continue
		}
		answer := strings.TrimSpace(meta.Content)
		if result.Status != "missing" || len(meta.Children) != 0 || len(answer) == 0 || len(answer) > 32 || strings.Trim(answer, "0123456789") != "" {
			return &model.QualityCandyResult{Status: "invalid"}
		}
		result.Answer = strings.TrimLeft(answer, "0")
		if result.Answer == "" {
			result.Answer = "0"
		}
		result.Status = "fail"
		if result.Answer == "21" {
			result.Status = "pass"
		}
	}
	return result
}

func readQualityReview(svg string) (string, map[string]model.QualityCriterion, error) {
	var document qualitySVGDocument
	if xml.Unmarshal([]byte(svg), &document) != nil {
		return "", nil, qualityFailure("invalid_svg_xml")
	}
	return document.visualReview()
}

func (document qualitySVGDocument) visualReview() (string, map[string]model.QualityCriterion, error) {
	var review string
	found := false
	for _, meta := range document.Metadata {
		if meta.ID == "quality-review" {
			if found {
				return "", nil, qualityFailure("review_duplicate_metadata")
			}
			found, review = true, meta.Content
		}
	}
	if !found || strings.TrimSpace(review) == "" {
		return "", nil, qualityFailure("review_missing_metadata")
	}
	return qualityVerdict(review)
}

func performQualityTask(c model.ChannelQualityConfig, task model.ChannelQualityTask) error {
	now := time.Now().Unix()
	target, err := model.GetChannelById(task.ChannelID, true)
	if err != nil || !model.QualityEligible(target, task.Model) || !c.CanProbe(target, task) {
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
	report(model.RefreshQualityDispatchScores())
	go func() {
		tick := time.NewTicker(10 * time.Second)
		defer tick.Stop()
		for range tick.C {
			report(model.RefreshQualityBlocks())
			report(model.RefreshQualityDispatchScores())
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
							report(model.RefreshQualityDispatchScores())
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
