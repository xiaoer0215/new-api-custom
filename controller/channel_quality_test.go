package controller

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"github.com/gin-gonic/gin"
	"net/http"
	"net/http/httptest"
	"os"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	taskdto "github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/service"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestQualityRoutingAndSingleResponseReview(t *testing.T) {
	previousTimeout := constant.StreamingTimeout
	constant.StreamingTimeout = 30
	t.Cleanup(func() { constant.StreamingTimeout = previousTimeout })
	db := setupModelListControllerTestDB(t)
	require.NoError(t, db.AutoMigrate(&model.ChannelQualityTask{}, &model.ChannelQualityRun{}, &model.ChannelQualityConfig{}, &model.Log{}))
	withModelRatios(t, map[string]float64{"gpt-4o-mini": 1, "gpt-4o": 1})
	service.InitHttpClient()
	require.NoError(t, db.Create(&model.User{Username: "quality-test", Role: common.RoleRootUser, Group: "default", Status: common.UserStatusEnabled}).Error)
	const source = `<svg xmlns="http://www.w3.org/2000/svg"><circle r="9"/><desc>是否降智：否</desc></svg>`
	// Exchange verdicts over a channel so the mock handler and test stay race-free.
	grades := make(chan string, 4)
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var req dto.GeneralOpenAIRequest
		if err := common.DecodeJson(r.Body, &req); err != nil {
			t.Error(err)
			w.WriteHeader(400)
			return
		}
		assert.Equal(t, "gpt-4o-mini", req.Model)
		assert.Equal(t, true, req.Stream != nil && *req.Stream)
		if !assert.Len(t, req.Messages, 2) {
			w.WriteHeader(400)
			return
		}
		assert.Equal(t, qualityRubric, req.Messages[0].Content)
		assert.Contains(t, qualityRubric, "candy-answer")
		assert.NotContains(t, qualityRubric, "21")
		assert.Equal(t, qualityPrompt, req.Messages[1].Content)
		var grade string
		select {
		case grade = <-grades:
		default:
			t.Error("unexpected extra model call")
			w.WriteHeader(400)
			return
		}
		if grade == "timeout" {
			w.WriteHeader(524)
			_, _ = w.Write([]byte("private upstream details"))
			return
		}
		answer := source
		candy := "21"
		switch grade {
		case "wrong-candy":
			candy, grade = "22", "pass"
		case "missing-candy":
			candy, grade = "", "pass"
		}
		if grade != "missing" {
			scores := map[string]model.QualityCriterion{}
			for _, key := range []string{"wheels", "pedals", "profile", "pouch"} {
				scores[key] = model.QualityCriterion{Grade: "pass", Evidence: "visible in source", Readability: "pass"}
			}
			scores["pedals"] = model.QualityCriterion{Grade: grade, Evidence: "pedal attachment", Readability: "pass"}
			b, err := common.Marshal(scores)
			if err != nil {
				t.Error(err)
				return
			}
			answer = strings.Replace(source, "</svg>", `<metadata id="quality-review"><![CDATA[`+string(b)+`]]></metadata></svg>`, 1)
		}
		if candy != "" {
			answer = strings.Replace(answer, "</svg>", `<metadata id="candy-answer">`+candy+`</metadata></svg>`, 1)
		}
		w.Header().Set("Content-Type", "text/event-stream")
		for _, part := range []string{strings.Repeat(" ", 9000), answer} {
			b, err := common.Marshal(map[string]any{"model": req.Model, "choices": []any{map[string]any{"index": 0, "delta": map[string]string{"content": part}}}})
			if err != nil {
				t.Error(err)
				return
			}
			fmt.Fprintf(w, "data: %s\n\n", b)
			w.(http.Flusher).Flush()
		}
		fmt.Fprint(w, "data: {\"choices\":[{\"index\":0,\"delta\":{},\"finish_reason\":\"stop\"}]}\n\ndata: [DONE]\n\n")
	}))
	defer fake.Close()
	target := model.Channel{Type: constant.ChannelTypeOpenAI, Status: common.ChannelStatusEnabled, Group: "default,secondary", Models: "gpt-4o-mini", Name: "generator", Key: "test", BaseURL: &fake.URL}
	require.NoError(t, db.Create(&target).Error)
	priority := int64(100)
	require.NoError(t, db.Create(&model.Ability{ChannelId: target.Id, Enabled: true, Group: "default", Model: target.Models, Priority: &priority}).Error)
	require.NoError(t, db.Create(&model.Ability{ChannelId: target.Id, Enabled: true, Group: "secondary", Model: target.Models, Priority: &priority}).Error)
	cfg := model.ChannelQualityConfig{Enabled: true, Groups: []string{"default", "secondary"}, BlockGroups: []string{"default"}, Models: []string{target.Models}, Hours: 6}
	// A published channel that belongs to both groups must be tested only once.
	body, err := common.Marshal(cfg)
	require.NoError(t, err)
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	c.Request = httptest.NewRequest(http.MethodPut, "/api/channel/quality/settings", bytes.NewReader(body))
	SaveChannelQualitySettings(c)
	require.Equal(t, 200, recorder.Code, recorder.Body.String())
	stored, err := model.QualityConfig()
	require.NoError(t, err)
	assert.ElementsMatch(t, cfg.Groups, stored.TargetGroups())
	var tasks int64
	require.NoError(t, db.Model(&model.ChannelQualityTask{}).Count(&tasks).Error)
	require.EqualValues(t, 1, tasks)
	t.Cleanup(func() {
		cfg.Enabled = false
		require.NoError(t, model.SaveQualityConfig(cfg))
		require.NoError(t, model.RefreshQualityBlocks())
	})
	for i, tc := range []struct {
		grade, status string
		blocked       bool
	}{{"wrong-candy", "degraded", true}, {"missing-candy", "candy_error", true}, {"pass", "pass", false}, {"marginal", "degraded", true}, {"timeout", "generator_error", true}, {"missing", "self_review_error", true}, {"pass", "pass", false}} {
		if i > 0 {
			require.NoError(t, model.QueueQualityChannel(target.Id))
		}
		grades <- tc.grade
		activeCfg, due, err := model.ClaimQualityTasks(nil, qualityConcurrency)
		require.NoError(t, err)
		require.Len(t, due, 1)
		require.ErrorIs(t, model.QueueQualityChannel(target.Id), model.ErrQualityRunning)
		require.NoError(t, performQualityTask(activeCfg, due[0]))
		require.NoError(t, model.RefreshQualityBlocks())
		var run model.ChannelQualityRun
		require.NoError(t, db.Last(&run).Error)
		require.Equal(t, tc.status, run.Status)
		assert.Equal(t, tc.blocked, model.IsQualityBlocked(target.Id, "default"))
		assert.False(t, model.IsQualityBlocked(target.Id, "secondary"))
		if i == 0 {
			get := func(group string) *model.Channel {
				ch, err := model.GetChannel(group, target.Models, 0, nil)
				require.NoError(t, err)
				return ch
			}
			assert.Nil(t, get("default"))
			require.NotNil(t, get("secondary"))
			t.Run("cached group routing", func(t *testing.T) {
				previous := common.MemoryCacheEnabled
				common.MemoryCacheEnabled = true
				t.Cleanup(func() { common.MemoryCacheEnabled = previous })
				model.InitChannelCache()
				blocked, err := model.GetRandomSatisfiedChannel("default", target.Models, 0, nil)
				require.NoError(t, err)
				assert.Nil(t, blocked)
				open, err := model.GetRandomSatisfiedChannel("secondary", target.Models, 0, nil)
				require.NoError(t, err)
				require.NotNil(t, open)
				assert.Equal(t, target.Id, open.Id)
			})
			pinned, _ := gin.CreateTestContext(httptest.NewRecorder())
			service.GetChannelConstraints(pinned).AddPin(taskdto.ChannelPin{ChannelId: target.Id, Source: taskdto.PinSourceToken})
			_, _, reject := service.SelectChannelForRequest(pinned, target.Models, &service.RetryParam{TokenGroup: "default"})
			require.NotNil(t, reject)
			assert.Equal(t, http.StatusForbidden, reject.StatusCode)
			ch, _, reject := service.SelectChannelForRequest(pinned, target.Models, &service.RetryParam{TokenGroup: "secondary"})
			require.Nil(t, reject)
			require.Equal(t, target.Id, ch.Id)
			// Saving an empty enforcement list restores the route even before a retest.
			observe := cfg
			observe.BlockGroups = []string{}
			require.NoError(t, model.SaveQualityConfig(observe))
			require.NoError(t, model.RefreshQualityBlocks())
			require.NotNil(t, get("default"))
			require.NoError(t, model.SaveQualityConfig(cfg))
			require.NoError(t, model.RefreshQualityBlocks())
			assert.Nil(t, get("default"))
		}
		if tc.grade == "timeout" {
			assert.Equal(t, "HTTP 524", run.FailureReason)
			assert.Empty(t, run.SVG)
			assert.Nil(t, run.Candy)
			continue
		}
		require.NotNil(t, run.Candy)
		switch tc.grade {
		case "wrong-candy":
			assert.Equal(t, model.QualityCandyResult{Status: "fail", Answer: "22"}, *run.Candy)
			assert.Equal(t, 1, qualityReferenceLevel(run))
		case "missing-candy":
			assert.Equal(t, "missing", run.Candy.Status)
		default:
			assert.Equal(t, model.QualityCandyResult{Status: "pass", Answer: "21"}, *run.Candy)
		}
		if tc.grade == "missing" {
			assert.Equal(t, "review_missing_metadata", run.FailureReason)
		}
		assert.Contains(t, run.SVG, "circle")
		if tc.status != "self_review_error" {
			assert.Len(t, run.Criteria, 4)
		}
	}
	require.NoError(t, db.Model(&target).Update("status", common.ChannelStatusManuallyDisabled).Error)
	require.ErrorIs(t, model.QueueQualityChannel(target.Id), model.ErrQualityUnavailable)
	var count int64
	require.NoError(t, db.Model(&model.ChannelQualityRun{}).Where("recorded > ?", time.Now().Add(-48*time.Hour).Unix()).Count(&count).Error)
	assert.EqualValues(t, 7, count)
}

func TestQualityCandyAnswers(t *testing.T) {
	const correct = `<metadata id="candy-answer">21</metadata>`
	for _, tc := range []struct{ metadata, status string }{
		{correct, "pass"},
		{strings.Replace(correct, "21", " 021 ", 1), "pass"},
		{strings.Replace(correct, "21", "20", 1), "fail"},
		{strings.Replace(correct, "21", "121", 1), "fail"},
		{strings.Replace(correct, "21", "20 or 21", 1), "invalid"},
		{strings.Replace(correct, "21", "<g/>21", 1), "invalid"},
		{correct + correct, "invalid"},
		{"<g>" + correct + "</g><title>21</title>", "missing"},
	} {
		call := func(_ context.Context, _ *model.Channel, _ int, _ string, system, prompt string, _ uint) (string, error) {
			assert.Contains(t, system, "candy-answer")
			assert.Equal(t, "custom", prompt)
			return "<svg>" + tc.metadata + "</svg>", nil
		}
		run := evaluateQuality(t.Context(), nil, 0, model.ChannelQualityTask{}, model.ChannelQualityConfig{Prompt: "custom"}, call)
		require.NotNil(t, run.Candy)
		assert.Equal(t, tc.status, run.Candy.Status)
		if tc.status == "fail" {
			assert.Equal(t, "degraded", run.Status)
		} else {
			assert.Equal(t, "self_review_error", run.Status)
		}
	}
}

func TestQualityStreamCompletion(t *testing.T) {
	for _, tc := range []struct {
		name, body, want, reason string
		responses                bool
	}{
		{"role only", `data: {"choices":[{"delta":{"role":"assistant"}}]}`, "", "empty_model_output", false},
		{"reasoning only", `data: {"choices":[{"delta":{"reasoning_content":"thinking"},"finish_reason":"stop"}]}`, "", "reasoning_only_no_output", false},
		{"chat token limit", `data: {"choices":[{"delta":{},"finish_reason":"length"}]}`, "", "output_token_limit", false},
		{"responses token limit", `data: {"type":"response.incomplete","response":{"incomplete_details":{"reason":"max_output_tokens"}}}`, "", "output_token_limit", true},
		{"responses final text without deltas", "data: {\"type\":\"response.output_text.done\",\"text\":\"<svg/>\"}\ndata: {\"type\":\"response.completed\"}", "<svg/>", "", true},
		{"responses final text without completion", `data: {"type":"response.output_text.done","text":"<svg/>"}`, "", "incomplete_stream", true},
		{"interrupted chat", `data: {"choices":[{"delta":{"content":"<svg/>"}}]}`, "", "incomplete_stream", false},
		{"responses deltas", "data: {\"type\":\"response.output_text.delta\",\"delta\":\"<svg/>\"}\n" + "data: {\"type\":\"response.completed\",\"response\":{\"status\":\"completed\"}}", "<svg/>", "", true},
		{"interrupted responses", `data: {"type":"response.incomplete"}`, "", "incomplete_stream", true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got, err := qualityStreamText([]byte(tc.body), tc.responses)
			if tc.reason != "" {
				require.ErrorContains(t, err, tc.reason)
				return
			}
			require.NoError(t, err)
			assert.Equal(t, tc.want, got)
		})
	}
}

func TestQualityReportsTaskDeadlineWhenAdapterDropsCause(t *testing.T) {
	ctx, cancel := context.WithDeadline(t.Context(), time.Now().Add(-time.Second))
	defer cancel()
	call := func(context.Context, *model.Channel, int, string, string, string, uint) (string, error) {
		return "", errors.New("relay request failed")
	}
	run := evaluateQuality(ctx, nil, 0, model.ChannelQualityTask{}, model.ChannelQualityConfig{}, call)
	assert.Equal(t, "generator_error", run.Status)
	assert.Equal(t, "timeout", run.FailureReason)
}

func TestQualityQueueSlowChannelDoesNotBlockOtherChannels(t *testing.T) {
	db := setupModelListControllerTestDB(t)
	require.NoError(t, db.AutoMigrate(&model.ChannelQualityTask{}, &model.ChannelQualityConfig{}))
	cfg := model.ChannelQualityConfig{ID: 1, Enabled: true, Revision: "test"}
	require.NoError(t, db.Create(&cfg).Error)
	for _, id := range []int{1, 2, 3, 4, 5} {
		for _, name := range []string{"first", "second"} {
			require.NoError(t, db.Create(&model.ChannelQualityTask{ChannelID: id, Model: name, Revision: cfg.Revision}).Error)
		}
	}
	_, first, err := model.ClaimQualityTasks(nil, 4)
	require.NoError(t, err)
	require.Len(t, first, 4)
	for i, task := range first {
		assert.Equal(t, i+1, task.ChannelID)
		assert.Equal(t, "first", task.Model)
	}
	// Channel 2 finishes while the other three still have outstanding requests.
	require.NoError(t, model.FinishQualityTask(first[1], nil, time.Now().Add(time.Hour).Unix()))
	_, next, err := model.ClaimQualityTasks(nil, 1)
	require.NoError(t, err)
	require.Len(t, next, 1)
	assert.Equal(t, 2, next[0].ChannelID)
	assert.Equal(t, "second", next[0].Model)
	_, remaining, err := model.ClaimQualityTasks(nil, 4)
	require.NoError(t, err)
	require.Len(t, remaining, 1)
	assert.Equal(t, 5, remaining[0].ChannelID)
}

func TestQualityDraftWithoutJudgeIgnoresBlankModels(t *testing.T) {
	db := setupModelListControllerTestDB(t)
	require.NoError(t, db.AutoMigrate(&model.ChannelQualityConfig{}, &model.ChannelQualityTask{}))
	ch := model.Channel{Name: "draft test", Status: common.ChannelStatusEnabled, Group: "default", Models: "target"}
	require.NoError(t, db.Create(&ch).Error)
	for _, name := range []string{"", "  ", "target"} {
		require.NoError(t, db.Create(&model.Ability{Group: ch.Group, ChannelId: ch.Id, Model: name, Enabled: true}).Error)
	}
	abilities, err := model.QualityAbilities("")
	require.NoError(t, err)
	require.Len(t, abilities, 1)
	assert.Equal(t, "target", abilities[0].Model)

	cfg := model.ChannelQualityConfig{Groups: []string{ch.Group}, Models: []string{"target"}, Hours: 6}
	body, err := common.Marshal(cfg)
	require.NoError(t, err)
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest(http.MethodPut, "/api/channel/quality/settings", bytes.NewReader(body))
	SaveChannelQualitySettings(c)
	require.Equal(t, http.StatusOK, w.Code, w.Body.String())
	saved, err := model.QualityConfig()
	require.NoError(t, err)
	assert.False(t, saved.Enabled)
	assert.Equal(t, cfg.Groups, saved.Groups)
	assert.Equal(t, cfg.Models, saved.Models)
	var tasks int64
	require.NoError(t, db.Model(&model.ChannelQualityTask{}).Count(&tasks).Error)
	assert.Zero(t, tasks)
}

func TestQualityRejectsIncompleteJudgeResult(t *testing.T) {
	for i, raw := range []string{`{"wheels":{"grade":"pass","evidence":"visible"}}`, `{"wheels":{"grade":"pass","evidence":"wheel"},"pedals":{"grade":"pass","evidence":"pedal"},"profile":{"grade":"pass","evidence":"side"},"pouch":{"grade":"pass","evidence":""}}`} {
		t.Run(fmt.Sprint(i), func(t *testing.T) { _, _, err := qualityVerdict(raw); require.Error(t, err) })
	}
}

func TestQualityReviewReportsCriterionAndAcceptsFencedJSON(t *testing.T) {
	const scores = `{"wheels":{"grade":"pass","evidence":"visible"},"pedals":{"grade":" PASS ","evidence":"aligned"},"profile":{"grade":"pass","evidence":"side"},"pouch":{"grade":"pass","evidence":"visible"}}`
	for _, tc := range []struct{ raw, reason string }{
		{"```json\n" + scores + "\n```", ""},
		{strings.Replace(scores, `"pedals"`, `"unknown"`, 1), "review_missing_criterion_pedals"},
		{strings.Replace(scores, " PASS ", "unknown", 1), "review_invalid_grade_pedals"},
		{strings.Replace(scores, "aligned", "", 1), "review_invalid_evidence_pedals"},
		{"{", "review_invalid_json"},
	} {
		status, _, err := readQualityReview(`<svg><metadata id="quality-review"><![CDATA[` + tc.raw + `]]></metadata></svg>`)
		if tc.reason != "" {
			require.EqualError(t, err, tc.reason)
			continue
		}
		require.NoError(t, err)
		assert.Equal(t, "pass", status)
	}
}

func TestQualityReferenceLevels(t *testing.T) {
	for _, tc := range []struct {
		status, wheels, pedals, profile, pouch string
		level                                  int
	}{
		{"pass", "pass", "pass", "pass", "pass", 1},
		{"degraded", "pass", "fail", "pass", "pass", 2},
		{"degraded", "pass", "fail", "fail", "marginal", 3},
		{"degraded", "fail", "fail", "fail", "marginal", 4},
		{"degraded", "pass", "pass", "fail", "pass", 0},
		{"self_review_error", "pass", "pass", "pass", "pass", 0},
	} {
		run := model.ChannelQualityRun{Status: tc.status, Criteria: map[string]model.QualityCriterion{
			"wheels": {Grade: tc.wheels}, "pedals": {Grade: tc.pedals}, "profile": {Grade: tc.profile}, "pouch": {Grade: tc.pouch},
		}}
		assert.Equal(t, tc.level, qualityReferenceLevel(run))
	}
}

func TestQualityDispatchScoresUseLatestValidCurrentRevisionPerConfiguredRoute(t *testing.T) {
	db := setupModelListControllerTestDB(t)
	require.NoError(t, db.AutoMigrate(&model.ChannelQualityConfig{}, &model.ChannelQualityRun{}))
	config := model.ChannelQualityConfig{
		ID:       1,
		Enabled:  true,
		Groups:   []string{"default", "vip"},
		Models:   []string{"gpt-4o"},
		Revision: "active-revision",
	}
	require.NoError(t, db.Create(&config).Error)
	require.NoError(t, db.Create(&model.Ability{ChannelId: 1, Group: "default", Model: "gpt-4o", Enabled: true}).Error)
	require.NoError(t, db.Create(&model.Ability{ChannelId: 2, Group: "vip", Model: "gpt-4o", Enabled: true}).Error)
	criteria := func(grade string) map[string]model.QualityCriterion {
		return map[string]model.QualityCriterion{
			"wheels": {Grade: grade}, "pedals": {Grade: "pass"}, "profile": {Grade: "pass"}, "pouch": {Grade: "pass"},
		}
	}
	now := time.Now().Unix()
	for _, run := range []model.ChannelQualityRun{
		{ChannelID: 1, Model: "gpt-4o", Recorded: now - 30, Status: "pass", Revision: "active-revision", Candy: &model.QualityCandyResult{Status: "pass"}, Criteria: criteria("pass")},
		{ChannelID: 1, Model: "gpt-4o", Recorded: now - 10, Status: "generator_error", Revision: "active-revision"},
		{ChannelID: 2, Model: "gpt-4o", Recorded: now - 5, Status: "degraded", Revision: "active-revision", Candy: &model.QualityCandyResult{Status: "pass"}, Criteria: criteria("marginal")},
		{ChannelID: 2, Model: "gpt-4o", Recorded: now - 1, Status: "pass", Revision: "old-revision", Candy: &model.QualityCandyResult{Status: "pass"}, Criteria: criteria("pass")},
	} {
		require.NoError(t, db.Create(&run).Error)
	}

	scores, err := model.QualityDispatchScores()
	require.NoError(t, err)
	assert.NotContains(t, scores, "1\x00gpt-4o\x00default", "a recent failed review must not fall back to an older score")
	assert.InDelta(t, .875, scores["2\x00gpt-4o\x00vip"], .0001)
}

func TestQualityPedalVerdictFromGeneratedAnimation(t *testing.T) {
	for _, tc := range []struct{ file, status, grade string }{
		{"pedals-aligned.svg", "pass", "pass"},
		{"pedals-detached.svg", "degraded", "fail"},
	} {
		t.Run(tc.file, func(t *testing.T) {
			source, err := os.ReadFile("testdata/quality/" + tc.file)
			require.NoError(t, err)
			// Reuse the original geometry and simulate the current assessment format.
			source = bytes.Replace(source, []byte("</svg>"), []byte(`<metadata id="candy-answer">21</metadata></svg>`), 1)
			for _, key := range []string{"pedals", "pouch"} {
				part := regexp.MustCompile(`("` + key + `"\s*:\s*\{)`)
				source = part.ReplaceAll(source, []byte(`${1}"readability":"pass",`))
			}
			call := func(context.Context, *model.Channel, int, string, string, string, uint) (string, error) {
				return string(source), nil
			}
			run := evaluateQuality(t.Context(), nil, 0, model.ChannelQualityTask{}, model.ChannelQualityConfig{}, call)
			require.Equal(t, tc.status, run.Status, run.FailureReason)
			assert.Equal(t, tc.grade, run.Criteria["pedals"].Grade)
			assert.Contains(t, run.Criteria["pedals"].Evidence, "源码复核")
			if tc.grade == "pass" {
				original := source
				for _, key := range []string{"pedals", "pouch"} {
					for _, visual := range []string{"marginal", "fail"} {
						part := regexp.MustCompile(`("` + key + `"\s*:\s*\{"readability":")pass`)
						source = part.ReplaceAll(original, []byte("${1}"+visual))
						run = evaluateQuality(t.Context(), nil, 0, model.ChannelQualityTask{}, model.ChannelQualityConfig{}, call)
						require.Equal(t, "degraded", run.Status)
						assert.Equal(t, visual, run.Criteria[key].Grade)
					}
				}
				source = bytes.Replace(original, []byte(`"readability":"pass",`), nil, 1)
				run = evaluateQuality(t.Context(), nil, 0, model.ChannelQualityTask{}, model.ChannelQualityConfig{}, call)
				assert.Equal(t, "self_review_error", run.Status)
				source = original
				source = bytes.Replace(source, []byte(`"grade": "pass"`), []byte(`"grade": "fail"`), 1)
				run = evaluateQuality(t.Context(), nil, 0, model.ChannelQualityTask{}, model.ChannelQualityConfig{}, call)
				assert.Equal(t, "degraded", run.Status)
				assert.Equal(t, "fail", run.Criteria["wheels"].Grade)
				assert.Equal(t, "pass", run.Criteria["pedals"].Grade)
			}
		})
	}
}
