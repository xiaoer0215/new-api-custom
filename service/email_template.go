package service

import (
	"fmt"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/bytedance/gopkg/util/gopool"
)

func ResolveEmailLogoURL(raw, baseURL string) string {
	if strings.TrimSpace(baseURL) == "" {
		baseURL = system_setting.ServerAddress
	}
	return common.ResolveEmailLogoURL(raw, baseURL)
}

func RenderSiteEmailTemplate(event, language, systemName, logoURL, baseURL string, values map[string]any) (string, string) {
	return RenderSiteEmailTemplateWithResolvedLanguage(event, common.ResolveEmailTemplateLanguage(language), systemName, logoURL, baseURL, values)
}

func RenderSiteEmailTemplateWithResolvedLanguage(event, language, systemName, logoURL, baseURL string, values map[string]any) (string, string) {
	language = common.NormalizeEmailTemplateLanguage(language)
	renderValues := make(map[string]any, len(values)+2)
	for key, value := range values {
		renderValues[key] = value
	}
	if _, ok := renderValues["SystemName"]; !ok {
		renderValues["SystemName"] = systemName
	}
	if _, ok := renderValues["LogoURL"]; !ok {
		renderValues["LogoURL"] = ResolveEmailLogoURL(logoURL, baseURL)
	}
	subject, content, err := common.RenderEmailTemplate(event, language, renderValues)
	if err != nil {
		common.SysError(common.LogText("render email template %s failed", event))
		return "", ""
	}
	return subject, content
}

func BuildEmailVerificationContent(lang, systemName, logoURL, code string, validMinutes int, baseURL string) string {
	_, content := RenderSiteEmailTemplate(common.EmailTemplateVerification, lang, systemName, logoURL, baseURL, map[string]any{
		"SystemName": systemName, "Code": code, "Minutes": validMinutes,
	})
	return content
}

func BuildEmailBindingContent(lang, systemName, logoURL, code string, validMinutes int, baseURL string, oldEmail bool) string {
	event := common.EmailTemplateBindingNew
	if oldEmail {
		event = common.EmailTemplateBindingOld
	}
	_, content := RenderSiteEmailTemplate(event, lang, systemName, logoURL, baseURL, map[string]any{
		"SystemName": systemName, "Code": code, "Minutes": validMinutes,
	})
	return content
}

func BuildEmailSecurityCodeContent(lang, systemName, logoURL, code string, validMinutes int, baseURL, titleKey, introKey string) string {
	event := common.EmailTemplateSecurityKey
	if introKey == "email.red_packet.code_intro" {
		event = common.EmailTemplateRedPacket
	}
	_, content := RenderSiteEmailTemplate(event, lang, systemName, logoURL, baseURL, map[string]any{
		"SystemName": systemName, "Code": code, "Minutes": validMinutes,
	})
	return content
}

func BuildPasswordResetContent(lang, systemName, logoURL, link string, validMinutes int, baseURL string) string {
	_, content := RenderSiteEmailTemplate(common.EmailTemplatePasswordReset, lang, systemName, logoURL, baseURL, map[string]any{
		"SystemName": systemName, "Link": link, "Minutes": validMinutes,
	})
	return content
}

func NotifyAffiliateWithdrawalEmail(withdrawal model.AffiliateWithdrawal) {
	if withdrawal.UserId <= 0 || withdrawal.Id <= 0 {
		return
	}
	gopool.Go(func() {
		var user model.User
		err := model.DB.Select("id", "email", "setting").First(&user, withdrawal.UserId).Error
		if err != nil {
			common.SysError("failed to load withdrawal email recipient")
			return
		}
		recipient := strings.TrimSpace(user.Email)
		if recipient == "" || strings.ContainsAny(recipient, ";\r\n") || common.Validate.Var(recipient, "email") != nil {
			return
		}
		language := user.GetSetting().Language
		if strings.TrimSpace(language) == "" {
			language = common.DefaultLanguage
		}
		subject, content := renderAffiliateWithdrawalEmail(withdrawal, language)
		if subject == "" || content == "" {
			return
		}
		if err := common.SendEmail(subject, recipient, content); err != nil {
			common.SysError("failed to send affiliate withdrawal email")
		}
	})
}

func renderAffiliateWithdrawalEmail(withdrawal model.AffiliateWithdrawal, language string) (string, string) {
	language = common.ResolveEmailTemplateLanguage(language)
	status := withdrawal.Status
	title := common.EmailText(language, "Referral withdrawal update", "推广提现进度更新", "推廣提現進度更新")
	switch withdrawal.Status {
	case model.AffiliateWithdrawalStatusPending:
		status = common.EmailText(language, "Submitted for review", "已提交，等待审核", "已提交，等待審核")
		title = common.EmailText(language, "Withdrawal request received", "提现申请已提交", "提現申請已提交")
	case model.AffiliateWithdrawalStatusApproved:
		status = common.EmailText(language, "Approved", "审核通过", "審核通過")
		title = common.EmailText(language, "Withdrawal approved", "提现申请已审核通过", "提現申請已審核通過")
	case model.AffiliateWithdrawalStatusRejected:
		status = common.EmailText(language, "Rejected", "已拒绝", "已拒絕")
		title = common.EmailText(language, "Withdrawal request declined", "提现申请未通过", "提現申請未通過")
	case model.AffiliateWithdrawalStatusPaid:
		status = common.EmailText(language, "Paid", "已支付", "已支付")
		title = common.EmailText(language, "Withdrawal paid", "提现已支付", "提現已支付")
	case model.AffiliateWithdrawalStatusPartial:
		status = common.EmailText(language, "Partially paid", "部分支付", "部分支付")
		title = common.EmailText(language, "Withdrawal partially paid", "提现已部分支付", "提現已部分支付")
	}
	processed := withdrawal.ProcessedAt
	if processed <= 0 {
		processed = withdrawal.CreatedAt
	}
	if processed <= 0 {
		processed = common.GetTimestamp()
	}
	requested := model.FormatEmailQuota(withdrawal.Amount)
	paid := model.FormatEmailQuota(withdrawal.PaidAmount)
	returned := model.FormatEmailQuota(withdrawal.ReturnedAmount)
	accountType := strings.TrimSpace(withdrawal.AccountType)
	processedAt := time.Unix(processed, 0).Format("2006-01-02 15:04:05 -07:00")
	content := fmt.Sprintf(common.EmailText(language,
		"Requested: %s. Paid: %s. Returned: %s. Payout method: %s. Status: %s. Updated: %s.",
		"申请金额：%s；已支付：%s；退回：%s；提现方式：%s；状态：%s；更新时间：%s。",
		"申請金額：%s；已支付：%s；退回：%s；提現方式：%s；狀態：%s；更新時間：%s。"),
		requested, paid, returned, accountType, status, processedAt)
	return RenderSiteEmailTemplateWithResolvedLanguage(common.EmailTemplateAffiliateWithdrawal, language, common.SystemName, common.Logo, "", map[string]any{
		"Title": title, "Content": content,
		"RequestedAmount": requested, "PaidAmount": paid, "ReturnedAmount": returned,
		"AccountType": accountType, "Status": status, "ProcessedAt": processedAt,
	})
}
