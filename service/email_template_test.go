package service

import (
	"html"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestResolveEmailLogoURL(t *testing.T) {
	tests := []struct {
		name     string
		logoURL  string
		baseURL  string
		expected string
	}{
		{name: "absolute URL", logoURL: "https://cdn.example.com/brand.svg", baseURL: "https://site.example.com", expected: "https://cdn.example.com/brand.svg"},
		{name: "root relative URL", logoURL: "/assets/logo.png", baseURL: "https://site.example.com/base", expected: "https://site.example.com/assets/logo.png"},
		{name: "path relative URL", logoURL: "assets/logo.png", baseURL: "https://site.example.com", expected: "https://site.example.com/assets/logo.png"},
		{name: "invalid base URL", logoURL: "/assets/logo.png", baseURL: "not a URL", expected: ""},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			require.Equal(t, test.expected, ResolveEmailLogoURL(test.logoURL, test.baseURL))
		})
	}
}

func TestRenderSiteEmailTemplateUsesConfiguredFaviconAsBrandMark(t *testing.T) {
	previousFavicon := common.Favicon
	common.Favicon = "/uploads/favicon/site.png?v=2"
	t.Cleanup(func() { common.Favicon = previousFavicon })

	_, content := RenderSiteEmailTemplate(common.EmailTemplateVerification, "en", "Example", "/uploads/logo/full-logo.png", "https://site.example.com", map[string]any{
		"SystemName": "Example",
		"Code":       "123456",
		"Minutes":    10,
	})

	require.Contains(t, content, `https://site.example.com/uploads/favicon/site.png?v=2`)
	require.NotContains(t, content, "/uploads/logo/full-logo.png")
}

func TestRenderSiteEmailTemplateUsesAdminMappedLanguageForDelivery(t *testing.T) {
	previous := common.OptionMap
	common.OptionMapRWMutex.Lock()
	common.OptionMap = map[string]string{}
	policy := common.EmailLanguagePolicy{
		SimplifiedChinese:  "en",
		TraditionalChinese: "zh-CN",
		EnglishAndOther:    "zh-TW",
	}
	data, err := common.Marshal(policy)
	require.NoError(t, err)
	common.OptionMap[common.EmailLanguagePolicyOptionKey] = string(data)
	common.OptionMapRWMutex.Unlock()
	t.Cleanup(func() {
		common.OptionMapRWMutex.Lock()
		common.OptionMap = previous
		common.OptionMapRWMutex.Unlock()
	})

	subject, content := RenderSiteEmailTemplate(common.EmailTemplateVerification, "zh-CN", "Example", "", "https://site.example.com", map[string]any{
		"Code": "123456", "Minutes": 10,
	})

	assert.Contains(t, subject, "Verify your email address")
	assert.Contains(t, content, "Enter this one-time code")
}

func TestBuildEmailVerificationContentUsesLocalizedSafeTemplate(t *testing.T) {
	require.NoError(t, i18n.Init())

	content := BuildEmailVerificationContent("zh-CN", "Acme & Co", "/logo.png", "<1234>", 15, "https://site.example.com")

	require.Contains(t, content, `lang="zh-Hans"`)
	require.Contains(t, content, "验证您的邮箱地址")
	require.Contains(t, content, "https://site.example.com/logo.png")
	require.Contains(t, content, "Acme &amp; Co")
	require.Contains(t, content, "&lt;1234&gt;")
	require.NotContains(t, content, "<1234>")
	require.Contains(t, content, "15 分钟内有效")
}

func TestBuildPasswordResetContentEscapesLinkAndUsesLocalizedCopy(t *testing.T) {
	require.NoError(t, i18n.Init())

	content := BuildPasswordResetContent("en", "Example", "/logo.png", "https://site.example.com/reset?token=a&next=b", 20, "https://site.example.com")

	require.Contains(t, content, `lang="en"`)
	require.Contains(t, content, "Reset your password")
	require.Contains(t, content, `href="https://site.example.com/reset?token=a&amp;next=b"`)
	require.Contains(t, content, "20 minutes")
	require.NotContains(t, content, "href=\"https://site.example.com/reset?token=a&next=b\"")
	require.True(t, strings.Count(content, "https://site.example.com/reset?token=a&amp;next=b") >= 2)

	unsafeContent := BuildPasswordResetContent("en", "Example", "/logo.png", "javascript:alert(1)", 20, "https://site.example.com")
	require.NotContains(t, unsafeContent, `href="javascript:alert(1)"`)
	require.Contains(t, unsafeContent, "ZgotmplZ")
}

func TestBuildEmailBindingAndSecurityTemplatesUseLocalizedCopy(t *testing.T) {
	require.NoError(t, i18n.Init())

	newEmailContent := BuildEmailBindingContent("zh-CN", "Example", "/logo.png", "135790", 10, "https://site.example.com", false)
	oldEmailContent := BuildEmailBindingContent("zh-CN", "Example", "/logo.png", "246801", 10, "https://site.example.com", true)
	securityContent := BuildEmailSecurityCodeContent("zh-TW", "Example", "/logo.png", "987654", 10, "https://site.example.com", "email.template.security_title", "email.security_key.code_intro")

	require.Contains(t, newEmailContent, "确认将此邮箱地址绑定")
	require.Contains(t, oldEmailContent, "确认替换当前账户邮箱地址")
	require.Contains(t, securityContent, `lang="zh-Hant"`)
	require.Contains(t, securityContent, "確認此安全操作")
	require.Contains(t, securityContent, "安全金鑰變更")
	require.Contains(t, securityContent, "10 分鐘內有效")
}

func TestAffiliateWithdrawalEmailUsesDedicatedTemplateWithoutPrivateIdentifiers(t *testing.T) {
	display := operation_setting.GetGeneralSetting()
	oldDisplay, oldUnit, previousOptions := display.QuotaDisplayType, common.QuotaPerUnit, common.OptionMap
	t.Cleanup(func() {
		display.QuotaDisplayType, common.QuotaPerUnit, common.OptionMap = oldDisplay, oldUnit, previousOptions
	})
	display.QuotaDisplayType, common.QuotaPerUnit = operation_setting.QuotaDisplayTypeUSD, 1000
	templates := common.EmailTemplateConfig{Templates: []common.EmailTemplate{{
		Event: common.EmailTemplateAffiliateWithdrawal, Language: "en", Subject: "Payout {{.Status}}",
		HTML: "{{.SystemName}}|{{.RequestedAmount}}|{{.PaidAmount}}|{{.ReturnedAmount}}|{{.AccountType}}|{{.Status}}|{{.ProcessedAt}}|{{.WithdrawalID}}|{{.ReviewNote}}|{{.}}",
	}}}
	require.NoError(t, common.PrepareEmailTemplateConfig(&templates, 0))
	data, err := common.Marshal(templates)
	require.NoError(t, err)
	common.OptionMap = map[string]string{common.EmailTemplateOptionKey: string(data)}
	withdrawal := model.AffiliateWithdrawal{
		Id: 4201199, UserId: 73829921, Amount: 9000, PaidAmount: 6000, ReturnedAmount: 3000,
		Status: model.AffiliateWithdrawalStatusPartial, AccountType: model.AffiliateWithdrawalAccountTypeAlipay,
		AccountNo: "private-account-number", AccountName: "Private Recipient", ReviewNote: "private-review-note", ProcessedAt: 1760000000,
	}
	subject, body := renderAffiliateWithdrawalEmail(withdrawal, "en")
	assert.Equal(t, "Payout Partially paid", subject)
	assert.Contains(t, html.UnescapeString(body), "|$9.00|$6.00|$3.00|Alipay|Partially paid|"+time.Unix(withdrawal.ProcessedAt, 0).Format("2006-01-02 15:04:05 -07:00"))
	for _, private := range []string{"4201199", "73829921", withdrawal.AccountNo, withdrawal.AccountName, withdrawal.ReviewNote} {
		assert.NotContains(t, subject+body, private)
	}
}

func TestAffiliateWithdrawalEmailUsesUserNotificationWithoutPrivateIdentifiers(t *testing.T) {
	previousOptions := common.OptionMap
	display := operation_setting.GetGeneralSetting()
	oldDisplay, oldUnit := display.QuotaDisplayType, common.QuotaPerUnit
	display.QuotaDisplayType, common.QuotaPerUnit = operation_setting.QuotaDisplayTypeUSD, 1000
	t.Cleanup(func() {
		display.QuotaDisplayType, common.QuotaPerUnit = oldDisplay, oldUnit
		common.OptionMapRWMutex.Lock()
		common.OptionMap = previousOptions
		common.OptionMapRWMutex.Unlock()
	})
	templates := common.EmailTemplateConfig{Templates: []common.EmailTemplate{
		{Event: common.EmailTemplateUserNotification, Language: "zh-CN", Subject: "{{.Title}}", HTML: "{{.SystemName}}|{{.Title}}|{{.Content}}|{{.}}"},
		{Event: common.EmailTemplateUserNotification, Language: "zh-TW", Subject: "{{.Title}}", HTML: "{{.SystemName}}|{{.Title}}|{{.Content}}|{{.}}"},
		{Event: common.EmailTemplateUserNotification, Language: "en", Subject: "{{.Title}}", HTML: "{{.SystemName}}|{{.Title}}|{{.Content}}|{{.}}"},
	}}
	require.NoError(t, common.PrepareEmailTemplateConfig(&templates, 0))
	data, err := common.Marshal(templates)
	require.NoError(t, err)
	common.OptionMapRWMutex.Lock()
	common.OptionMap = map[string]string{common.EmailTemplateOptionKey: string(data)}
	common.OptionMapRWMutex.Unlock()

	withdrawal := model.AffiliateWithdrawal{
		Id: 4201199, UserId: 73829921, Amount: 9000, PaidAmount: 6000, ReturnedAmount: 3000,
		Status: model.AffiliateWithdrawalStatusPartial, AccountType: model.AffiliateWithdrawalAccountTypeAlipay,
		AccountNo: "private-account-number", AccountName: "Private Recipient", ReviewNote: "private-review-note",
		ProcessedAt: 1760000000,
	}
	for _, test := range []struct{ language, status string }{
		{"zh-CN", "部分支付"}, {"zh-TW", "部分支付"}, {"en", "Partially paid"},
	} {
		subject, body := renderAffiliateWithdrawalEmail(withdrawal, test.language)
		require.NotEmpty(t, subject)
		require.NotEmpty(t, body)
		for _, expected := range []string{test.status, "$9.00", "$6.00", "$3.00", "Alipay"} {
			assert.Contains(t, body, expected)
		}
		for _, private := range []string{"4201199", "73829921", withdrawal.AccountNo, withdrawal.AccountName, withdrawal.ReviewNote} {
			assert.NotContains(t, subject+body, private)
		}
	}
}
