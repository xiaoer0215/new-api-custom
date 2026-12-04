package controller

import (
	"bytes"
	"fmt"
	"github.com/gin-gonic/gin"
	"net/http"
	"net/http/httptest"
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

func TestQualityRoutingAndIndependentReview(t *testing.T) {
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
		answer := source
		if req.Model == "gpt-4o" {
			if !assert.Equal(t, 2, len(req.Messages)) {
				w.WriteHeader(400)
				return
			}
			assert.Equal(t, qualityRubric, req.Messages[0].Content)
			assert.Equal(t, source, req.Messages[1].Content)
			grade := <-grades
			if grade == "offline" {
				w.WriteHeader(503)
				return
			}
			evidence := map[string]model.QualityCriterion{}
			for _, key := range []string{"wheels", "pedals", "profile", "pouch"} {
				evidence[key] = model.QualityCriterion{Grade: "pass", Evidence: "fixture: present"}
			}
			evidence["pedals"] = model.QualityCriterion{Grade: grade, Evidence: "fixture: pedal attachment"}
			b, err := common.Marshal(evidence)
			if err != nil {
				t.Error(err)
				return
			}
			answer = string(b)
		} else {
			assert.Equal(t, "gpt-4o-mini", req.Model)
			require.Len(t, req.Messages, 2)
			assert.Equal(t, qualityPrompt, req.Messages[1].Content)
		}
		w.Header().Set("Content-Type", "application/json")
		b, err := common.Marshal(map[string]any{"model": req.Model, "object": "chat.completion", "choices": []any{map[string]any{"message": map[string]string{"role": "assistant", "content": answer}, "finish_reason": "stop"}}, "usage": map[string]int{"prompt_tokens": 50, "completion_tokens": 100, "total_tokens": 150}})
		if err != nil {
			t.Error(err)
			return
		}
		_, _ = w.Write(b)
	}))
	defer fake.Close()
	target := model.Channel{Type: constant.ChannelTypeOpenAI, Status: common.ChannelStatusEnabled, Group: "default,secondary", Models: "gpt-4o-mini", Name: "generator", Key: "test", BaseURL: &fake.URL}
	judge := model.Channel{Type: constant.ChannelTypeOpenAI, Status: common.ChannelStatusEnabled, Group: "judge", Models: "gpt-4o", Name: "judge", Key: "test", BaseURL: &fake.URL}
	for _, ch := range []*model.Channel{&target, &judge} {
		require.NoError(t, db.Create(ch).Error)
		require.NoError(t, db.Create(&model.Ability{ChannelId: ch.Id, Enabled: true, Group: ch.GetGroups()[0], Model: ch.Models}).Error)
	}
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
	require.NoError(t, runQualityQueue())
	var unreviewed model.ChannelQualityRun
	require.NoError(t, db.Last(&unreviewed).Error)
	assert.Equal(t, "unreviewed", unreviewed.Status)
	assert.Equal(t, source, unreviewed.SVG)
	assert.Empty(t, unreviewed.Criteria)
	assert.False(t, model.IsQualityBlocked(target.Id))
	cfg.JudgeModel = judge.Models
	require.NoError(t, model.SaveQualityConfig(cfg))
	t.Cleanup(func() {
		cfg.Enabled = false
		require.NoError(t, model.SaveQualityConfig(cfg))
		require.NoError(t, model.RefreshQualityBlocks())
	})
	for i, tc := range []struct {
		grade, status string
		blocked       bool
	}{{"marginal", "degraded", true}, {"offline", "judge_error", true}, {"pass", "pass", false}} {
		if i > 0 {
			require.NoError(t, model.QueueQualityChannel(target.Id))
		}
		grades <- tc.grade
		require.NoError(t, runQualityQueue())
		var run model.ChannelQualityRun
		require.NoError(t, db.Last(&run).Error)
		require.Equal(t, tc.status, run.Status)
		assert.Equal(t, tc.blocked, model.IsQualityBlocked(target.Id))
		assert.Contains(t, run.SVG, "circle")
		if tc.status != "judge_error" {
			assert.Len(t, run.Criteria, 4)
		}
	}
	require.NoError(t, db.Model(&target).Update("status", common.ChannelStatusManuallyDisabled).Error)
	require.ErrorIs(t, model.QueueQualityChannel(target.Id), model.ErrQualityUnavailable)
	var count int64
	require.NoError(t, db.Model(&model.ChannelQualityRun{}).Where("recorded > ?", time.Now().Add(-48*time.Hour).Unix()).Count(&count).Error)
	assert.EqualValues(t, 4, count)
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
	assert.Empty(t, saved.JudgeModel)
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
