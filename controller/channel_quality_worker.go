package controller

import (
	"context"
	_ "embed"
	"encoding/xml"
	"errors"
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

const qualityRubric = `只返回一个可作为图片展示的完整 SVG，使用 SVG 原生动画或内联 CSS，禁止脚本、外部资源和 HTML 包装。完成图形后，按实际源码自评所有动作和切换：wheels 两轮完整且可辨轮圈、轮毂与辐条；pedals 蹼足与同轴反相踏板始终对齐、膝盖自然弯折；profile 鸟和车保持统一侧视方向并共同翻转；pouch 长上喙及下垂的喉囊在特技中清晰。每项必须返回 grade（pass 完全满足、marginal 部分满足、fail 未满足）及 evidence（具体中文源码依据或缺陷）。在根 svg 的末尾、闭合标签前，写入一个 <metadata id="quality-review"><![CDATA[四项评分的 JSON 对象]]></metadata>。JSON 顶层键恰为 wheels、pedals、profile、pouch。`

var qualityWake = make(chan struct{}, 1)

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
	var request dto.Request = &dto.GeneralOpenAIRequest{Model: name, Messages: messages, MaxCompletionTokens: &limit}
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
		request = &dto.OpenAIResponsesRequest{Model: name, Input: userInput, Instructions: instruction, MaxOutputTokens: &limit}
	}
	r := testChannel(ctx, ch, uid, name, string(endpoint), false, false, request)
	if r.localErr != nil {
		return "", r.localErr
	}
	if r.newAPIError != nil {
		return "", r.newAPIError
	}
	body := string(r.qualityResponse)
	out := gjson.Get(body, "choices.0.message.content").String()
	if endpoint == constant.EndpointTypeOpenAIResponse {
		var parts []string
		for _, item := range gjson.Get(body, "output").Array() {
			for _, p := range item.Get("content").Array() {
				if p.Get("type").String() == "output_text" {
					parts = append(parts, p.Get("text").String())
				}
			}
		}
		out = strings.Join(parts, "")
	}
	if strings.TrimSpace(out) == "" || len(out) > 256<<10 {
		return "", errors.New("unusable quality response")
	}
	return out, nil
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
func qualitySVG(source string) string {
	tokens := html.NewTokenizer(strings.NewReader(source))
	var svg strings.Builder
	depth := 0
	for {
		tt := tokens.Next()
		if tt == html.ErrorToken {
			return ""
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
			return ""
		}
		svg.WriteString(raw)
		if name == "svg" && (closing || tt == html.SelfClosingTagToken) {
			depth--
			if depth == 0 {
				return svg.String()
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
		return &model.ChannelQualityRun{Status: "generator_error"}
	}
	run := &model.ChannelQualityRun{SVG: qualitySVG(src), Status: "self_review_error"}
	var document struct {
		XMLName  xml.Name `xml:"svg"`
		Metadata []struct {
			ID      string `xml:"id,attr"`
			Content string `xml:",chardata"`
		} `xml:"metadata"`
	}
	if run.SVG == "" || xml.Unmarshal([]byte(run.SVG), &document) != nil {
		return &model.ChannelQualityRun{Status: "generator_error"}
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
		run.Status, run.Criteria = status, scores
	}
	return run
}

func performQualityTask(c model.ChannelQualityConfig, task model.ChannelQualityTask) error {
	now := time.Now().Unix()
	task.Lease = now + 360
	claim := model.DB.Model(&task).Where("revision = ? AND lease <= ? AND next_due <= ?", c.Revision, now, now).Update("lease", task.Lease)
	if claim.Error != nil || claim.RowsAffected == 0 {
		return claim.Error
	}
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
	run := evaluateQuality(ctx, target, uid, task, c, qualityCompletion)
	target, err = model.GetChannelById(task.ChannelID, false)
	if err != nil || !model.QualityEligible(target, task.Model) || !c.MatchesGroup(target) {
		return model.FinishQualityTask(task, nil, now+60)
	}
	next := time.Now().Add(time.Duration(c.Hours * float64(time.Hour))).Unix()
	return model.FinishQualityTask(task, run, next)
}

func runQualityQueue() error {
	if err := model.DiscoverQualityTasks(); err != nil {
		return err
	}
	c, err := model.QualityConfig()
	if err != nil || !c.Enabled {
		return err
	}
	var due []model.ChannelQualityTask
	now := time.Now().Unix()
	if err = model.DB.Where("revision = ? AND next_due <= ? AND lease <= ?", c.Revision, now, now).Order("next_due, id").Limit(16).Find(&due).Error; err != nil {
		return err
	}
	for _, task := range due {
		if err = performQualityTask(c, task); err != nil {
			return err
		}
		if err = model.RefreshQualityBlocks(); err != nil {
			return err
		}
	}
	if len(due) == 16 {
		WakeQualityWorker()
	}
	return nil
}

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
		for {
			report(runQualityQueue())
			select {
			case <-qualityWake:
			case <-tick.C:
			}
		}
	}()
}
