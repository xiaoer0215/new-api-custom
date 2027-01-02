package common

import (
	"bytes"
	"fmt"
	"html/template"
	"regexp"
	"strings"
	texttemplate "text/template"
	"unicode/utf8"
)

const EmailTemplateOptionKey = "EmailTemplateConfig"
const EmailLanguagePolicyOptionKey = "EmailLanguagePolicy"

const (
	EmailTemplateVerification        = "verification"
	EmailTemplatePasswordReset       = "password_reset"
	EmailTemplateBindingNew          = "email_binding_new"
	EmailTemplateBindingOld          = "email_binding_old"
	EmailTemplateSecurityKey         = "security_key"
	EmailTemplateRedPacket           = "red_packet"
	EmailTemplateAccountSecurity     = "account_security"
	EmailTemplateUserNotification    = "user_notification"
	EmailTemplateOpsAlert            = "ops_alert"
	EmailTemplateTicketUpdate        = "ticket_update"
	EmailTemplateSecurityAudit       = "security_audit"
	EmailTemplateTopUpCredited       = "topup_credited"
	EmailTemplateAffiliateCommission = "affiliate_commission"
	EmailTemplateAffiliateWithdrawal = "affiliate_withdrawal"
	EmailTemplateQuotaTimeWarning    = "quota_time_warning"
)

type EmailTemplate struct {
	Event    string `json:"event"`
	Language string `json:"language"`
	Subject  string `json:"subject"`
	HTML     string `json:"html"`
}

type EmailTemplateConfig struct {
	Revision  uint64          `json:"revision"`
	Templates []EmailTemplate `json:"templates"`
}

type EmailTemplateSnapshot struct {
	Revision  uint64              `json:"revision"`
	Templates []EmailTemplate     `json:"templates"`
	Defaults  []EmailTemplate     `json:"defaults"`
	Inherited map[string][]string `json:"inherited,omitempty"`
}

type EmailLanguagePolicy struct {
	Revision           uint64 `json:"revision"`
	SimplifiedChinese  string `json:"simplified_chinese"`
	TraditionalChinese string `json:"traditional_chinese"`
	EnglishAndOther    string `json:"english_and_other"`
}

func DefaultEmailLanguagePolicy() EmailLanguagePolicy {
	return EmailLanguagePolicy{
		SimplifiedChinese:  "zh-CN",
		TraditionalChinese: "zh-TW",
		EnglishAndOther:    "en",
	}
}

func ValidateEmailLanguagePolicy(policy EmailLanguagePolicy) error {
	valid := func(language string) bool {
		return language == "zh-CN" || language == "zh-TW" || language == "en"
	}
	if !valid(policy.SimplifiedChinese) || !valid(policy.TraditionalChinese) || !valid(policy.EnglishAndOther) {
		return NewMessage("Invalid email language policy")
	}
	return nil
}

func GetEmailLanguagePolicy() (EmailLanguagePolicy, error) {
	OptionMapRWMutex.RLock()
	raw := OptionMap[EmailLanguagePolicyOptionKey]
	OptionMapRWMutex.RUnlock()
	policy := DefaultEmailLanguagePolicy()
	if raw == "" {
		return policy, nil
	}
	if err := UnmarshalJsonStr(raw, &policy); err != nil {
		return EmailLanguagePolicy{}, NewMessage("Email language policy settings are invalid")
	}
	if err := ValidateEmailLanguagePolicy(policy); err != nil {
		return EmailLanguagePolicy{}, err
	}
	return policy, nil
}

// ResolveEmailTemplateLanguage maps a recipient's saved or request language
// to the language selected by the administrator. Unknown languages share the
// English-and-other policy.
func ResolveEmailTemplateLanguage(language string) string {
	policy, err := GetEmailLanguagePolicy()
	if err != nil {
		policy = DefaultEmailLanguagePolicy()
	}
	value := strings.ToLower(strings.ReplaceAll(strings.TrimSpace(language), "_", "-"))
	switch {
	case value == "zhtw", strings.HasPrefix(value, "zh-tw"), strings.HasPrefix(value, "zh-hk"), strings.HasPrefix(value, "zh-mo"), strings.HasPrefix(value, "zh-hant"):
		return policy.TraditionalChinese
	case strings.HasPrefix(value, "zh"):
		return policy.SimplifiedChinese
	default:
		return policy.EnglishAndOther
	}
}

type emailTemplateDefinition struct {
	labelKey             string
	fields               []string
	notificationFallback bool
}

var emailTemplateDefinitions = map[string]emailTemplateDefinition{
	EmailTemplateVerification:        {labelKey: "email.template.event.verification", fields: []string{"SystemName", "Code", "Minutes"}},
	EmailTemplatePasswordReset:       {labelKey: "email.template.event.password_reset", fields: []string{"SystemName", "Link", "Minutes"}},
	EmailTemplateBindingNew:          {labelKey: "email.template.event.binding_new", fields: []string{"SystemName", "Code", "Minutes"}},
	EmailTemplateBindingOld:          {labelKey: "email.template.event.binding_old", fields: []string{"SystemName", "Code", "Minutes"}},
	EmailTemplateSecurityKey:         {labelKey: "email.template.event.security_key", fields: []string{"SystemName", "Code", "Minutes"}},
	EmailTemplateRedPacket:           {labelKey: "email.template.event.red_packet", fields: []string{"SystemName", "Code", "Minutes"}},
	EmailTemplateAccountSecurity:     {labelKey: "email.template.event.account_security", fields: []string{"SystemName", "Event", "Advice"}},
	EmailTemplateUserNotification:    {labelKey: "email.template.event.user_notification", fields: []string{"SystemName", "Title", "Content"}},
	EmailTemplateOpsAlert:            {labelKey: "email.template.event.ops_alert", fields: []string{"SystemName", "Title", "Content"}},
	EmailTemplateTicketUpdate:        {labelKey: "email.template.event.ticket_update", fields: []string{"SystemName", "Title", "TicketID", "TicketTitle", "Status", "Actor", "Content", "Link"}},
	EmailTemplateSecurityAudit:       {labelKey: "email.template.event.security_audit", fields: []string{"Title", "Content"}},
	EmailTemplateTopUpCredited:       {notificationFallback: true, fields: []string{"SystemName", "Amount", "PaidAmount", "PaymentMethod", "TradeNo", "CompletedAt"}},
	EmailTemplateAffiliateCommission: {notificationFallback: true, fields: []string{"SystemName", "Commission", "Percentage", "CommissionKind", "State", "AvailableAt"}},
	EmailTemplateAffiliateWithdrawal: {notificationFallback: true, fields: []string{"SystemName", "RequestedAmount", "PaidAmount", "ReturnedAmount", "AccountType", "Status", "ProcessedAt"}},
	EmailTemplateQuotaTimeWarning:    {notificationFallback: true, fields: []string{"SystemName", "Rate", "Balance", "Minutes", "Tier"}},
}

func NormalizeEmailTemplateLanguage(language string) string {
	if strings.TrimSpace(language) == "" {
		language = DefaultLanguage
	}
	value := strings.ToLower(strings.ReplaceAll(strings.TrimSpace(language), "_", "-"))
	switch {
	case value == "zhtw", strings.HasPrefix(value, "zh-tw"), strings.HasPrefix(value, "zh-hk"), strings.HasPrefix(value, "zh-mo"), strings.HasPrefix(value, "zh-hant"):
		return "zh-TW"
	case strings.HasPrefix(value, "zh"):
		return "zh-CN"
	default:
		return "en"
	}
}

func EmailTemplateEvents() []string {
	return []string{
		EmailTemplateVerification, EmailTemplatePasswordReset, EmailTemplateBindingNew, EmailTemplateBindingOld,
		EmailTemplateSecurityKey, EmailTemplateRedPacket, EmailTemplateAccountSecurity, EmailTemplateUserNotification, EmailTemplateOpsAlert, EmailTemplateTicketUpdate, EmailTemplateSecurityAudit,
		EmailTemplateTopUpCredited, EmailTemplateAffiliateCommission, EmailTemplateAffiliateWithdrawal, EmailTemplateQuotaTimeWarning,
	}
}

// EmailText selects email copy using the same locale as the template.
func EmailText(language, en, zh, tw string) string {
	switch NormalizeEmailTemplateLanguage(language) {
	case "zh-CN":
		return zh
	case "zh-TW":
		return tw
	default:
		return en
	}
}

func emailTemplateShell(language string, content string) string {
	return `<!doctype html>
<html lang="` + EmailText(language, "en", "zh-Hans", "zh-Hant") + `"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f3f5f8;color:#182230;font-family:Arial,'Microsoft YaHei',sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;table-layout:fixed;background:#f3f5f8;"><tr><td align="center" style="padding:32px 12px 40px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;table-layout:fixed;text-align:left;overflow-wrap:anywhere;word-break:break-word;border-collapse:separate;background:#ffffff;border:1px solid #e4e8ef;border-radius:8px;overflow:hidden;">
<tr><td style="padding:22px 28px 18px;border-bottom:1px solid #edf0f4;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>{{if .LogoURL}}<td width="46" style="width:46px;vertical-align:middle;"><img src="{{.LogoURL}}" width="34" height="34" alt="{{.SystemName}}" style="display:block;width:34px;height:34px;object-fit:contain;border:0;"></td>{{end}}<td style="vertical-align:middle;font-size:16px;font-weight:700;color:#182230;">{{.SystemName}}</td></tr></table></td></tr>
<tr><td style="padding:30px 28px 26px;">` + content + `</td></tr>
<tr><td style="padding:17px 28px 22px;border-top:1px solid #edf0f4;color:#596579;font-size:12px;line-height:1.6;">` + EmailText(language, "This is an automated message. Please do not reply to this email.", "此邮件由系统自动发送，请勿直接回复。", "此郵件由系統自動寄送，請勿直接回覆。") + `</td></tr>
</table></td></tr></table></body></html>`
}

func emailHeading(text string) string {
	return `<h1 style="margin:0 0 16px;font-size:23px;line-height:1.35;color:#182230;font-weight:700;">` + text + `</h1>`
}

func emailParagraph(text string) string {
	return `<p style="margin:0 0 14px;font-size:15px;line-height:1.75;color:#455164;">` + text + `</p>`
}

func emailNoticeBox(background, border, content string) string {
	return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0;table-layout:fixed;border-collapse:separate;background:` + background + `;border:1px solid ` + border + `;border-radius:6px;"><tr><td style="padding:16px 18px;">` + content + `</td></tr></table>`
}

func emailTemplateSubject(event, language string) string {
	switch event {
	case EmailTemplateVerification:
		return "[{{.SystemName}}] " + EmailText(language, "Verify your email address", "验证您的邮箱地址", "驗證您的電子郵件地址")
	case EmailTemplatePasswordReset:
		return "[{{.SystemName}}] " + EmailText(language, "Reset your password", "重置您的密码", "重設您的密碼")
	case EmailTemplateBindingNew:
		return "[{{.SystemName}}] " + EmailText(language, "Confirm your new email address", "确认绑定新邮箱", "確認綁定新電子郵件")
	case EmailTemplateBindingOld:
		return "[{{.SystemName}}] " + EmailText(language, "Approve an email address change", "确认邮箱变更申请", "確認電子郵件變更申請")
	case EmailTemplateSecurityKey:
		return "[{{.SystemName}}] " + EmailText(language, "Confirm your security key", "确认安全密钥操作", "確認安全金鑰操作")
	case EmailTemplateRedPacket:
		return "[{{.SystemName}}] " + EmailText(language, "Confirm your transfer", "确认转账操作", "確認轉帳操作")
	case EmailTemplateAccountSecurity:
		return "[{{.SystemName}}] " + EmailText(language, "Account security notice", "账户安全提醒", "帳戶安全提醒")
	case EmailTemplateUserNotification, EmailTemplateOpsAlert, EmailTemplateTicketUpdate, EmailTemplateSecurityAudit:
		return "{{.Title}}"
	default:
		return ""
	}
}

func defaultEmailTemplate(event, language string) EmailTemplate {
	language = NormalizeEmailTemplateLanguage(language)
	var body string
	switch event {
	case EmailTemplateVerification:
		body = emailHeading(EmailText(language, "Verify your email address", "验证您的邮箱地址", "驗證您的電子郵件地址")) +
			emailParagraph(EmailText(language, "Enter this one-time code to finish verifying your email address.", "请输入以下一次性验证码，完成邮箱验证。", "請輸入以下一次性驗證碼，完成電子郵件驗證。")) +
			emailNoticeBox("#f5f7ff", "#dce4ff", `<div style="font-size:12px;color:#4f5e7a;text-align:center;margin-bottom:7px;">`+EmailText(language, "VERIFICATION CODE", "邮箱验证码", "電子郵件驗證碼")+`</div><div style="text-align:center;font-size:30px;letter-spacing:5px;font-weight:700;color:#3147b8;line-height:1.35;"><strong>{{.Code}}</strong></div>`) +
			emailParagraph(EmailText(language, `This code is valid for {{.Minutes}} minutes. Keep it private. If you did not request it, you can ignore this email.`, `验证码在 {{.Minutes}} 分钟内有效。请勿转发。若您没有申请，请忽略此邮件。`, `驗證碼將於 {{.Minutes}} 分鐘後失效。請勿轉寄。若您沒有申請，請忽略此郵件。`))
	case EmailTemplatePasswordReset:
		body = emailHeading(EmailText(language, "Reset your password", "设置新密码", "設定新密碼")) +
			emailParagraph(EmailText(language, "We received a request to reset the password for your account. Use the secure link below to continue.", "我们收到了一项账户密码重置请求。请使用下方安全链接继续。", "我們收到一項帳戶密碼重設請求。請使用下方安全連結繼續。")) +
			`<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 18px;"><tr><td bgcolor="#3157c8" style="border-radius:5px;"><a href="{{.Link}}" style="display:inline-block;padding:13px 20px;color:#ffffff;text-decoration:none;font-size:15px;font-weight:700;">` + EmailText(language, "Reset password", "重置密码", "重設密碼") + `</a></td></tr></table>` +
			emailParagraph(EmailText(language, `This link expires in {{.Minutes}} minutes. If you did not request a reset, do not use the link and secure your account.`, `此链接将在 {{.Minutes}} 分钟后失效。如果不是您本人申请，请勿使用链接，并及时检查账户安全。`, `此連結將於 {{.Minutes}} 分鐘後失效。如果不是您本人申請，請勿使用連結，並儘速檢查帳戶安全。`)) +
			emailNoticeBox("#f5f7fa", "#e0e5ed", `<div style="font-size:13px;line-height:1.65;color:#455164;">`+EmailText(language, "If the button does not work, copy this private link into your browser. Do not forward it.", "若按钮无法打开，请将下方链接复制到浏览器。请勿转发此链接。", "若按鈕無法開啟，請將下方連結複製到瀏覽器。請勿轉寄此連結。")+`</div><div style="margin-top:8px;font-size:13px;line-height:1.6;word-break:break-all;color:#2349b1;">{{.Link}}</div>`)
	case EmailTemplateBindingNew:
		body = emailHeading(EmailText(language, "Link your new address", "绑定新邮箱", "綁定新電子郵件")) +
			emailParagraph(EmailText(language, "To link this address, enter the code on the page where you started the change.", "请回到账户设置页面输入下方验证码，确认将此邮箱地址绑定到您的账户。", "請回到帳戶設定頁面輸入下方驗證碼，確認將此電子郵件地址綁定至您的帳戶。")) +
			`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0;background:#eaf7f1;border-radius:6px;"><tr><td style="padding:17px 14px 4px;color:#25644c;font-size:13px;">` + EmailText(language, "New address confirmation", "新邮箱确认码", "新電子郵件確認碼") +
			`</td></tr><tr><td style="padding:0 14px 16px;font-size:28px;font-weight:bold;color:#125e42;letter-spacing:4px;"><strong>{{.Code}}</strong></td></tr><tr><td style="background:#f5faf7;padding:10px 14px;font-size:14px;line-height:1.6;color:#25533f;">` +
			EmailText(language, "Valid for {{.Minutes}} minutes", "有效期为 {{.Minutes}} 分钟", "有效期限為 {{.Minutes}} 分鐘") + `</td></tr></table>` +
			emailParagraph(EmailText(language, "If you did not request this change, do not share the code. Contact support.", "如果您没有申请绑定，请勿提供验证码，并联系支持团队。", "如果您沒有申請綁定，請勿提供驗證碼，並聯絡支援團隊。"))
	case EmailTemplateBindingOld:
		body = emailHeading(EmailText(language, "Did you request an email change?", "是您申请更换邮箱吗？", "是您申請變更電子郵件嗎？")) +
			emailNoticeBox("#fff5f2", "#f2d6d1", `<strong style="font-size:15px;line-height:1.7;color:#92382c;">`+EmailText(language, "If you did not request this, do not approve the change. Contact support immediately.", "如果不是您本人申请，请勿确认，并立即联系支持团队。", "如果不是您本人申請，請勿確認，並立即聯絡支援團隊。")+`</strong>`) +
			emailParagraph(EmailText(language, "If you started this change, enter the code below to approve replacing your current address.", "如为本人操作，请输入下方验证码，确认替换当前账户邮箱地址。", "如為本人操作，請輸入下方驗證碼，確認替換目前帳戶的電子郵件地址。")) +
			`<div style="font-size:29px;line-height:1.5;letter-spacing:5px;font-weight:bold;color:#762c27;"><strong>{{.Code}}</strong></div>` +
			emailParagraph(EmailText(language, "This code expires in {{.Minutes}} minutes. Keep it private.", "验证码将在 {{.Minutes}} 分钟后失效，请勿泄露。", "驗證碼將於 {{.Minutes}} 分鐘後失效，請勿洩漏。"))
	case EmailTemplateSecurityKey:
		body = `<div style="font-size:13px;line-height:1.6;color:#475569;margin-bottom:8px;">` + EmailText(language, "Security key change", "安全密钥变更", "安全金鑰變更") + `</div>` +
			emailHeading(EmailText(language, "Confirm this security action", "确认此安全操作", "確認此安全操作")) +
			emailNoticeBox("#1c2e43", "#1c2e43", `<div style="font-size:28px;letter-spacing:4px;color:#fff;font-family:Consolas,monospace;font-weight:bold;"><strong>{{.Code}}</strong></div><div style="color:#dae6f2;font-size:14px;line-height:1.6;margin-top:8px;">`+
				EmailText(language, "Valid for {{.Minutes}} minutes", "验证码在 {{.Minutes}} 分钟内有效", "驗證碼在 {{.Minutes}} 分鐘內有效")+`</div>`) +
			emailParagraph(EmailText(language, "Enter this code only in your security settings. If you did not request a change, keep the code private and secure your account immediately.", "请仅在账户安全设置中输入此验证码。如果不是您本人发起，请勿提供验证码，并立即检查账户安全。", "請僅在帳戶安全設定中輸入此驗證碼。如果不是您本人發起，請勿提供驗證碼，並立即檢查帳戶安全。"))
	case EmailTemplateRedPacket:
		body = emailHeading(EmailText(language, "Confirm your transfer", "确认本次转账", "確認本次轉帳")) +
			emailParagraph(EmailText(language, "Check the recipient and amount on the transfer page before entering this code.", "请先在转账页面核对收款人和金额，确认无误后再输入验证码。", "請先在轉帳頁面核對收款人和金額，確認無誤後再輸入驗證碼。")) +
			`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0;background:#fff7e6;border-radius:6px;table-layout:fixed;"><tr><td style="padding:14px 14px 0;font-size:13px;color:#79521c;">` +
			EmailText(language, "Transfer approval code", "本次转账确认码", "本次轉帳確認碼") + `</td></tr><tr><td style="padding:6px 14px 14px;font-weight:bold;letter-spacing:4px;font-size:28px;color:#804407;"><strong>{{.Code}}</strong></td></tr></table>` +
			`<p style="margin:0 0 10px;line-height:1.6;font-size:15px;color:#804407;"><strong>` + EmailText(language, "Expires in {{.Minutes}} minutes", "请在 {{.Minutes}} 分钟内使用", "請在 {{.Minutes}} 分鐘內使用") + `</strong></p>` +
			emailParagraph(EmailText(language, "Do not authorize an unfamiliar transfer. Support will never ask for your code.", "如非本人发起，请勿确认转账。客服不会向您索取验证码。", "如非本人發起，請勿確認轉帳。客服不會向您索取驗證碼。"))
	case EmailTemplateAccountSecurity:
		body = emailHeading(EmailText(language, "We noticed an account security event", "检测到账户安全事件", "偵測到帳戶安全事件")) +
			emailNoticeBox("#fff4f2", "#f1d2cd", `<div style="font-size:12px;font-weight:700;color:#a23b32;margin-bottom:7px;">`+EmailText(language, "SECURITY EVENT", "安全事件", "安全事件")+`</div><div style="font-size:16px;line-height:1.55;font-weight:700;color:#762c27;">{{.Event}}</div>`) +
			emailParagraph(EmailText(language, "Recommended next step", "建议您立即检查", "建議您立即檢查")) + `<div style="font-size:15px;line-height:1.75;color:#455164;">{{.Advice}}</div>` +
			emailParagraph(EmailText(language, "If you do not recognize this activity, change your password and contact an administrator.", "如果这不是您的操作，请修改密码并联系管理员。", "如果這不是您的操作，請變更密碼並聯絡管理員。"))
	case EmailTemplateUserNotification:
		body = `<div style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:.5px;color:#4967b5;">` + EmailText(language, "ACCOUNT UPDATE", "账户动态", "帳戶動態") + `</div>` + emailHeading(`{{.Title}}`) +
			emailNoticeBox("#f7f8fb", "#e7eaf0", `<div style="white-space:pre-wrap;overflow-wrap:anywhere;font-size:15px;line-height:1.75;color:#455164;">{{.Content}}</div>`) +
			emailParagraph(EmailText(language, "You received this message because it relates to activity on your account.", "此通知与您的账户动态有关。", "此通知與您的帳戶動態有關。"))
	case EmailTemplateOpsAlert:
		body = emailNoticeBox("#b42318", "#b42318", `<div style="font-size:12px;font-weight:700;letter-spacing:.6px;color:#ffe4e1;margin-bottom:8px;">`+EmailText(language, "OPERATIONS ALERT", "运维告警", "維運警示")+`</div><div style="font-size:20px;line-height:1.4;font-weight:700;color:#ffffff;">{{.Title}}</div>`) +
			emailParagraph(EmailText(language, "Alert details", "告警详情", "警示詳情")) +
			emailNoticeBox("#fff8f7", "#f3d5d1", `<div style="white-space:pre-wrap;font-family:Arial,'Microsoft YaHei',sans-serif;font-size:14px;line-height:1.7;color:#493331;">{{.Content}}</div>`) +
			emailParagraph(EmailText(language, "Please review the affected service and follow the incident-response procedure.", "请检查受影响的服务，并按故障处理流程跟进。", "請檢查受影響的服務，並依照事件處理流程跟進。"))
	case EmailTemplateTicketUpdate:
		body = `<div style="font-size:12px;color:#65738e;margin-bottom:8px;">` + EmailText(language, "SUPPORT TICKET · {{.TicketID}}", "支持工单 · {{.TicketID}}", "支援工單 · {{.TicketID}}") + `</div>` + emailHeading(`{{.TicketTitle}}`) +
			`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 18px;border-collapse:collapse;background:#f6f8fb;"><tr><td style="padding:12px 14px;color:#5b6678;font-size:13px;">` + EmailText(language, "Status", "状态", "狀態") + `</td><td align="right" style="padding:12px 14px;color:#244aab;font-weight:700;font-size:13px;">{{.Status}}</td></tr><tr><td style="padding:0 14px 12px;color:#5b6678;font-size:13px;">` + EmailText(language, "Updated by", "更新人", "更新者") + `</td><td align="right" style="padding:0 14px 12px;color:#253044;font-size:13px;">{{.Actor}}</td></tr></table>` +
			emailNoticeBox("#f7f8fb", "#e7eaf0", `<div style="font-size:12px;font-weight:700;color:#6b778b;margin-bottom:7px;">`+EmailText(language, "Latest message", "最新回复", "最新回覆")+`</div><div style="white-space:pre-wrap;font-size:14px;line-height:1.75;color:#344054;">{{.Content}}</div>`) +
			`<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 8px;"><tr><td bgcolor="#3157c8" style="border-radius:5px;"><a href="{{.Link}}" style="display:inline-block;padding:12px 18px;color:#ffffff;text-decoration:none;font-size:14px;font-weight:700;">` + EmailText(language, "View ticket", "查看工单", "查看工單") + `</a></td></tr></table>` +
			emailParagraph(EmailText(language, "If the button does not work, open the support center and search for the ticket number shown above.", "如果按钮无法打开，请前往支持中心并搜索上方工单编号。", "如果按鈕無法開啟，請前往支援中心並搜尋上方工單編號。"))
	case EmailTemplateSecurityAudit:
		return EmailTemplate{Event: event, Language: language, Subject: emailTemplateSubject(event, language), HTML: `{{.Content}}`}
	case EmailTemplateTopUpCredited, EmailTemplateAffiliateCommission, EmailTemplateAffiliateWithdrawal, EmailTemplateQuotaTimeWarning:
		return defaultWalletEmailTemplate(event, language)
	default:
		return EmailTemplate{}
	}
	return EmailTemplate{Event: event, Language: language, Subject: emailTemplateSubject(event, language), HTML: emailTemplateShell(language, body)}
}

func DefaultEmailTemplates() []EmailTemplate {
	languages := []string{"en", "zh-CN", "zh-TW"}
	events := EmailTemplateEvents()
	defaults := make([]EmailTemplate, 0, len(languages)*len(events))
	for _, language := range languages {
		for _, event := range events {
			defaults = append(defaults, defaultEmailTemplate(event, language))
		}
	}
	return defaults
}

func SampleEmailTemplateValues(event, language string) map[string]any {
	values := map[string]any{
		"SystemName":  EmailText(language, "Example Service", "示例服务", "範例服務"),
		"LogoURL":     "https://example.com/logo.png",
		"Code":        "482916",
		"Minutes":     10,
		"Link":        "https://example.com/user/reset?token=sample-token",
		"Title":       EmailText(language, "Sample notification", "示例通知", "範例通知"),
		"Content":     EmailText(language, "This is sample content for preview only.", "这是仅用于预览的示例内容。", "這是僅供預覽的範例內容。"),
		"Event":       EmailText(language, "Email address changed", "邮箱地址已更换", "電子郵件地址已更換"),
		"Advice":      EmailText(language, "If this was not you, contact an administrator.", "如果不是您本人操作，请联系管理员。", "如果不是您本人操作，請聯絡管理員。"),
		"TicketID":    "T-1042",
		"TicketTitle": EmailText(language, "Sample support request", "示例支持工单", "範例支援工單"),
		"Status":      EmailText(language, "In progress", "处理中", "處理中"),
		"Actor":       EmailText(language, "Support team", "支持团队", "支援團隊"),
	}
	if event == EmailTemplateOpsAlert {
		values["Title"] = EmailText(language, "Upstream balance below threshold", "上游余额低于阈值", "上游餘額低於門檻")
		values["Content"] = EmailText(language, "Primary channel\nBalance   $8.40\nThreshold   $10.00", "主渠道\n当前余额   $8.40\n告警阈值   $10.00", "主通道\n目前餘額   $8.40\n警示門檻   $10.00")
	}
	if event == EmailTemplateTicketUpdate {
		values["Title"] = EmailText(language, "Example Service ticket update T-1042", "示例服务工单更新 T-1042", "範例服務工單更新 T-1042")
		values["Link"] = "https://example.com/console/ticket/T-1042"
	}
	if event == EmailTemplateSecurityAudit {
		values["Title"] = EmailText(language, "Security review notice", "安全审核提醒", "安全審核提醒")
		values["Content"] = template.HTML(`<html><body><h1>Security review notice</h1><p>Sample audit details</p></body></html>`)
	}
	if emailTemplateDefinitions[event].notificationFallback {
		addWalletEmailSamples(event, language, values)
	}
	// A draft must not pass validation with variables from a different event.
	sample := make(map[string]any)
	for _, name := range emailTemplateDefinitions[event].fields {
		sample[name] = values[name]
	}
	if event != EmailTemplateSecurityAudit {
		sample["LogoURL"] = values["LogoURL"]
	}
	return sample
}

func validateEmailTemplate(item EmailTemplate) error {
	if NormalizeEmailTemplateLanguage(item.Language) != item.Language || strings.TrimSpace(item.Subject) == "" || strings.TrimSpace(item.HTML) == "" ||
		utf8.RuneCountInString(item.Subject) > 500 || len(item.HTML) > 64<<10 || strings.ContainsAny(item.Subject, "\r\n\x00") {
		return NewMessage("Invalid email template")
	}
	_, _, err := renderEmailTemplate(item, SampleEmailTemplateValues(item.Event, item.Language))
	return err
}

// Older editors submit only the events they know. Preserve dedicated wallet
// templates that were absent from their event list, including custom HTML.
func (config *EmailTemplateConfig) PreserveWalletTemplates(previous EmailTemplateConfig) {
	if config.Templates == nil {
		return
	}
	submitted := make(map[[2]string]bool, len(config.Templates))
	for _, item := range config.Templates {
		submitted[[2]string{item.Event, item.Language}] = true
	}
	for _, item := range previous.Templates {
		if emailTemplateDefinitions[item.Event].notificationFallback && !submitted[[2]string{item.Event, item.Language}] {
			config.Templates = append(config.Templates, item)
		}
	}
}

func PrepareEmailTemplateConfig(config *EmailTemplateConfig, previousRevision uint64) error {
	if config == nil || config.Revision != previousRevision || config.Templates == nil || len(config.Templates) > len(emailTemplateDefinitions)*3 {
		return NewMessage("Rules changed or email template settings are invalid")
	}
	seen := make(map[string]bool, len(config.Templates))
	for i := range config.Templates {
		item := &config.Templates[i]
		if item.Language != "en" && item.Language != "zh-CN" && item.Language != "zh-TW" {
			return NewMessage("Invalid email template language")
		}
		key := item.Event + "\x00" + item.Language
		if seen[key] {
			return NewMessage("Duplicate email template")
		}
		if err := validateEmailTemplate(*item); err != nil {
			return err
		}
		seen[key] = true
	}
	config.Revision++
	return nil
}

func GetEmailTemplateSnapshot() (EmailTemplateSnapshot, error) {
	OptionMapRWMutex.RLock()
	raw := OptionMap[EmailTemplateOptionKey]
	OptionMapRWMutex.RUnlock()
	config := EmailTemplateConfig{}
	if raw != "" {
		if err := UnmarshalJsonStr(raw, &config); err != nil || config.Templates == nil {
			return EmailTemplateSnapshot{}, NewMessage("Email template settings are invalid")
		}
	}
	byKey := make(map[string]EmailTemplate, len(config.Templates))
	for _, item := range config.Templates {
		byKey[item.Event+"\x00"+item.Language] = item
	}
	defaults := DefaultEmailTemplates()
	result := append([]EmailTemplate(nil), defaults...)
	inherited := make(map[string][]string)
	for i, item := range defaults {
		if override, ok := byKey[item.Event+"\x00"+item.Language]; ok {
			result[i] = override
		} else if emailTemplateDefinitions[item.Event].notificationFallback && customUserNotification(byKey[EmailTemplateUserNotification+"\x00"+item.Language]) {
			inherited[item.Event] = append(inherited[item.Event], item.Language)
		}
	}
	return EmailTemplateSnapshot{Revision: config.Revision, Templates: result, Defaults: defaults, Inherited: inherited}, nil
}

func customUserNotification(item EmailTemplate) bool {
	return item.Event == EmailTemplateUserNotification && item != defaultEmailTemplate(EmailTemplateUserNotification, item.Language)
}

func renderEmailTemplate(item EmailTemplate, values map[string]any) (string, string, error) {
	if err := validateEmailTemplateForRender(item); err != nil {
		return "", "", err
	}
	if emailTemplateDefinitions[item.Event].notificationFallback {
		values = walletEmailFields(item.Event, item.Language, values)
	}
	subjectTemplate, err := texttemplate.New("subject").Option("missingkey=error").Parse(item.Subject)
	if err != nil {
		return "", "", NewMessage("Invalid email subject template")
	}
	var subject bytes.Buffer
	subjectValues := make(map[string]any, len(values))
	for key, value := range values {
		if text, ok := value.(string); ok {
			text = strings.NewReplacer("\r", " ", "\n", " ", "\x00", "").Replace(text)
			value = truncateEmailSubjectValue(text, 240)
		}
		subjectValues[key] = value
	}
	if err := subjectTemplate.Execute(&subject, subjectValues); err != nil {
		return "", "", err
	}
	subjectText := strings.TrimSpace(subject.String())
	if subjectText == "" {
		subjectText = EmailText(item.Language, "Notification", "系统通知", "系統通知")
	}
	subjectText = truncateEmailSubjectValue(subjectText, 250)
	if subjectText == "" || len(subjectText) > 998 || strings.ContainsAny(subjectText, "\r\n\x00") {
		return "", "", NewMessage("Invalid rendered email subject")
	}
	bodyTemplate, err := template.New("body").Option("missingkey=error").Parse(item.HTML)
	if err != nil {
		return "", "", NewMessage("Invalid email HTML template")
	}
	var body bytes.Buffer
	if err := bodyTemplate.Execute(&body, values); err != nil {
		return "", "", err
	}
	if body.Len() > 256<<10 {
		return "", "", NewMessage("Rendered email content is too large")
	}
	return subjectText, body.String(), nil
}

func truncateEmailSubjectValue(value string, maxRunes int) string {
	runes := []rune(value)
	if len(runes) > maxRunes {
		return string(runes[:maxRunes])
	}
	return value
}

// Accept the whitespace and trim markers supported by Go template actions.
var emailFieldAction = regexp.MustCompile(`\{\{(-[ \t\r\n]+)?[ \t\r\n]*\.([A-Za-z][A-Za-z0-9]*)[ \t\r\n]*([ \t\r\n]-)?\}\}`)

func validateEmailTemplateForRender(item EmailTemplate) error {
	definition, ok := emailTemplateDefinitions[item.Event]
	if !ok || item.HTML == "" || item.Subject == "" {
		return NewMessage("Invalid email template")
	}
	present := make(map[string]bool, len(definition.fields))
	for _, part := range []string{item.Subject, item.HTML} {
		for _, match := range emailFieldAction.FindAllStringSubmatch(part, -1) {
			present[match[2]] = true
		}
	}
	var missing []string
	for _, field := range definition.fields {
		if !present[field] {
			missing = append(missing, "{{."+field+"}}")
		}
	}
	if len(missing) > 0 {
		return NewMessage("Email template for {{event}} ({{language}}) is missing {{variables}}.", map[string]any{
			"event": item.Event, "language": item.Language, "variables": strings.Join(missing, ", "),
		})
	}
	return nil
}

func RenderEmailTemplate(event, language string, values map[string]any) (string, string, error) {
	if _, ok := emailTemplateDefinitions[event]; !ok {
		return "", "", NewMessage("Unknown email template event")
	}
	language = NormalizeEmailTemplateLanguage(language)
	var selected, notification EmailTemplate
	OptionMapRWMutex.RLock()
	raw := OptionMap[EmailTemplateOptionKey]
	OptionMapRWMutex.RUnlock()
	if raw != "" {
		var config EmailTemplateConfig
		if err := UnmarshalJsonStr(raw, &config); err == nil {
			for _, item := range config.Templates {
				if item.Language != language {
					continue
				}
				if item.Event == event {
					selected = item
					break
				}
				if item.Event == EmailTemplateUserNotification {
					notification = item
				}
			}
		}
	}
	if selected.Event == "" && emailTemplateDefinitions[event].notificationFallback && customUserNotification(notification) {
		// An installation that only customized user_notification keeps its
		// previous mail layout until an event-specific template is saved.
		if values["Title"] != nil && values["Content"] != nil {
			subject, body, err := renderEmailTemplate(notification, map[string]any{
				"SystemName": values["SystemName"], "LogoURL": values["LogoURL"],
				"Title": values["Title"], "Content": values["Content"],
			})
			if err == nil {
				return subject, body, nil
			}
		}
	}
	if selected.Event == "" {
		selected = defaultEmailTemplate(event, language)
	}
	if selected.Event == "" {
		return "", "", NewMessage("Unknown email template event")
	}
	for _, field := range emailTemplateDefinitions[event].fields {
		if _, ok := values[field]; !ok {
			return "", "", fmt.Errorf("email template variable %s is missing", field)
		}
	}
	subject, body, err := renderEmailTemplate(selected, values)
	if err == nil {
		return subject, body, nil
	}
	return renderEmailTemplate(defaultEmailTemplate(event, language), values)
}

func RenderEmailTemplateDraft(item EmailTemplate, values map[string]any) (string, string, error) {
	item.Language = NormalizeEmailTemplateLanguage(item.Language)
	if err := validateEmailTemplate(item); err != nil {
		return "", "", err
	}
	for _, field := range emailTemplateDefinitions[item.Event].fields {
		if _, ok := values[field]; !ok {
			return "", "", fmt.Errorf("email template variable %s is missing", field)
		}
	}
	return renderEmailTemplate(item, values)
}
