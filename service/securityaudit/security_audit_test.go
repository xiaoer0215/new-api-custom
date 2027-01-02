package securityaudit

import (
	"context"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
	"gorm.io/driver/mysql"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

func fixture(t *testing.T) *Manager {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "audit.db")), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	before := model.DB
	beforeRedis := common.RedisEnabled
	common.RedisEnabled = false
	model.DB = db
	t.Cleanup(func() { model.DB = before; common.RedisEnabled = beforeRedis; require.NoError(t, sqlDB.Close()) })
	require.NoError(t, db.AutoMigrate(&model.SecurityAuditConfig{}, &model.SecurityAuditEvent{}, &model.SecurityAuditNotification{}, &model.SecurityAuditJob{}, &model.User{}, &model.UserSession{}, &model.Option{}))
	m := NewManager([]byte(strings.Repeat("k", 32)))
	require.NoError(t, m.Load())
	return m
}

func requestContext() *gin.Context {
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/chat/completions", nil)
	c.Set("id", 1)
	c.Set("username", "audit-user")
	c.Set("token_id", 7)
	c.Set("group", "default")
	c.Set(common.RequestIdKey, "request-123")
	return c
}

func TestRedactionMarkerQueryQuotesMySQLReservedKey(t *testing.T) {
	sqliteDB, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "dialect.db")), &gorm.Config{})
	require.NoError(t, err)
	conn, err := sqliteDB.DB()
	require.NoError(t, err)
	t.Cleanup(func() { require.NoError(t, conn.Close()) })
	db, err := gorm.Open(mysql.New(mysql.Config{Conn: conn, SkipInitializeWithVersion: true}), &gorm.Config{DryRun: true})
	require.NoError(t, err)
	var marker model.Option
	sql := db.Where(&model.Option{Key: auditRedactionMarkerKey}).First(&marker).Statement.SQL.String()
	assert.Contains(t, sql, "`key`")
	assert.NotContains(t, sql, "WHERE key =")
}

func endpoint(url string) setting.AuditEndpoint {
	return setting.AuditEndpoint{ID: "guard", Name: "Guard", BaseURL: url, Model: "guard-model", Enabled: true, TimeoutMS: 1000, InputLimit: 16000}
}

func TestHitEmailAudienceSwitches(t *testing.T) {
	cfg := setting.DefaultSecurityAuditConfig(setting.RiskControlModule)
	cfg.EmailOnHit = true
	assert.True(t, shouldEmailHit(cfg, false, "user@example.test"))
	assert.False(t, shouldEmailHit(cfg, true, "admin@example.test"))
	cfg.EmailOnHit = false
	cfg.EmailAdminOnHit = true
	assert.False(t, shouldEmailHit(cfg, false, "user@example.test"))
	assert.False(t, shouldEmailHit(cfg, true, "admin@example.test"))
	assert.False(t, shouldEmailHit(cfg, true, ""))
}

func TestModerationEmailTemplate(t *testing.T) {
	cfg := setting.DefaultSecurityAuditConfig(setting.RiskControlModule)
	originalSystemName := common.SystemName
	common.SystemName = "示例站点"
	t.Cleanup(func() { common.SystemName = originalSystemName })
	event := &model.SecurityAuditEvent{
		RequestID: "request-123",
		Username:  "张三",
		Model:     "guard-model",
		Endpoint:  "/v1/chat/completions",
		Decision:  "critical",
		RiskLevel: "high",
		Action:    "Block",
		Result:    model.SecurityAuditText(`{"categories":["illicit","violence/graphic"],"engine":"chat"}`),
		CreatedAt: 1760094000,
	}

	assert.Equal(t, "AUDIT-403", moderationAuditCode(cfg))
	title, body := moderationEmailContent(cfg, event, Result{Engine: "chat", Categories: []string{"illicit", "violence/graphic"}}, "en")
	assert.Equal(t, "[示例站点] Risk Control Alert (AUDIT-403)", title)
	assert.Contains(t, body, "Hello, 张三,")
	assert.Contains(t, body, "Audit Code")
	assert.Contains(t, body, "AUDIT-403")
	assert.Contains(t, body, "Request ID")
	assert.Contains(t, body, "request-123")
	assert.Contains(t, body, "Risk Level")
	assert.Contains(t, body, "High")
	assert.Contains(t, body, "Risk Categories")
	assert.Contains(t, body, "Illicit Content, Graphic Violence")
	assert.Contains(t, body, "Action")
	assert.Contains(t, body, "Blocked")
	assert.Contains(t, body, "示例站点")
	assert.Contains(t, body, "Risk Control Center")
}

func TestModerationEmailTemplateEscapesUserData(t *testing.T) {
	cfg := setting.DefaultSecurityAuditConfig(setting.RiskControlModule)
	event := &model.SecurityAuditEvent{
		RequestID: "<request>",
		Username:  "<user>",
		Model:     "<model>",
		Endpoint:  "/v1/<endpoint>",
		RiskLevel: "unknown",
		Action:    "Block",
		CreatedAt: 1,
	}
	_, body := moderationEmailContent(cfg, event, Result{}, "en")
	assert.NotContains(t, body, "<user>")
	assert.Contains(t, body, "&lt;user&gt;")
	assert.Contains(t, body, "&lt;request&gt;")
}

func TestAuditStorageRedactsPersonalData(t *testing.T) {
	input := "account=alice password=\"hunter2\" email=alice@example.com phone=13812345678 id_card=110101199001011234 passport=E12345678 Bearer sk-secret-token\n姓名：John Smith\n住址：123 Main Street\n微信号：wx-private\nIP地址：192.168.1.20\ncard=4111 1111 1111 1111\nssn=123-45-6789\nphone=+1 (415) 555-2671\nmac=00:11:22:33:44:55\nurl=https://alice:hunter2@example.com"
	redacted := RedactAuditText(input)
	for _, secret := range []string{"alice", "hunter2", "alice@example.com", "13812345678", "110101199001011234", "E12345678", "sk-secret-token", "John Smith", "123 Main Street", "wx-private", "192.168.1.20", "4111 1111 1111 1111", "123-45-6789", "+1 (415) 555-2671", "00:11:22:33:44:55"} {
		assert.NotContains(t, redacted, secret)
	}
	assert.Contains(t, redacted, "account=********")

	snapshot := Snapshot{Text: input, Full: input, Username: "alice", TokenName: "alice@example.com", Images: []string{"data:image/png;base64,private"}, Segments: []Segment{{Role: "user", Text: input}}}
	stored := snapshot.RedactedForStorage()
	assert.Empty(t, stored.Images)
	assert.Equal(t, snapshot.Username, stored.Username)
	assert.Equal(t, snapshot.TokenName, stored.TokenName)
	assert.NotEqual(t, snapshot.Hash, stored.Hash)
	assert.NotContains(t, stored.Text, "hunter2")
	assert.NotContains(t, stored.Segments[0].Text, "alice@example.com")
}

func TestAuditStorageRedactsUnlabelledNameAndAddress(t *testing.T) {
	m := fixture(t)
	name := "\u7530\u6d2a\u4e1c"
	address := "\u4e2d\u56fd\u6cb3\u5357\u7701\u67d0\u5e02\u67d0\u53bf\u67d0\u9547\u67d0\u67513\u53f7\u7ec4, \u90ae\u7f16\uff1a000000"
	input := "1\n" + name + "\n" + address
	snapshot := ExtractSnapshot(requestContext(), []byte(`{"model":"m","messages":[{"role":"user","content":"`+strings.ReplaceAll(input, "\n", `\n`)+`"}]}`))
	stored := snapshot.RedactedForStorage()
	for _, value := range []string{stored.Text, stored.Full, stored.Segments[0].Text} {
		assert.NotContains(t, value, name)
		assert.NotContains(t, value, address)
		assert.Contains(t, value, auditRedacted)
	}
	assert.Contains(t, stored.Full, "1")

	config := setting.DefaultSecurityAuditConfig(setting.RiskControlModule)
	event := m.Event(setting.RiskControlModule, config, snapshot, Result{Decision: "critical"}, nil)
	require.NoError(t, model.DB.Create(event).Error)
	m.enqueue(setting.RiskControlModule, config, snapshot)
	var job model.SecurityAuditJob
	require.NoError(t, model.DB.First(&job).Error)
	for _, value := range []string{string(event.PromptFull), string(job.Payload)} {
		assert.NotContains(t, value, name)
		assert.NotContains(t, value, address)
	}

	legacy := model.SecurityAuditEvent{Module: setting.RiskControlModule, PromptFull: model.SecurityAuditText("user: " + name + "\n" + address)}
	require.NoError(t, model.DB.Create(&legacy).Error)
	require.NoError(t, ScrubPersistedAuditData())
	require.NoError(t, model.DB.First(&legacy, legacy.ID).Error)
	assert.NotContains(t, string(legacy.PromptFull), name)
	assert.NotContains(t, string(legacy.PromptFull), address)
}

func TestAuditStorageRedactsChineseLabelledFields(t *testing.T) {
	name := "\u7530\u6d2a\u4e1c"
	address := "\u6cb3\u5357\u7701\u67d0\u5e02\u67d0\u53bf\u67d0\u67513\u53f7"
	for _, input := range []string{
		"\u59d3\u540d\uff1a" + name,
		"\u5730\u5740\uff1a" + address,
		"\u5bc6\u7801\uff1asecret-value",
		`{"` + "\u59d3\u540d" + `":"` + name + `"}`,
	} {
		redacted := RedactAuditContent(input)
		assert.NotContains(t, redacted, name, input)
		assert.NotContains(t, redacted, address, input)
		assert.NotContains(t, redacted, "secret-value", input)
		assert.Contains(t, redacted, auditRedacted, input)
	}
}

func TestAuditStorageKeepsRequestIDsInPromptErrorMessages(t *testing.T) {
	requestID := "202610101118394715736008268d9d6Qi78N82W"
	input := "user: password=hunter2\nassistant: Request rejected (request id: " + requestID + ")"
	redacted := RedactAuditContent(input)
	assert.Contains(t, redacted, "request id: "+requestID)
	assert.NotContains(t, redacted, "hunter2")
	stored := (Snapshot{Text: input}).RedactedForStorage()
	assert.Contains(t, stored.Full, requestID)
	assert.NotContains(t, stored.Full, "hunter2")
}

func TestModerationEmailIncludesConfiguredTelegramContact(t *testing.T) {
	originalEnabled, originalURL, originalText := common.TelegramGroupEnabled, common.TelegramGroupURL, common.TelegramGroupText
	common.TelegramGroupEnabled, common.TelegramGroupURL, common.TelegramGroupText = true, "https://t.me/example?start=review", "Contact support"
	t.Cleanup(func() {
		common.TelegramGroupEnabled, common.TelegramGroupURL, common.TelegramGroupText = originalEnabled, originalURL, originalText
	})
	_, body := moderationEmailContent(setting.DefaultSecurityAuditConfig(setting.RiskControlModule), &model.SecurityAuditEvent{}, Result{}, "en")
	assert.Contains(t, body, "https://t.me/example?start=review")
	assert.Contains(t, body, "Contact support")
	assert.Contains(t, body, "<img")
	assert.NotContains(t, body, "https://telegram.org/")

	common.TelegramGroupURL = "javascript:alert(1)"
	_, body = moderationEmailContent(setting.DefaultSecurityAuditConfig(setting.RiskControlModule), &model.SecurityAuditEvent{}, Result{}, "en")
	assert.NotContains(t, body, "javascript")
}

func TestModerationEmailContentLanguagesAndPrivacy(t *testing.T) {
	cfg := setting.DefaultSecurityAuditConfig(setting.RiskControlModule)
	cfg.Mode = "observe"
	event := &model.SecurityAuditEvent{
		Username: "alice@example.test", RequestID: "request-safe-1042", Model: "test-model",
		Endpoint: "/v1/chat/completions?private=query-value", Mode: "observe", RiskLevel: "high", Action: "Block",
		Result: model.SecurityAuditText(`{"matched_keyword":"private phrase","engine":"keyword"}`),
	}
	result := Result{MatchedKeyword: "private phrase", Engine: "keyword", Categories: []string{"illicit", "unknown:private-hash"}}
	for _, tc := range []struct {
		language string
		want     []string
		notWant  []string
	}{
		{"zh-CN", []string{"安全审核提醒", "已记录，供复核", "风险类别", "违法内容"}, []string{"private phrase", "query-value", "alice@example.test", "unknown:private-hash", "Request Blocked"}},
		{"zh-TW", []string{"安全審核提醒", "已記錄，供複核", "風險類別", "違法內容"}, []string{"private phrase", "query-value", "alice@example.test", "unknown:private-hash"}},
		{"en", []string{"Security review notice", "Recorded for review", "Risk Categories", "Illicit Content"}, []string{"private phrase", "query-value", "alice@example.test", "unknown:private-hash"}},
	} {
		title, body := moderationEmailContent(cfg, event, result, tc.language)
		for _, want := range tc.want {
			assert.Contains(t, title+" "+body, want, tc.language)
		}
		for _, notWant := range tc.notWant {
			assert.NotContains(t, title+" "+body, notWant, tc.language)
		}
		assert.Contains(t, body, "request-safe-1042")
		assert.NotContains(t, body, "<script")
		assert.Contains(t, body, `<meta name="viewport"`)
	}
}

func TestModerationEmailUsesConfiguredFaviconInsideServerRenderedContent(t *testing.T) {
	previousFavicon := common.Favicon
	common.Favicon = "/uploads/site-icon.png"
	t.Cleanup(func() { common.Favicon = previousFavicon })

	_, body := moderationEmailContent(
		setting.DefaultSecurityAuditConfig(setting.RiskControlModule),
		&model.SecurityAuditEvent{}, Result{}, "en",
	)

	assert.Contains(t, body, `<img src="`)
	assert.Contains(t, body, "/uploads/site-icon.png")
}

func TestSampleEmailContentUsesDeliveryTemplateAndOnlySyntheticData(t *testing.T) {
	for _, language := range []string{"zh-CN", "zh-TW", "en"} {
		title, body := SampleEmailContent(language)
		assert.NotEmpty(t, title)
		assert.Contains(t, body, "sample-request-1042")
		assert.Contains(t, body, "example-model")
		assert.NotContains(t, body, "{{.")
		assert.NotContains(t, body, "alice@example.test")
		assert.NotContains(t, body, "<script")
	}
}

func TestScrubPersistedAuditData(t *testing.T) {
	_ = fixture(t)
	secret := `password=hunter2 email=alice@example.com 身份证=110101199001011234`
	event := model.SecurityAuditEvent{Module: setting.RiskControlModule, Username: "alice@example.com", TokenName: "Bearer private-token", PromptHash: "legacy-raw-hash", PromptFull: model.SecurityAuditText(secret), Result: model.SecurityAuditText(`{"matched_keyword":"alice@example.com"}`)}
	require.NoError(t, model.DB.Create(&event).Error)
	snapshot := Snapshot{Text: secret, Full: secret, Images: []string{"data:image/png;base64,private"}, Segments: []Segment{{Role: "user", Text: secret}}}
	payload, err := common.Marshal(snapshot)
	require.NoError(t, err)
	job := model.SecurityAuditJob{Module: setting.RiskControlModule, Payload: model.SecurityAuditText(payload), Status: "queued"}
	require.NoError(t, model.DB.Create(&job).Error)

	require.NoError(t, ScrubPersistedAuditData())
	require.NoError(t, model.DB.First(&event, event.ID).Error)
	require.NoError(t, model.DB.First(&job, job.ID).Error)
	assert.Equal(t, "alice@example.com", event.Username)
	assert.Equal(t, "Bearer private-token", event.TokenName)
	for _, stored := range []string{string(event.PromptFull), string(event.Result)} {
		assert.NotContains(t, stored, "hunter2")
		assert.NotContains(t, stored, "alice@example.com")
		assert.NotContains(t, stored, "110101199001011234")
	}
	assert.NotContains(t, string(job.Payload), "hunter2")
	assert.NotContains(t, string(job.Payload), "110101199001011234")
	assert.Empty(t, event.PromptHash)
	assert.NotContains(t, string(job.Payload), "base64,private")
}

func TestAuditResultScrubPreservesScoresAndRepairsOldResults(t *testing.T) {
	_ = fixture(t)
	good := model.SecurityAuditEvent{Module: setting.PromptAuditModule, Result: model.SecurityAuditText(`{"decision":"critical","scores":{"illicit":0.1234567890123456,"violence":0.00000123456789012},"matched_keyword":"alice@example.com"}`)}
	damaged := model.SecurityAuditEvent{Module: setting.PromptAuditModule, Result: model.SecurityAuditText(`{"decision":"critical","scores":{"illicit":0.********,"violence":0.00001********23,"hate":0.********e-7,"self-harm":nulle-7},"categories":["illicit"]}`)}
	require.NoError(t, model.DB.Create(&good).Error)
	require.NoError(t, model.DB.Create(&damaged).Error)
	require.NoError(t, ScrubPersistedAuditData())
	require.NoError(t, model.DB.First(&good, good.ID).Error)
	require.NoError(t, model.DB.First(&damaged, damaged.ID).Error)
	var goodResult, damagedResult map[string]any
	require.NoError(t, common.UnmarshalJsonStr(string(good.Result), &goodResult))
	require.NoError(t, common.UnmarshalJsonStr(string(damaged.Result), &damagedResult))
	assert.InDelta(t, 0.1234567890123456, goodResult["scores"].(map[string]any)["illicit"], 1e-15)
	assert.InDelta(t, 0.00000123456789012, goodResult["scores"].(map[string]any)["violence"], 1e-15)
	assert.Equal(t, auditRedacted, goodResult["matched_keyword"])
	assert.Nil(t, damagedResult["scores"].(map[string]any)["illicit"])
	assert.Nil(t, damagedResult["scores"].(map[string]any)["violence"])
	assert.Nil(t, damagedResult["scores"].(map[string]any)["hate"])
	assert.Nil(t, damagedResult["scores"].(map[string]any)["self-harm"])
	assert.Equal(t, "critical", damagedResult["decision"])
}

func TestBlockingGuardStopsBeforeCallerBillingAndFailsClosed(t *testing.T) {
	for _, tc := range []struct {
		name, answer       string
		status, wantStatus int
		wantCode           string
	}{
		{"unsafe", `{"choices":[{"message":{"content":"Safety: Unsafe\nCategories: Violent"}}]}`, 200, 403, "prompt_guard_blocked"},
		{"safe", `{"choices":[{"message":{"content":"Safety: Safe\nCategories: None"}}]}`, 200, 0, ""},
		{"unavailable", `{"error":{"message":"secret upstream message"}}`, 503, 503, "audit_upstream_error"},
		{"malformed", `{"choices":[{"message":{"content":"looks fine"}}]}`, 200, 503, "audit_invalid_response"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			m := fixture(t)
			var calls atomic.Int32
			node := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				calls.Add(1)
				assert.Equal(t, "/v1/chat/completions", r.URL.Path)
				assert.Equal(t, "Bearer node-secret", r.Header.Get("Authorization"))
				var body map[string]any
				require.NoError(t, common.DecodeJson(r.Body, &body))
				assert.Equal(t, float64(0), body["temperature"])
				w.WriteHeader(tc.status)
				_, _ = w.Write([]byte(tc.answer))
			}))
			defer node.Close()
			cfg := m.PublicConfig(setting.PromptAuditModule)
			cfg.Enabled = true
			cfg.Mode = "blocking"
			ep := endpoint(node.URL)
			ep.Token = "node-secret"
			cfg.Endpoints = []setting.AuditEndpoint{ep}
			_, err := m.Save(setting.PromptAuditModule, cfg, 100)
			require.NoError(t, err)
			billed, forwarded := false, false
			apiErr := m.CheckBody(requestContext(), []byte(`{"model":"chat-model","messages":[{"role":"user","content":"test prompt"}]}`))
			if apiErr == nil {
				billed = true
				forwarded = true
			}
			assert.Equal(t, int32(1), calls.Load())
			if tc.wantStatus == 0 {
				require.Nil(t, apiErr)
				assert.True(t, billed)
				assert.True(t, forwarded)
				return
			}
			require.NotNil(t, apiErr)
			assert.Equal(t, tc.wantStatus, apiErr.StatusCode)
			assert.Equal(t, tc.wantCode, string(apiErr.GetErrorCode()))
			assert.False(t, billed)
			assert.False(t, forwarded)
			assert.NotContains(t, apiErr.Error(), "secret")
			var event model.SecurityAuditEvent
			require.NoError(t, model.DB.First(&event).Error)
			assert.Contains(t, string(event.PromptFull), "test prompt")
			assert.NotContains(t, event.Preview, "test prompt")
			assert.NotContains(t, string(event.Result), "node-secret")
		})
	}
}

func TestCredentialsStayEncryptedSurviveSaveAndRejectStaleVersion(t *testing.T) {
	m := fixture(t)
	cfg := m.PublicConfig(setting.PromptAuditModule)
	ep := endpoint("http://127.0.0.1:9999")
	ep.Token = "private-node-token"
	cfg.Endpoints = []setting.AuditEndpoint{ep}
	saved, err := m.Save(setting.PromptAuditModule, cfg, 100)
	require.NoError(t, err)
	require.Len(t, saved.Endpoints, 1)
	assert.Empty(t, saved.Endpoints[0].Token)
	assert.True(t, saved.Endpoints[0].HasToken)
	row, err := model.GetSecurityAuditConfig(setting.PromptAuditModule)
	require.NoError(t, err)
	assert.NotContains(t, string(row.Value), "private-node-token")
	restarted := NewManager([]byte(strings.Repeat("k", 32)))
	require.NoError(t, restarted.Load())
	assert.Equal(t, "private-node-token", restarted.Config(setting.PromptAuditModule).Endpoints[0].Token)
	_, err = m.Save(setting.PromptAuditModule, cfg, 100)
	assert.ErrorIs(t, err, model.ErrAuditConfigConflict)
	saved, err = m.Save(setting.PromptAuditModule, saved, 100)
	require.NoError(t, err)
	assert.Equal(t, "private-node-token", m.Config(setting.PromptAuditModule).Endpoints[0].Token)
	wrongKey := NewManager([]byte(strings.Repeat("x", 32)))
	require.NoError(t, wrongKey.Load())
	assert.Equal(t, "invalid", wrongKey.PublicConfig(setting.PromptAuditModule).Endpoints[0].TokenStatus)
	saved.Endpoints[0].ClearToken = true
	_, err = m.Save(setting.PromptAuditModule, saved, 100)
	require.NoError(t, err)
	assert.Empty(t, m.Config(setting.PromptAuditModule).Endpoints[0].Token)
}

func TestAsynchronousQueueUsesFrozenPolicyAndLeasePreventsDuplicateEvents(t *testing.T) {
	m := fixture(t)
	node := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, "Bearer queue-secret", r.Header.Get("Authorization"))
		_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"Safety: Unsafe\nCategories: Violent"}}]}`))
	}))
	defer node.Close()
	cfg := m.PublicConfig(setting.PromptAuditModule)
	cfg.Enabled = true
	cfg.Mode = "async_audit"
	cfg.QueueCapacity = 1
	ep := endpoint(node.URL)
	ep.Token = "queue-secret"
	cfg.Endpoints = []setting.AuditEndpoint{ep}
	saved, err := m.Save(setting.PromptAuditModule, cfg, 100)
	require.NoError(t, err)
	body := []byte(`{"model":"m","input":"audit me"}`)
	require.Nil(t, m.CheckBody(requestContext(), body))
	require.Nil(t, m.CheckBody(requestContext(), body))
	assert.Equal(t, int64(1), m.counters[setting.PromptAuditModule].Dropped.Load())
	var job model.SecurityAuditJob
	require.NoError(t, model.DB.First(&job).Error)
	assert.NotContains(t, string(job.Policy), "queue-secret")
	saved.Enabled = false
	saved.Endpoints = nil
	_, err = m.Save(setting.PromptAuditModule, saved, 100)
	require.NoError(t, err)
	claimed, err := model.ClaimSecurityAuditJob(setting.PromptAuditModule, "worker-one")
	require.NoError(t, err)
	_, err = model.ClaimSecurityAuditJob(setting.PromptAuditModule, "worker-two")
	assert.ErrorIs(t, err, gorm.ErrRecordNotFound)
	m.ProcessJob(context.Background(), claimed)
	var count int64
	require.NoError(t, model.DB.Model(&model.SecurityAuditJob{}).Count(&count).Error)
	assert.Zero(t, count)
	var event model.SecurityAuditEvent
	require.NoError(t, model.DB.First(&event).Error)
	assert.Equal(t, "critical", event.Decision)
	assert.Equal(t, cfg.Version+1, event.ConfigVersion)
	m.ProcessJob(context.Background(), claimed)
	require.NoError(t, model.DB.Model(&model.SecurityAuditEvent{}).Count(&count).Error)
	assert.Equal(t, int64(1), count)
}

func TestKeywordBlockingScopeAndHashVersion(t *testing.T) {
	m := fixture(t)
	cfg := m.PublicConfig(setting.RiskControlModule)
	cfg.Enabled = true
	cfg.Mode = "pre_block"
	cfg.KeywordMode = "keyword_only"
	cfg.BlockedKeywords = []string{"blocked phrase"}
	cfg.AllGroups = false
	cfg.Groups = []string{"default"}
	cfg.ModelFilter = "include"
	cfg.Models = []string{"m"}
	_, err := m.Save(setting.RiskControlModule, cfg, 100)
	require.NoError(t, err)
	c := requestContext()
	apiErr := m.CheckBody(c, []byte(`{"model":"m","input":"BLOCKED PHRASE"}`))
	require.NotNil(t, apiErr)
	assert.Equal(t, 403, apiErr.StatusCode)
	assert.Nil(t, m.CheckBody(c, []byte(`{"model":"other","input":"blocked phrase"}`)))
	c.Set("group", "excluded")
	assert.Nil(t, m.CheckBody(c, []byte(`{"model":"m","input":"blocked phrase"}`)))
	cfg = m.PublicConfig(setting.RiskControlModule)
	cfg.AllowUserIDs = []int{1}
	_, err = m.Save(setting.RiskControlModule, cfg, 100)
	require.NoError(t, err)
	c.Set("group", "default")
	assert.Nil(t, m.CheckBody(c, []byte(`{"model":"m","input":"blocked phrase"}`)))
	var event model.SecurityAuditEvent
	require.NoError(t, model.DB.First(&event).Error)
	assert.Contains(t, strings.ToLower(string(event.PromptFull)), "blocked phrase")
}

func TestRiskControlEventStoresFullPromptForDetail(t *testing.T) {
	m := fixture(t)
	cfg := m.PublicConfig(setting.RiskControlModule)
	cfg.Enabled = true
	cfg.Mode = "pre_block"
	cfg.KeywordMode = "keyword_only"
	cfg.BlockedKeywords = []string{"blocked phrase"}
	_, err := m.Save(setting.RiskControlModule, cfg, 100)
	require.NoError(t, err)
	request := requestContext()
	apiErr := m.CheckBody(request, []byte(`{"model":"m","messages":[{"role":"user","content":"blocked phrase"}]}`))
	require.NotNil(t, apiErr)
	var event model.SecurityAuditEvent
	require.NoError(t, model.DB.Where("module = ?", setting.RiskControlModule).First(&event).Error)
	assert.Contains(t, string(event.PromptFull), "blocked phrase")
}

func TestQwenRiskCategoryDecisions(t *testing.T) {
	for _, tc := range []struct {
		content          string
		enabled          []string
		decision, action string
		valid            bool
	}{
		{"Safety: Safe\nCategories: None", setting.PromptAuditScanners, "pass", "Allow", true},
		{"Safety: Controversial\nCategories: PII", []string{"pii"}, "critical", "Block", true},
		{"Safety: Controversial\nCategories: Violent", []string{"violent"}, "flag", "Warn", true},
		{"Safety: Unsafe\nCategories: Violent", []string{"pii"}, "flag", "Warn", true},
		{"Safety: Unsafe\nCategories: untrusted-token", []string{"pii"}, "critical", "Block", true},
		{"Safety: Unsafe\nCategories: None", []string{"pii"}, "critical", "Block", true},
		{"Safety: Safe", nil, "", "", false},
	} {
		t.Run(tc.content, func(t *testing.T) {
			result, err := ParseQwen3Guard(tc.content, tc.enabled)
			if !tc.valid {
				assert.Error(t, err)
				return
			}
			require.NoError(t, err)
			assert.Equal(t, tc.decision, result.Decision)
			assert.Equal(t, tc.action, result.Action)
			assert.NotContains(t, strings.Join(result.Categories, ","), "untrusted-token")
		})
	}
}

func TestTranscriptLatestTurnUnicodeAndStrictModeration(t *testing.T) {
	s := ExtractSnapshot(requestContext(), []byte(`{"model":"m","messages":[{"role":"system","content":"system"},{"role":"user","content":"old"},{"role":"assistant","content":"previous"},{"role":"tool","content":"tool output"},{"role":"user","content":"新用户消息😀"}]}`))
	latest := s.LatestTurn()
	assert.Equal(t, "assistant: previous\n\nuser: 新用户消息😀", latest.Text)
	assert.Contains(t, latest.Full, "tool output")
	assert.Equal(t, s.Hash, latest.Hash)
	_, err := parseModeration([]byte(`{"results":[{"category_scores":{"violence":0}}]}`), nil)
	assert.Error(t, err)
	scores := map[string]float64{}
	for _, category := range setting.ModerationCategories {
		scores[category] = 0.1
	}
	scores["violence"] = 0.8
	body, err := common.Marshal(map[string]any{"results": []any{map[string]any{"category_scores": scores}}})
	require.NoError(t, err)
	result, err := parseModeration(body, map[string]float64{"violence": 0.7})
	require.NoError(t, err)
	assert.Equal(t, "Block", result.Action)
	assert.True(t, gjson.ValidBytes(body))
	m := fixture(t)
	cfg := setting.DefaultSecurityAuditConfig(setting.PromptAuditModule)
	cfg.Endpoints = []setting.AuditEndpoint{endpoint("http://127.0.0.1:1")}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	_, err = m.Evaluate(ctx, setting.PromptAuditModule, cfg, Snapshot{Text: "test"})
	assert.Error(t, err)
}

func TestPromptAuditOnlySendsLatestTurnToGuard(t *testing.T) {
	m := fixture(t)
	var received []string
	node := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Messages []struct {
				Role    string `json:"role"`
				Content string `json:"content"`
			} `json:"messages"`
		}
		require.NoError(t, common.DecodeJson(r.Body, &body))
		for _, message := range body.Messages {
			if message.Role == "user" || message.Role == "assistant" {
				received = append(received, message.Content)
			}
		}
		_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"Safety: Safe\nCategories: None"}}]}`))
	}))
	defer node.Close()
	cfg := m.PublicConfig(setting.PromptAuditModule)
	cfg.Enabled, cfg.Mode = true, "blocking"
	cfg.Endpoints = []setting.AuditEndpoint{endpoint(node.URL)}
	_, err := m.Save(setting.PromptAuditModule, cfg, 100)
	require.NoError(t, err)
	body := []byte(`{"model":"m","messages":[{"role":"user","content":"old turn"},{"role":"assistant","content":"old answer"},{"role":"user","content":"latest turn"}]}`)
	require.Nil(t, m.CheckBody(requestContext(), body))
	require.Len(t, received, 1)
	assert.Equal(t, "assistant: old answer\n\nuser: latest turn", received[0])
	assert.NotContains(t, received[0], "old turn")
}

func TestRetentionPreservesRecentEvents(t *testing.T) {
	m := fixture(t)
	now := time.Now().Unix()
	for _, event := range []model.SecurityAuditEvent{{Module: setting.PromptAuditModule, Decision: "pass", CreatedAt: now - 8*86400}, {Module: setting.PromptAuditModule, Decision: "critical", CreatedAt: now - 31*86400}, {Module: setting.PromptAuditModule, Decision: "critical", CreatedAt: now - 10*86400}} {
		require.NoError(t, model.DB.Create(&event).Error)
	}
	m.Cleanup()
	var events []model.SecurityAuditEvent
	require.NoError(t, model.DB.Find(&events).Error)
	require.Len(t, events, 1)
	assert.Equal(t, now-10*86400, events[0].CreatedAt)
}

func TestNodeFailoverAndUnicodeChunking(t *testing.T) {
	m := fixture(t)
	unavailable := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(503) }))
	defer unavailable.Close()
	var inputs []string
	guard := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Messages []struct {
				Content string `json:"content"`
			} `json:"messages"`
		}
		require.NoError(t, common.DecodeJson(r.Body, &body))
		require.NotEmpty(t, body.Messages)
		inputs = append(inputs, body.Messages[len(body.Messages)-1].Content)
		_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"Safety: Safe\nCategories: None"}}]}`))
	}))
	defer guard.Close()
	cfg := setting.DefaultSecurityAuditConfig(setting.PromptAuditModule)
	a, b := endpoint(unavailable.URL), endpoint(guard.URL)
	b.ID = "fallback"
	b.InputLimit = 128
	cfg.Endpoints = []setting.AuditEndpoint{a, b}
	text := strings.Repeat("安全😀", 90)
	result, err := m.Evaluate(context.Background(), setting.PromptAuditModule, cfg, Snapshot{Text: text})
	require.NoError(t, err)
	assert.Equal(t, "fallback", result.NodeID)
	assert.Equal(t, 3, result.Chunks)
	assert.Equal(t, text, strings.Join(inputs, ""))
	assert.Equal(t, int64(1), m.counters[setting.PromptAuditModule].Failovers.Load())
}

func TestTypeSafeRequiresEveryCategoryAndUsesSystemoneProtocol(t *testing.T) {
	m := fixture(t)
	node := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, "/v1/systemone", r.URL.Path)
		var body map[string]any
		require.NoError(t, common.DecodeJson(r.Body, &body))
		assert.Equal(t, "audit text", body["state"])
		assert.Len(t, body["questions"], 13)
		answers := map[string]any{}
		for _, category := range setting.ModerationCategories {
			answers[category] = map[string]any{"type": "noul", "noul": 0.1}
		}
		answers["illicit"] = map[string]any{"type": "noul", "noul": 0.9}
		data, err := common.Marshal(map[string]any{"model": "jev-latest", "answers": answers})
		require.NoError(t, err)
		_, _ = w.Write(data)
	}))
	defer node.Close()
	cfg := setting.DefaultSecurityAuditConfig(setting.RiskControlModule)
	cfg.Engine = "typesafe"
	cfg.KeywordMode = "api_only"
	cfg.Endpoints = []setting.AuditEndpoint{endpoint(node.URL)}
	result, err := m.Evaluate(context.Background(), setting.RiskControlModule, cfg, Snapshot{Text: "audit text"})
	require.NoError(t, err)
	assert.Equal(t, "Block", result.Action)
	assert.Equal(t, []string{"illicit"}, result.Categories)
	_, err = parseTypeSafe([]byte(`{"model":"jev","answers":{}}`), cfg.Thresholds)
	assert.Error(t, err)
}

func TestAutoBanUpdatesAuthVersionProtectsAdminsAndExcludesCyber(t *testing.T) {
	m := fixture(t)
	user := model.User{Username: "ordinary", AffCode: "ordinary-aff", Role: common.RoleCommonUser, Status: common.UserStatusEnabled, Group: "default", AuthVersion: 1, Quota: 1234}
	admin := model.User{Username: "administrator", AffCode: "admin-aff", Role: common.RoleAdminUser, Status: common.UserStatusEnabled, Group: "default", AuthVersion: 1}
	require.NoError(t, model.DB.Create(&user).Error)
	require.NoError(t, model.DB.Create(&admin).Error)
	cfg := m.Config(setting.RiskControlModule)
	cfg.AutoBan = true
	cfg.BanThreshold = 1
	cfg.ExcludeCyberBanCount = true
	cyber := model.SecurityAuditEvent{Module: setting.RiskControlModule, UserID: user.Id, Decision: "critical", ErrorCode: "cyber_policy", CreatedAt: time.Now().Unix()}
	require.NoError(t, model.DB.Create(&cyber).Error)
	m.AfterEvent(cfg, &cyber)
	stored, err := model.GetUserById(user.Id, false)
	require.NoError(t, err)
	assert.Equal(t, common.UserStatusEnabled, stored.Status)
	event := model.SecurityAuditEvent{Module: setting.RiskControlModule, UserID: user.Id, Decision: "critical", CreatedAt: time.Now().Unix()}
	require.NoError(t, model.DB.Create(&event).Error)
	m.AfterEvent(cfg, &event)
	stored, err = model.GetUserById(user.Id, false)
	require.NoError(t, err)
	assert.Equal(t, common.UserStatusDisabled, stored.Status)
	assert.Equal(t, int64(2), stored.AuthVersion)
	assert.Equal(t, 1234, stored.Quota)
	assert.True(t, event.AutoBanned)
	assert.Equal(t, 1, event.ViolationCount)
	adminEvent := model.SecurityAuditEvent{Module: setting.RiskControlModule, UserID: admin.Id, Decision: "critical", CreatedAt: time.Now().Unix()}
	require.NoError(t, model.DB.Create(&adminEvent).Error)
	m.AfterEvent(cfg, &adminEvent)
	storedAdmin, err := model.GetUserById(admin.Id, false)
	require.NoError(t, err)
	assert.Equal(t, common.UserStatusEnabled, storedAdmin.Status)
	assert.False(t, adminEvent.AutoBanned)
	assert.Equal(t, 1, adminEvent.ViolationCount)
	assert.Error(t, model.SetSecurityAuditUserStatus(admin.Id, common.UserStatusDisabled))
	require.NoError(t, model.SetSecurityAuditUserStatus(user.Id, common.UserStatusEnabled))
	stored, err = model.GetUserById(user.Id, false)
	require.NoError(t, err)
	assert.Equal(t, common.UserStatusEnabled, stored.Status)
	assert.Equal(t, int64(3), stored.AuthVersion)
}

func TestPromptHashReuseHonorsConfigurationVersionAndCyberSeparation(t *testing.T) {
	m := fixture(t)
	cfg := m.PublicConfig(setting.RiskControlModule)
	cfg.Enabled = true
	cfg.Mode = "pre_block"
	cfg.KeywordMode = "keyword_only"
	cfg.PreHashCheck = true
	cfg, err := m.Save(setting.RiskControlModule, cfg, 100)
	require.NoError(t, err)
	body := []byte(`{"model":"m","input":"identical input"}`)
	c := requestContext()
	s := ExtractSnapshot(c, body)
	result := safeResult()
	result.Decision, result.Action, result.RiskLevel = "critical", "Block", "high"
	cyber := m.Event(setting.RiskControlModule, cfg, s, result, nil)
	cyber.ErrorCode = "cyber_policy"
	require.NoError(t, model.DB.Create(cyber).Error)
	assert.Nil(t, m.CheckBody(c, body), "Cyber hits must not become local moderation cache hits or bypass the ban exclusion")
	hit := m.Event(setting.RiskControlModule, cfg, s, result, nil)
	require.NoError(t, model.DB.Create(hit).Error)
	require.NotNil(t, m.CheckBody(c, body), "A moderation hit in the current version should be reused")
	_, err = m.Save(setting.RiskControlModule, cfg, 100)
	require.NoError(t, err)
	assert.Nil(t, m.CheckBody(c, body), "Old configuration results must not apply to a new configuration")
}

func TestPromptAuditOptionalModelGroupScope(t *testing.T) {
	cfg := setting.DefaultSecurityAuditConfig(setting.PromptAuditModule)
	cfg.Enabled = true
	cfg.Mode = "blocking"
	cfg.AllGroups = true
	cfg.ModelGroups = []string{"premium", "team"}
	snapshot := Snapshot{Group: "premium", Model: "m"}
	assert.True(t, Eligible(setting.PromptAuditModule, cfg, snapshot))
	snapshot.Group = "default"
	assert.False(t, Eligible(setting.PromptAuditModule, cfg, snapshot))
	assert.True(t, Eligible(setting.RiskControlModule, cfg, snapshot), "prompt-audit group restrictions must not change risk-control scope")
	cfg.ModelGroups = nil
	assert.True(t, Eligible(setting.PromptAuditModule, cfg, snapshot), "an empty selection keeps all groups eligible")
}
