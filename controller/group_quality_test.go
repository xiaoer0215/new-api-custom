package controller

import (
	"encoding/xml"
	"net/http"
	"net/http/httptest"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestGroupQualityFollowsActivePlan(t *testing.T) {
	db := setupModelListControllerTestDB(t)
	require.NoError(t, db.AutoMigrate(&model.ChannelQualityConfig{}, &model.ChannelQualityRun{}, &model.ChannelQualityTask{}, &model.AuditLog{}))
	originalGroups := setting.UserUsableGroups2JSONString()
	originalRatios := ratio_setting.GroupRatio2JSONString()
	originalAliases := setting.UserGroupDisplayNames2JSONString()
	t.Cleanup(func() {
		require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(originalGroups))
		require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(originalRatios))
		require.NoError(t, setting.UpdateUserGroupDisplayNamesByJSONString(originalAliases))
	})
	require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(`{"alpha":"Public","beta":"Public","empty":"Public"}`))
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"alpha":1,"beta":1,"internal":1,"empty":1,"auto":1}`))
	require.NoError(t, setting.UpdateUserGroupDisplayNamesByJSONString(`{"alpha":{"zh_tw":"分組甲","en":"Group A"}}`))
	user := model.User{Username: "quality-reader", Group: "internal", Status: common.UserStatusEnabled}
	require.NoError(t, db.Create(&user).Error)
	channel := model.Channel{Name: "private-name", Status: common.ChannelStatusEnabled, Group: "alpha,beta,internal", Models: "private-model,other"}
	require.NoError(t, db.Create(&channel).Error)
	second := model.Channel{Name: "private-alternate", Status: common.ChannelStatusEnabled, Group: "alpha,empty", Models: "private-model,other,error-only"}
	require.NoError(t, db.Create(&second).Error)
	require.NoError(t, db.Create(&[]model.Ability{
		{ChannelId: channel.Id, Enabled: true, Group: "alpha", Model: "private-model"},
		{ChannelId: channel.Id, Enabled: true, Group: "beta", Model: "private-model"},
		{ChannelId: channel.Id, Enabled: true, Group: "internal", Model: "other"},
		{ChannelId: second.Id, Enabled: true, Group: "alpha", Model: "private-model"},
		{ChannelId: second.Id, Enabled: true, Group: "alpha", Model: "other"},
		{ChannelId: second.Id, Enabled: true, Group: "empty", Model: "error-only"},
	}).Error)
	now := time.Now().Unix()
	const svg = `<svg><circle r="5"/><metadata>private</metadata></svg>`
	runs := []model.ChannelQualityRun{
		{ChannelID: channel.Id, Model: "private-model", Status: "pass", Recorded: now - 1, SVG: svg,
			Candy:    &model.QualityCandyResult{Status: "pass", Answer: "private-answer"},
			Criteria: map[string]model.QualityCriterion{"wheels": {Grade: "pass", Evidence: "private-evidence"}, "pouch": {Grade: "private-grade"}, "private-key": {Grade: "pass"}}},
		{ChannelID: channel.Id, Model: "private-model", Status: "self_review_error", Recorded: now, FailureReason: "private-error", SVG: svg},
		{ChannelID: channel.Id, Model: "other", Status: "pass", Recorded: now - 3, SVG: svg},
		{ChannelID: channel.Id, Model: "private-model", Status: "pass", Recorded: now - 48*3600, SVG: svg},
		{ChannelID: second.Id + 1, Model: "private-model", Status: "pass", Recorded: now - 1, SVG: svg},
		{ChannelID: channel.Id, Model: "private-model", Status: "degraded", Recorded: now - 2, SVG: svg},
		{ChannelID: second.Id, Model: "private-model", Status: "pass", Recorded: now - 3, SVG: svg},
		{ChannelID: second.Id, Model: "error-only", Status: "generator_error", Recorded: now, SVG: svg},
		{ChannelID: second.Id, Model: "other", Status: "degraded", Recorded: now, SVG: svg},
	}
	require.NoError(t, db.Create(&runs).Error)
	call := func(handler gin.HandlerFunc, body, group string, id, status int) string {
		t.Helper()
		method := http.MethodGet
		if body != "" {
			method = http.MethodPut
		}
		w := httptest.NewRecorder()
		ctx, _ := gin.CreateTestContext(w)
		ctx.Request = httptest.NewRequest(method, "/?group="+group, strings.NewReader(body))
		ctx.Request.Header.Set("Accept-Language", "zh-CN")
		ctx.Set("id", user.Id)
		if method == http.MethodPut {
			ctx.Set("role", common.RoleAdminUser)
		}
		ctx.Params = gin.Params{{Key: "id", Value: strconv.Itoa(id)}}
		handler(ctx)
		require.Equal(t, status, w.Code, w.Body.String())
		return w.Body.String()
	}
	events := common.SubscribeConsoleEvents(user.Id, false)
	require.NotNil(t, events)
	defer events.Close()
	assert.Contains(t, call(GetGroupQuality, "", "", 0, 200), `"groups":[]`)
	call(GetGroupQualitySVG, "", "alpha", runs[0].ID, 404)
	save := func(groups []string, enabled bool) {
		t.Helper()
		cfg := model.ChannelQualityConfig{Enabled: enabled, Groups: groups, Models: []string{"private-model"}, Hours: 3, Prompt: "private-prompt"}
		body, err := common.Marshal(cfg)
		require.NoError(t, err)
		call(SaveChannelQualitySettings, string(body), "", 0, 200)
		assert.Contains(t, events.Take(), common.ConsoleGroupQuality)
	}
	save([]string{"alpha", "beta", "empty", "internal"}, true)
	data := call(GetGroupQuality, "", "", 0, 200)
	for _, field := range []string{"private", "internal", "channel_id", "failure_reason", "self_review_error", "answer", "evidence", "<svg"} {
		assert.NotContains(t, data, field)
	}
	var response struct {
		Data struct {
			Groups []struct {
				Key    string             `json:"key"`
				Name   string             `json:"name"`
				Models int                `json:"models"`
				Runs   []publicQualityRun `json:"runs"`
			} `json:"groups"`
		} `json:"data"`
	}
	require.NoError(t, common.UnmarshalJsonStr(data, &response))
	groups := response.Data.Groups
	require.Len(t, groups, 2)
	assert.Equal(t, "分組甲", groups[0].Name)
	require.Len(t, groups[0].Runs, 4)
	require.Len(t, groups[1].Runs, 2)
	assert.Equal(t, 2, groups[0].Models)
	assert.Equal(t, 1, groups[1].Models)
	alpha, beta := groups[0].Runs, groups[1].Runs
	assert.Equal(t, runs[8].ID, alpha[0].ID)
	assert.Equal(t, runs[6].ID, alpha[3].ID)
	secondKey := alpha[0].ChannelKey
	assert.NotEmpty(t, secondKey)
	assert.NotEqual(t, strconv.Itoa(second.Id), secondKey)
	assert.NotEqual(t, alpha[1].ChannelKey, secondKey)
	assert.NotEqual(t, alpha[1].ChannelKey, beta[0].ChannelKey)
	for _, run := range []publicQualityRun{alpha[0], alpha[3]} {
		assert.Equal(t, secondKey, run.ChannelKey)
		assert.Equal(t, 2, run.ChannelNumber)
		assert.Equal(t, 2, run.ChannelModels)
	}
	for _, pair := range [][]publicQualityRun{alpha[1:3], beta} {
		assert.NotEmpty(t, pair[0].ChannelKey)
		assert.Equal(t, publicQualityRun{ChannelKey: pair[0].ChannelKey, ChannelNumber: 1, ChannelModels: 1, ID: runs[0].ID, Recorded: now - 1, Status: "pass", HasSVG: true, Criteria: map[string]qualityGrade{"wheels": {Grade: "pass"}}, Candy: &qualityCandyStatus{Status: "pass"}}, pair[0])
		assert.Equal(t, pair[0].ChannelKey, pair[1].ChannelKey)
		assert.Equal(t, 1, pair[1].ChannelModels)
		assert.Equal(t, "degraded", pair[1].Status)
		assert.Equal(t, runs[5].ID, pair[1].ID)
		assert.True(t, pair[1].HasSVG)
	}
	// The remaining channel receives a new number without losing its key.
	require.NoError(t, db.Model(&channel).Update("status", common.ChannelStatusManuallyDisabled).Error)
	require.NoError(t, common.UnmarshalJsonStr(call(GetGroupQuality, "", "", 0, 200), &response))
	require.Len(t, response.Data.Groups, 1)
	require.Len(t, response.Data.Groups[0].Runs, 2)
	assert.Equal(t, 1, response.Data.Groups[0].Runs[0].ChannelNumber)
	assert.Equal(t, secondKey, response.Data.Groups[0].Runs[0].ChannelKey)
	require.NoError(t, db.Model(&channel).Update("status", common.ChannelStatusEnabled).Error)
	call(GetGroupQualitySVG, "", "alpha", runs[5].ID, 200)
	call(GetGroupQualitySVG, "", "alpha", runs[6].ID, 200)
	call(GetGroupQualitySVG, "", "beta", runs[6].ID, 404)
	call(GetGroupQualitySVG, "", "empty", runs[7].ID, 404)
	assert.NotContains(t, call(GetGroupQualitySVG, "", "alpha", runs[0].ID, 200), "private")
	for _, run := range runs[1:5] {
		call(GetGroupQualitySVG, "", "alpha", run.ID, 404)
	}
	call(GetGroupQualitySVG, "", "internal", runs[2].ID, 404)
	call(GetGroupQualitySVG, "", "empty", runs[0].ID, 404)
	require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(`{"beta":"Public"}`))
	call(GetGroupQualitySVG, "", "alpha", runs[0].ID, 404)
	call(GetGroupQualitySVG, "", "beta", runs[0].ID, 200)
	save([]string{"beta"}, true)
	require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(`{"alpha":"Public","beta":"Public"}`))
	call(GetGroupQualitySVG, "", "alpha", runs[0].ID, 404)
	var task model.ChannelQualityTask
	require.NoError(t, db.Where("channel_id = ? AND model = ?", channel.Id, "private-model").First(&task).Error)
	for _, status := range []string{"generator_error", "running", "pass", "degraded"} {
		require.NoError(t, db.Model(&task).Update("lease", 1).Error)
		task.Lease = 1
		run := model.ChannelQualityRun{Status: status, SVG: svg}
		require.NoError(t, model.FinishQualityTask(task, &run, now+60))
		if status == "pass" || status == "degraded" {
			assert.Equal(t, []common.ConsoleTopic{common.ConsoleGroupQuality}, events.Take())
			call(GetGroupQualitySVG, "", "beta", run.ID, 200)
		} else {
			assert.Empty(t, events.Take())
			call(GetGroupQualitySVG, "", "beta", run.ID, 404)
			call(GetGroupQualitySVG, "", "beta", runs[0].ID, 200)
		}
	}
	require.NoError(t, db.Model(&channel).Update("status", common.ChannelStatusManuallyDisabled).Error)
	call(GetGroupQualitySVG, "", "beta", runs[0].ID, 404)
	require.NoError(t, db.Model(&channel).Update("status", common.ChannelStatusEnabled).Error)
	call(GetGroupQualitySVG, "", "beta", runs[0].ID, 200)
	save([]string{"empty"}, false)
	call(GetGroupQualitySVG, "", "beta", runs[0].ID, 404)
	assert.Contains(t, call(GetGroupQuality, "", "", 0, 200), `"groups":[]`)
	var audits int64
	require.NoError(t, db.Model(&model.AuditLog{}).Where("action = ? AND user_id = ?", "channel.quality.settings", user.Id).Count(&audits).Error)
	assert.EqualValues(t, 3, audits)

	// A plan save must not make a withdrawn group public again.
	for _, legacy := range [][]string{{"beta"}, {}, nil} {
		cfg := model.ChannelQualityConfig{ID: 1, Enabled: true, Groups: []string{"alpha", "beta"}, Models: []string{"private-model"}, PublishedGroups: legacy}
		require.NoError(t, db.Save(&cfg).Error)
		save([]string{"alpha", "beta"}, true)
		if legacy == nil {
			call(GetGroupQualitySVG, "", "alpha", runs[0].ID, 200)
		} else {
			call(GetGroupQualitySVG, "", "alpha", runs[0].ID, 404)
		}
		if legacy != nil && len(legacy) == 0 {
			call(GetGroupQualitySVG, "", "beta", runs[0].ID, 404)
		} else {
			call(GetGroupQualitySVG, "", "beta", runs[0].ID, 200)
		}
	}

	// Changing display groups immediately applies to both the board and
	// existing SVG links, without resetting the worker's lease.
	save([]string{"alpha", "beta", "empty"}, true)
	before, err := model.QualityConfig()
	require.NoError(t, err)
	var active model.ChannelQualityTask
	require.NoError(t, db.Where("channel_id = ? AND model = ?", channel.Id, "private-model").First(&active).Error)
	require.NoError(t, db.Model(&active).Update("lease", now+300).Error)
	read := func() string { return call(GetQualityDisplayGroups, "", "", 0, 200) }
	settings := read()
	assert.Contains(t, settings, `"published_groups":null`)
	assert.Contains(t, settings, `"key":"empty"`)
	assert.Contains(t, settings, "分組甲")
	assert.NotContains(t, settings, "private")
	for _, body := range []string{`{}`, `{"published_groups":false}`, `{"published_groups":["internal"]}`, `{"published_groups":[null]}`, `{"published_groups":["alpha","alpha"]}`} {
		call(SetQualityDisplayGroups, body, "", 0, http.StatusBadRequest)
	}
	assert.Empty(t, events.Take())
	assert.Equal(t, settings, read())
	call(SetQualityDisplayGroups, `{"published_groups":["beta"],"enabled":false,"prompt":"changed"}`, "", 0, 200)
	assert.Contains(t, events.Take(), common.ConsoleGroupQuality)
	assert.Contains(t, read(), `"published_groups":["beta"]`)
	after, err := model.QualityConfig()
	require.NoError(t, err)
	before.PublishedGroups = []string{"beta"}
	assert.Equal(t, before, after)
	var leased model.ChannelQualityTask
	require.NoError(t, db.First(&leased, active.ID).Error)
	assert.Equal(t, active, leased)
	data = call(GetGroupQuality, "", "", 0, 200)
	assert.NotContains(t, data, `"key":"alpha"`)
	assert.Contains(t, data, `"key":"beta"`)
	call(GetGroupQualitySVG, "", "alpha", runs[0].ID, 404)
	call(GetGroupQualitySVG, "", "beta", runs[0].ID, 200)
	save([]string{"alpha", "empty"}, true)
	assert.Contains(t, read(), `"published_groups":[]`)
	call(GetGroupQualitySVG, "", "alpha", runs[0].ID, 404)
	call(SetQualityDisplayGroups, `{"published_groups":null}`, "", 0, 200)
	assert.Contains(t, read(), `"published_groups":null`)
	call(GetGroupQualitySVG, "", "alpha", runs[0].ID, 200)
	call(SetQualityDisplayGroups, `{"published_groups":[]}`, "", 0, 200)
	assert.Contains(t, read(), `"published_groups":[]`)
	assert.Contains(t, call(GetGroupQuality, "", "", 0, 200), `"groups":[]`)
	call(GetGroupQualitySVG, "", "alpha", runs[0].ID, 404)
}

func TestGroupQualitySVG(t *testing.T) {
	for _, name := range []string{"pedals-aligned", "pedals-detached"} {
		t.Run(name, func(t *testing.T) {
			src, err := os.ReadFile("testdata/quality/" + name + ".svg")
			require.NoError(t, err)
			out := publicQualitySVG(string(src))
			require.NotEmpty(t, out)
			require.NoError(t, xml.Unmarshal([]byte(out), &struct {
				XMLName xml.Name `xml:"svg"`
			}{}))
			assert.Contains(t, out, "@keyframes")
			assert.Contains(t, out, "animation:")
			assert.Contains(t, out, "rotate(")
			assert.NotContains(t, out, "<metadata")
			assert.NotContains(t, out, "<text")
		})
	}
	src := `<svg xmlns="http://www.w3.org/2000/svg" onload="private">
	<metadata><circle id="private"/></metadata><script>private</script>
	<foreignObject><div>private</div></foreignObject><text>private</text>
	<style>.bird {animation:fly 1s linear;fill:url(https://private)} @keyframes fly {to{opacity:0}}</style>
	<image href="https://private"/><use href="#bird"/><use href="//private"/>
	<path id="bird" stroke="url(#paint)" data-name="private" style="fill:red;filter:url(//private)"/>
	<animate attributeName="href" values="private"/><animateTransform attributeName="transform" type="rotate" values="0;360" dur="2s"/>
	</svg>`
	out := publicQualitySVG(src)
	assert.NotContains(t, out, "private")
	assert.NotContains(t, out, "onload")
	assert.Contains(t, out, `href="#bird"`)
	assert.Contains(t, out, `stroke="url(#paint)"`)
	assert.Contains(t, out, `values="0;360"`)
	assert.Contains(t, out, `animation:fly 1s linear;`)
	for _, bad := range []string{`<g/>`, `<svg></g>`, `<svg/><svg/>`, strings.Repeat("x", 60001)} {
		assert.Empty(t, publicQualitySVG(bad))
	}
}
