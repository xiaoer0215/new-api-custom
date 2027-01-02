package securityaudit

import (
	"errors"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestHitNotificationsPerConversationAndRisk(t *testing.T) {
	m := fixture(t)
	originalDefaultLanguage := common.DefaultLanguage
	common.DefaultLanguage = "en"
	t.Cleanup(func() { common.DefaultLanguage = originalDefaultLanguage })
	cfg := m.Config(setting.RiskControlModule)
	cfg.EmailOnHit = true
	for _, name := range []string{"first-user", "second-user"} {
		user := model.User{Username: name, AffCode: name, Role: common.RoleCommonUser, Status: common.UserStatusEnabled, Email: "user@example.test"}
		require.NoError(t, model.DB.Create(&user).Error)
	}
	var calls int
	send := func(subject, email, body string) error {
		calls++
		assert.Contains(t, subject, "AUDIT-403")
		assert.Equal(t, "user@example.test", email)
		assert.Contains(t, body, "Risk Categories")
		return nil
	}
	for _, tc := range []struct {
		name, session, categories, riskLevel string
		user, token, wantCalls               int
	}{
		{"first hit", "one", `["illicit"]`, "high", 1, 7, 1},
		{"same conversation and risk", "one", `["illicit"]`, "high", 1, 7, 1},
		{"changed level is same risk type", "one", `["illicit"]`, "medium", 1, 7, 1},
		{"token switch preserves conversation", "one", `["illicit"]`, "high", 1, 9, 1},
		{"new risk in same conversation", "one", `["illicit","violence"]`, "high", 1, 7, 2},
		{"overlapping risks normalized", "one", `[" Violence ","ILLICIT","illicit"]`, "high", 1, 7, 2},
		{"second conversation same risk", "two", `["illicit"]`, "high", 1, 7, 3},
		{"second conversation repeat", "two", `["illicit"]`, "high", 1, 7, 3},
		{"another user same session ID", "one", `["illicit"]`, "high", 2, 7, 4},
	} {
		t.Run(tc.name, func(t *testing.T) {
			m.sendEmail = send
			c := requestContext()
			c.Set("id", tc.user)
			c.Set("token_id", tc.token)
			c.Request.Header.Set("X-Conversation-ID", tc.session)
			s := ExtractSnapshot(c, []byte(`{"model":"m","input":"flagged text"}`))
			result := Result{Decision: "critical", RiskLevel: tc.riskLevel, Action: "Block"}
			require.NoError(t, common.UnmarshalJsonStr(tc.categories, &result.Categories))
			event := m.Event(setting.RiskControlModule, cfg, s, result, nil)
			require.NoError(t, model.DB.Create(event).Error)
			before := calls
			m.AfterEvent(cfg, event)
			assert.Equal(t, tc.wantCalls, calls)
			assert.Equal(t, calls > before, event.EmailSent)
			var stored model.SecurityAuditEvent
			require.NoError(t, model.DB.First(&stored, event.ID).Error)
			assert.Equal(t, event.EmailSent, stored.EmailSent)
			assert.Equal(t, 1, stored.ViolationCount, "mail deduplication does not skip violation accounting")
			// Log deletion and manager recreation must not reset successful receipts.
			require.NoError(t, model.DB.Delete(event).Error)
			m = NewManager([]byte("new manager after restart"))
		})
	}
}

func TestHitNotificationsRetryFailuresAndPreventConcurrentSends(t *testing.T) {
	m := fixture(t)
	originalDefaultLanguage := common.DefaultLanguage
	common.DefaultLanguage = "en"
	t.Cleanup(func() { common.DefaultLanguage = originalDefaultLanguage })
	cfg := m.Config(setting.RiskControlModule)
	cfg.EmailOnHit = true
	user := model.User{Username: "ordinary", AffCode: "ordinary", Role: common.RoleCommonUser, Status: common.UserStatusEnabled, Email: "user@example.test"}
	require.NoError(t, model.DB.Create(&user).Error)
	s := ExtractSnapshot(requestContext(), []byte(`{"session_id":"one","input":"flagged text"}`))
	result := Result{Decision: "critical", Action: "Block", Categories: []string{"illicit"}}
	first := m.Event(setting.RiskControlModule, cfg, s, result, nil)
	second := m.Event(setting.RiskControlModule, cfg, s, result, nil)
	require.NoError(t, model.DB.Create(first).Error)
	require.NoError(t, model.DB.Create(second).Error)
	m.sendEmail = func(_, _, _ string) error { return errors.New("SMTP unavailable") }
	m.AfterEvent(cfg, first)
	assert.False(t, first.EmailSent)
	started := make(chan struct{})
	finish := make(chan struct{})
	done := make(chan struct{})
	m.sendEmail = func(_, _, _ string) error {
		close(started)
		<-finish
		return nil
	}
	go func() {
		m.AfterEvent(cfg, first)
		close(done)
	}()
	<-started
	m.AfterEvent(cfg, second)
	close(finish)
	<-done
	assert.True(t, first.EmailSent)
	assert.False(t, second.EmailSent)
	var duplicateCalls int
	m.sendEmail = func(_, _, _ string) error { duplicateCalls++; return nil }
	m.AfterEvent(cfg, second)
	assert.Zero(t, duplicateCalls)
	// An abandoned in-flight claim is retryable; sent receipts never expire.
	require.NoError(t, model.DB.Model(&model.SecurityAuditNotification{}).Where("sent_at > ?", 0).Updates(map[string]any{"sent_at": 0, "lease_owner": "abandoned", "lease_until": 1}).Error)
	m.AfterEvent(cfg, second)
	assert.Equal(t, 1, duplicateCalls)
	assert.True(t, second.EmailSent)
}

func TestHitNotificationsUseAccountLanguage(t *testing.T) {
	m := fixture(t)
	originalDefaultLanguage := common.DefaultLanguage
	common.DefaultLanguage = "en"
	t.Cleanup(func() { common.DefaultLanguage = originalDefaultLanguage })
	cfg := m.Config(setting.RiskControlModule)
	cfg.EmailOnHit = true
	cases := []struct {
		language string
		want     string
	}{
		{"zh-CN", "安全审核提醒"},
		{"zh-TW", "安全審核提醒"},
		{"fr", "Security review notice"},
		{"", "Security review notice"},
	}
	for _, tc := range cases {
		user := model.User{
			Username: "user-" + tc.language, AffCode: "user-" + tc.language, Role: common.RoleCommonUser, Status: common.UserStatusEnabled,
			Email: "alice@example.test", Setting: `{"language":"` + tc.language + `"}`,
		}
		require.NoError(t, model.DB.Create(&user).Error)
		c := requestContext()
		c.Set("id", user.Id)
		snapshot := ExtractSnapshot(c, []byte(`{"model":"sample-model","input":"flagged content"}`))
		event := m.Event(setting.RiskControlModule, cfg, snapshot, Result{
			Decision: "critical", RiskLevel: "high", Action: "Block", Engine: "keyword",
			Categories: []string{"illicit"}, MatchedKeyword: "do not disclose this phrase",
		}, nil)
		require.NoError(t, model.DB.Create(event).Error)
		var subject, body string
		m.sendEmail = func(gotSubject, email, gotBody string) error {
			subject, body = gotSubject, gotBody
			assert.Equal(t, "alice@example.test", email)
			return nil
		}
		m.AfterEvent(cfg, event)
		assert.True(t, event.EmailSent)
		assert.Contains(t, subject+" "+body, tc.want)
		assert.Contains(t, body, "<!doctype html>")
		assert.NotContains(t, body, "do not disclose this phrase")
		assert.NotContains(t, body, "alice@example.test")
		assert.NotContains(t, body, "api_key")
		assert.NotContains(t, body, "prompt_full")
	}
}

func TestAuditConversationIdentification(t *testing.T) {
	for _, tc := range []struct{ name, first, continuation, newConversation string }{
		{"chat history", `{"messages":[{"role":"system","content":"system"},{"role":"user","content":"opening"}]}`, `{"messages":[{"content":"opening","role":"user"},{"role":"assistant","content":"answer"},{"role":"user","content":"next"}]}`, `{"messages":[{"role":"user","content":"another opening"}]}`},
		{"claude history", `{"system":"system","messages":[{"role":"user","content":[{"type":"text","text":"opening"}]}]}`, `{"system":"changed","messages":[{"content":[{"text":"opening","type":"text"}],"role":"user"},{"role":"assistant","content":"answer"},{"role":"user","content":"next"}]}`, `{"messages":[{"role":"user","content":"another opening"}]}`},
		{"gemini history", `{"contents":[{"role":"user","parts":[{"text":"opening"}]}]}`, `{"contents":[{"role":"user","parts":[{"text":"opening"}]},{"role":"model","parts":[{"text":"answer"}]},{"role":"user","parts":[{"text":"next"}]}]}`, `{"contents":[{"role":"user","parts":[{"text":"another opening"}]}]}`},
		{"responses history", `{"input":[{"role":"user","content":"opening"}]}`, `{"input":[{"role":"user","content":"opening"},{"role":"assistant","content":"answer"},{"role":"user","content":"next"}]}`, `{"input":[{"role":"user","content":"another opening"}]}`},
		{"websocket explicit session", `{"type":"response.create","session_id":"one","response":{"input":"opening"}}`, `{"type":"response.create","response":{"metadata":{"session_id":"one"},"input":"next"}}`, `{"type":"response.create","session_id":"two","response":{"input":"opening"}}`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			first := ExtractSnapshot(requestContext(), []byte(tc.first))
			next := ExtractSnapshot(requestContext(), []byte(tc.continuation))
			other := ExtractSnapshot(requestContext(), []byte(tc.newConversation))
			assert.NotEmpty(t, first.SessionKey)
			assert.Equal(t, first.SessionKey, next.SessionKey)
			assert.NotEqual(t, first.SessionKey, other.SessionKey)
		})
	}
	for _, header := range []string{"Session_id", "Conversation_id", "X-Session-ID", "X-Conversation-ID", "X-Claude-Code-Session-Id"} {
		t.Run(header, func(t *testing.T) {
			c := requestContext()
			c.Request.Header.Set(header, "one")
			first := ExtractSnapshot(c, []byte(`{"input":"opening"}`))
			next := ExtractSnapshot(c, []byte(`{"input":"next"}`))
			c.Request.Header.Set(header, "two")
			other := ExtractSnapshot(c, []byte(`{"input":"opening"}`))
			assert.Equal(t, first.SessionKey, next.SessionKey)
			assert.NotEqual(t, first.SessionKey, other.SessionKey)
		})
	}
}
