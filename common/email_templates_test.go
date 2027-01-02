package common

import (
	htmltemplate "html/template"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestNormalizeEmailTemplateLanguageUsesChineseOrEnglishFallback(t *testing.T) {
	tests := []struct {
		input string
		want  string
	}{
		{input: "zh-CN", want: "zh-CN"},
		{input: "zh", want: "zh-CN"},
		{input: "zh-Hans", want: "zh-CN"},
		{input: "zh-TW", want: "zh-TW"},
		{input: "zhTW", want: "zh-TW"},
		{input: "zh-Hant", want: "zh-TW"},
		{input: "en", want: "en"},
		{input: "ja", want: "en"},
		{input: "fr-FR", want: "en"},
	}
	for _, test := range tests {
		t.Run(test.input, func(t *testing.T) {
			assert.Equal(t, test.want, NormalizeEmailTemplateLanguage(test.input))
		})
	}
}

func TestResolveEmailTemplateLanguageUsesConfiguredSourceLanguageGroups(t *testing.T) {
	previous := OptionMap
	OptionMapRWMutex.Lock()
	OptionMap = map[string]string{}
	OptionMapRWMutex.Unlock()
	t.Cleanup(func() {
		OptionMapRWMutex.Lock()
		OptionMap = previous
		OptionMapRWMutex.Unlock()
	})

	assert.Equal(t, "zh-CN", ResolveEmailTemplateLanguage("zh-CN"))
	assert.Equal(t, "zh-TW", ResolveEmailTemplateLanguage("zh-TW"))
	assert.Equal(t, "en", ResolveEmailTemplateLanguage("fr-FR"))

	policy := EmailLanguagePolicy{
		SimplifiedChinese:  "en",
		TraditionalChinese: "zh-CN",
		EnglishAndOther:    "zh-TW",
	}
	data, err := Marshal(policy)
	require.NoError(t, err)
	OptionMapRWMutex.Lock()
	OptionMap[EmailLanguagePolicyOptionKey] = string(data)
	OptionMapRWMutex.Unlock()

	assert.Equal(t, "en", ResolveEmailTemplateLanguage("zh-CN"))
	assert.Equal(t, "zh-CN", ResolveEmailTemplateLanguage("zh-TW"))
	assert.Equal(t, "zh-TW", ResolveEmailTemplateLanguage("en"))
	assert.Equal(t, "zh-TW", ResolveEmailTemplateLanguage("ja-JP"))
}

func TestRenderEmailTemplateUsesResolvedDeliveryLanguage(t *testing.T) {
	previous := OptionMap
	OptionMapRWMutex.Lock()
	OptionMap = map[string]string{}
	OptionMapRWMutex.Unlock()
	t.Cleanup(func() {
		OptionMapRWMutex.Lock()
		OptionMap = previous
		OptionMapRWMutex.Unlock()
	})

	policy := EmailLanguagePolicy{
		SimplifiedChinese:  "en",
		TraditionalChinese: "zh-CN",
		EnglishAndOther:    "zh-TW",
	}
	data, err := Marshal(policy)
	require.NoError(t, err)
	OptionMapRWMutex.Lock()
	OptionMap[EmailLanguagePolicyOptionKey] = string(data)
	OptionMapRWMutex.Unlock()

	language := ResolveEmailTemplateLanguage("zh-CN")
	subject, body, err := RenderEmailTemplate(EmailTemplateVerification, language, SampleEmailTemplateValues(EmailTemplateVerification, language))
	require.NoError(t, err)
	assert.Contains(t, subject, "Verify your email address")
	assert.Contains(t, body, "Enter this one-time code")
}

func TestDefaultEmailTemplateRendersEscapedValues(t *testing.T) {
	for _, language := range []string{"en", "zh-CN", "zh-TW"} {
		t.Run(language, func(t *testing.T) {
			item := defaultEmailTemplate(EmailTemplateVerification, language)
			subject, body, err := renderEmailTemplate(item, SampleEmailTemplateValues(item.Event, item.Language))
			require.NoError(t, err)
			assert.NotEmpty(t, subject)
			assert.Contains(t, body, "482916")
			assert.Contains(t, body, "https://example.com/logo.png")
		})
	}

	values := SampleEmailTemplateValues(EmailTemplateVerification, "en")
	values["Code"] = `<img src=x onerror=alert(1)>`
	_, body, err := renderEmailTemplate(defaultEmailTemplate(EmailTemplateVerification, "en"), values)
	require.NoError(t, err)
	assert.Contains(t, body, "&lt;img src=x onerror=alert(1)&gt;")
	assert.NotContains(t, body, `<img src=x onerror=alert(1)>`)
}

func TestDefaultTicketUpdateEmailTemplateRendersTicketDetails(t *testing.T) {
	item := defaultEmailTemplate(EmailTemplateTicketUpdate, "zh-CN")
	subject, body, err := renderEmailTemplate(item, SampleEmailTemplateValues(item.Event, item.Language))
	require.NoError(t, err)
	assert.Contains(t, subject, "示例服务")
	assert.Contains(t, subject, "T-1042")
	assert.Contains(t, body, "示例支持工单")
	assert.Contains(t, body, "处理中")
	assert.Contains(t, body, "https://example.com/console/ticket/T-1042")
}

func TestEmailTemplatePackIncludesDedicatedWalletEvents(t *testing.T) {
	config := EmailTemplateConfig{Templates: DefaultEmailTemplates()}
	require.NoError(t, PrepareEmailTemplateConfig(&config, 0))
	assert.Len(t, EmailTemplateEvents(), 15)
	assert.Len(t, config.Templates, 45)
	for _, event := range []string{"topup_credited", "affiliate_commission", "affiliate_withdrawal", "quota_time_warning"} {
		for _, language := range []string{"zh-CN", "zh-TW", "en"} {
			assert.Contains(t, config.Templates, defaultEmailTemplate(event, language))
		}
	}
}

func TestWalletEmailTemplateMasksLegacyFieldsEvenInFullContext(t *testing.T) {
	for _, tc := range []struct{ event, legacy, want string }{
		{EmailTemplateAffiliateCommission, "{{.Invitee}}/{{.TradeNo}}/{{.TopUpAmount}}", "受邀用户/—/—"},
		{EmailTemplateAffiliateWithdrawal, "{{.WithdrawalID}}/{{.ReviewNote}}", "—/—"},
	} {
		item := defaultEmailTemplate(tc.event, "zh-CN")
		item.Subject += " " + tc.legacy
		item.HTML += tc.legacy + "{{.}}"
		values := SampleEmailTemplateValues(tc.event, item.Language)
		for _, key := range []string{"Invitee", "TradeNo", "TopUpAmount", "WithdrawalID", "ReviewNote", "UserID", "Email"} {
			values[key] = "private-data"
		}
		subject, body, err := RenderEmailTemplateDraft(item, values)
		require.NoError(t, err)
		assert.Contains(t, subject, tc.want)
		assert.Contains(t, body, tc.want)
		assert.NotContains(t, subject+body, "private-data")
	}
}

func TestSecurityAuditTemplatePreservesServerRenderedAuditHTML(t *testing.T) {
	item := defaultEmailTemplate(EmailTemplateSecurityAudit, "en")
	values := SampleEmailTemplateValues(item.Event, item.Language)
	values["Title"] = "Security review notice"
	values["Content"] = htmltemplate.HTML(`<html><body><p>Audit Code: AUDIT-403</p></body></html>`)
	subject, body, err := renderEmailTemplate(item, values)
	require.NoError(t, err)
	assert.Equal(t, "Security review notice", subject)
	assert.Contains(t, body, `<p>Audit Code: AUDIT-403</p>`)
}

func TestEmailTemplateBatchReportsMissingVariablesWithoutLosingTheEvent(t *testing.T) {
	config := EmailTemplateConfig{Revision: 4, Templates: DefaultEmailTemplates()}
	require.NoError(t, PrepareEmailTemplateConfig(&config, 4))
	bad := defaultEmailTemplate(EmailTemplatePasswordReset, "zh-CN")
	bad.HTML = "<p>{{.Code}}</p>"
	for i, item := range config.Templates {
		if item.Event == bad.Event && item.Language == bad.Language {
			config.Templates[i] = bad
		}
	}
	err := PrepareEmailTemplateConfig(&config, 5)
	var message *Message
	require.ErrorAs(t, err, &message)
	assert.Equal(t, "password_reset", message.Params["event"])
	assert.Equal(t, "zh-CN", message.Params["language"])
	assert.Equal(t, "{{.Link}}, {{.Minutes}}", message.Params["variables"])
	assert.Equal(t, uint64(5), config.Revision)
	_, _, err = RenderEmailTemplateDraft(bad, SampleEmailTemplateValues(bad.Event, bad.Language))
	require.ErrorAs(t, err, &message)
	assert.Equal(t, "{{.Link}}, {{.Minutes}}", message.Params["variables"])
}

func TestEmailTemplatesCanOnlyPreviewFieldsAvailableAtDelivery(t *testing.T) {
	for _, tc := range []struct{ event, invalid string }{
		{EmailTemplateVerification, "{{.Link}}"},
		{EmailTemplateSecurityAudit, "{{.LogoURL}}"},
		{EmailTemplateUserNotification, "{{.TicketID}}"},
	} {
		item := defaultEmailTemplate(tc.event, "zh-CN")
		item.HTML += tc.invalid
		_, _, err := RenderEmailTemplateDraft(item, SampleEmailTemplateValues(item.Event, item.Language))
		require.Error(t, err, tc.event)
	}
}

func TestEmailTemplatePackHasCompleteStandaloneDocuments(t *testing.T) {
	for _, item := range DefaultEmailTemplates() {
		t.Run(item.Event+"/"+item.Language, func(t *testing.T) {
			values := SampleEmailTemplateValues(item.Event, item.Language)
			subject, body, err := RenderEmailTemplateDraft(item, values)
			require.NoError(t, err)
			assert.NotEmpty(t, subject)
			assert.LessOrEqual(t, len(item.HTML), 64<<10)
			assert.Equal(t, 1, strings.Count(body, "<html"))
			assert.Equal(t, 1, strings.Count(body, "</html>"))
			assert.NotContains(t, body, "{{.")
			if item.Event == EmailTemplateSecurityAudit {
				assert.Equal(t, string(values["Content"].(htmltemplate.HTML)), body)
				return
			}
			assert.Contains(t, body, `alt="`)
			assert.Contains(t, body, `src="https://example.com/logo.png"`)
			assert.Contains(t, body, `width="100%"`)
			assert.NotContains(t, body, "<script")
			assert.NotContains(t, body, "<link ")
		})
	}
}

func TestEmailTemplateDraftAllowsSpacedFieldActions(t *testing.T) {
	item := defaultEmailTemplate(EmailTemplateVerification, "zh-CN")
	item.Subject = "{{ .SystemName }} 验证码"
	item.HTML = "<strong>{{- .Code -}}</strong> {{ .Minutes }} 分钟"
	subject, html, err := RenderEmailTemplateDraft(item, SampleEmailTemplateValues(item.Event, item.Language))
	require.NoError(t, err)
	assert.Equal(t, "示例服务 验证码", subject)
	assert.Equal(t, "<strong>482916</strong> 10 分钟", html)
}

func TestPrepareEmailTemplateConfigRejectsMissingRequiredVariableAndDuplicate(t *testing.T) {
	defaultTemplate := defaultEmailTemplate(EmailTemplateVerification, "en")
	config := EmailTemplateConfig{Revision: 4, Templates: []EmailTemplate{defaultTemplate}}
	require.NoError(t, PrepareEmailTemplateConfig(&config, 4))
	assert.Equal(t, uint64(5), config.Revision)

	missing := defaultTemplate
	missing.HTML = strings.ReplaceAll(missing.HTML, `{{.Code}}`, "removed")
	assert.Error(t, PrepareEmailTemplateConfig(&EmailTemplateConfig{Revision: 0, Templates: []EmailTemplate{missing}}, 0))

	duplicate := EmailTemplateConfig{Revision: 0, Templates: []EmailTemplate{defaultTemplate, defaultTemplate}}
	assert.Error(t, PrepareEmailTemplateConfig(&duplicate, 0))
	assert.Error(t, PrepareEmailTemplateConfig(&EmailTemplateConfig{Revision: 3, Templates: []EmailTemplate{defaultTemplate}}, 4))
}

func TestRenderEmailTemplateRejectsUnsafeLinkAndUnknownEvent(t *testing.T) {
	values := SampleEmailTemplateValues(EmailTemplatePasswordReset, "en")
	values["Link"] = "javascript:alert(1)"
	subject, body, err := renderEmailTemplate(defaultEmailTemplate(EmailTemplatePasswordReset, "en"), values)
	require.NoError(t, err)
	assert.NotEmpty(t, subject)
	assert.NotContains(t, body, `href="javascript:alert(1)"`)
	assert.Contains(t, body, "ZgotmplZ")

	_, _, err = RenderEmailTemplate("unknown-event", "en", map[string]any{})
	assert.Error(t, err)
}

func TestRenderEmailTemplateSanitizesAndBoundsDynamicSubjectValues(t *testing.T) {
	values := SampleEmailTemplateValues(EmailTemplateUserNotification, "zh-CN")
	values["Title"] = "通知\r\nBcc: attacker@example.test" + strings.Repeat("很长", 300)
	subject, _, err := renderEmailTemplate(defaultEmailTemplate(EmailTemplateUserNotification, "zh-CN"), values)
	require.NoError(t, err)
	assert.NotContains(t, subject, "\r")
	assert.NotContains(t, subject, "\n")
	assert.LessOrEqual(t, len([]rune(subject)), 250)
}

func TestEmailTemplateSnapshotMergesStoredOverridesAndDefaults(t *testing.T) {
	previous := OptionMap
	OptionMapRWMutex.Lock()
	OptionMap = make(map[string]string)
	OptionMapRWMutex.Unlock()
	t.Cleanup(func() {
		OptionMapRWMutex.Lock()
		OptionMap = previous
		OptionMapRWMutex.Unlock()
	})

	override := defaultEmailTemplate(EmailTemplateVerification, "en")
	override.Subject = "Custom {{.SystemName}} verification"
	data, err := Marshal(EmailTemplateConfig{Revision: 7, Templates: []EmailTemplate{override}})
	require.NoError(t, err)
	OptionMapRWMutex.Lock()
	OptionMap[EmailTemplateOptionKey] = string(data)
	OptionMapRWMutex.Unlock()

	snapshot, err := GetEmailTemplateSnapshot()
	require.NoError(t, err)
	assert.Equal(t, uint64(7), snapshot.Revision)
	assert.Len(t, snapshot.Templates, len(EmailTemplateEvents())*3)
	assert.Equal(t, override.Subject, snapshot.Templates[0].Subject)
	assert.Len(t, snapshot.Defaults, len(EmailTemplateEvents())*3)

	generic := defaultEmailTemplate(EmailTemplateUserNotification, "zh-CN")
	generic.Subject = "自定义 {{.Title}}"
	dedicated := defaultEmailTemplate(EmailTemplateAffiliateCommission, "zh-CN")
	data, err = Marshal(EmailTemplateConfig{Templates: []EmailTemplate{generic, dedicated}})
	require.NoError(t, err)
	OptionMapRWMutex.Lock()
	OptionMap[EmailTemplateOptionKey] = string(data)
	OptionMapRWMutex.Unlock()
	snapshot, err = GetEmailTemplateSnapshot()
	require.NoError(t, err)
	assert.Equal(t, map[string][]string{
		EmailTemplateTopUpCredited:       {"zh-CN"},
		EmailTemplateAffiliateWithdrawal: {"zh-CN"},
		EmailTemplateQuotaTimeWarning:    {"zh-CN"},
	}, snapshot.Inherited)
	values := SampleEmailTemplateValues(EmailTemplateTopUpCredited, "zh-CN")
	values["Title"], values["Content"] = "充值到账", "已收到付款"
	subject, body, err := RenderEmailTemplate(EmailTemplateTopUpCredited, "zh-CN", values)
	require.NoError(t, err)
	assert.Equal(t, "自定义 充值到账", subject)
	assert.Contains(t, body, "已收到付款")
}
