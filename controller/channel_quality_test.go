package controller

import (
	"bytes"
	"context"
	"fmt"
	"github.com/gin-gonic/gin"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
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
		if grade != "missing" {
			scores := map[string]model.QualityCriterion{}
			for _, key := range []string{"wheels", "pedals", "profile", "pouch"} {
				scores[key] = model.QualityCriterion{Grade: "pass", Evidence: "visible in source"}
			}
			scores["pedals"] = model.QualityCriterion{Grade: grade, Evidence: "pedal attachment"}
			b, err := common.Marshal(scores)
			if err != nil {
				t.Error(err)
				return
			}
			answer = strings.Replace(source, "</svg>", `<metadata id="quality-review"><![CDATA[`+string(b)+`]]></metadata></svg>`, 1)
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
	require.NoError(t, db.Create(&model.Ability{ChannelId: target.Id, Enabled: true, Group: "default", Model: target.Models}).Error)
	require.NoError(t, db.Create(&model.Ability{ChannelId: target.Id, Enabled: true, Group: "secondary", Model: target.Models}).Error)
	cfg := model.ChannelQualityConfig{Enabled: true, Groups: []string{"default", "secondary"}, Models: []string{target.Models}, Hours: 6}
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
	}{{"marginal", "degraded", true}, {"timeout", "generator_error", true}, {"missing", "self_review_error", true}, {"pass", "pass", false}} {
		if i > 0 {
			require.NoError(t, model.QueueQualityChannel(target.Id))
		}
		grades <- tc.grade
		activeCfg, due, err := model.ClaimQualityTasks(nil, qualityConcurrency)
		require.NoError(t, err)
		require.Len(t, due, 1)
		require.NoError(t, performQualityTask(activeCfg, due[0]))
		require.NoError(t, model.RefreshQualityBlocks())
		var run model.ChannelQualityRun
		require.NoError(t, db.Last(&run).Error)
		require.Equal(t, tc.status, run.Status)
		assert.Equal(t, tc.blocked, model.IsQualityBlocked(target.Id))
		if tc.grade == "timeout" {
			assert.Equal(t, "HTTP 524", run.FailureReason)
			assert.Empty(t, run.SVG)
			continue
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
	assert.EqualValues(t, 4, count)
}

func TestQualityStreamCompletion(t *testing.T) {
	for _, tc := range []struct {
		name, body, want, reason string
		responses                bool
	}{
		{"role only", `data: {"choices":[{"delta":{"role":"assistant"}}]}`, "", "empty_model_output", false},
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

func TestQualityPedalVerdictFromGeneratedAnimation(t *testing.T) {
	for _, tc := range []struct{ file, status, grade string }{
		{"pedals-aligned.svg", "pass", "pass"},
		{"pedals-detached.svg", "degraded", "fail"},
	} {
		t.Run(tc.file, func(t *testing.T) {
			source, err := os.ReadFile("testdata/quality/" + tc.file)
			require.NoError(t, err)
			call := func(context.Context, *model.Channel, int, string, string, string, uint) (string, error) {
				return string(source), nil
			}
			run := evaluateQuality(t.Context(), nil, 0, model.ChannelQualityTask{}, model.ChannelQualityConfig{}, call)
			require.Equal(t, tc.status, run.Status, run.FailureReason)
			assert.Equal(t, tc.grade, run.Criteria["pedals"].Grade)
			assert.Contains(t, run.Criteria["pedals"].Evidence, "源码复核")
			if tc.grade == "pass" {
				source = bytes.Replace(source, []byte(`"grade": "pass"`), []byte(`"grade": "fail"`), 1)
				run = evaluateQuality(t.Context(), nil, 0, model.ChannelQualityTask{}, model.ChannelQualityConfig{}, call)
				assert.Equal(t, "degraded", run.Status)
				assert.Equal(t, "fail", run.Criteria["wheels"].Grade)
				assert.Equal(t, "pass", run.Criteria["pedals"].Grade)
			}
		})
	}
}
