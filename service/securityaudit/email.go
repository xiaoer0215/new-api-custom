package securityaudit

import (
	"fmt"
	"html"
	"slices"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/system_setting"
)

type auditEmailLanguage string

func (language auditEmailLanguage) text(en, zh, tw string) string {
	switch language {
	case "zh-CN":
		return zh
	case "zh-TW":
		return tw
	default:
		return en
	}
}

// SampleEmailContent uses the delivery layout with a synthetic request, never a stored incident.
func SampleEmailContent(language string) (string, string) {
	cfg := setting.DefaultSecurityAuditConfig(setting.RiskControlModule)
	event := &model.SecurityAuditEvent{
		RequestID: "sample-request-1042", Model: "example-model", Endpoint: "/v1/chat/completions",
		Mode: "pre_block", RiskLevel: "high", Action: "Block", CreatedAt: 1760094000,
	}
	return moderationEmailContent(cfg, event, Result{Engine: "keyword", Categories: []string{"keyword"}}, language)
}

// The security_audit event accepts only Title and Content. Content is a complete
// HTML document, so escape all dynamic text before passing it to the renderer.
func moderationEmailContent(cfg setting.SecurityAuditConfig, event *model.SecurityAuditEvent, result Result, language string) (string, string) {
	lang := auditEmailLanguage(common.ResolveEmailTemplateLanguage(language))
	text := lang.text
	siteName := strings.TrimSpace(common.SystemName)
	if siteName == "" {
		siteName = text("System", "系统", "系統")
	}
	code := moderationAuditCode(cfg)
	title := fmt.Sprintf("[%s] %s (%s)", siteName, text("Risk Control Alert", "安全审核提醒", "安全審核提醒"), code)
	greeting := text("Hello,", "您好，", "您好，")
	if name := strings.TrimSpace(event.Username); name != "" && name != auditRedacted && !strings.Contains(name, "@") {
		greeting = text("Hello, "+name+",", name+"，您好，", name+"，您好，")
	}
	createdAt := text("Unknown", "未知", "未知")
	if event.CreatedAt > 0 {
		createdAt = time.Unix(event.CreatedAt, 0).UTC().Format("2006-01-02 15:04:05 UTC")
	}
	trigger := text("Content safety policy match", "内容安全规则", "內容安全規則")
	if result.MatchedKeyword != "" || result.Engine == "keyword" {
		trigger = text("Keyword rule match", "关键词规则", "關鍵字規則")
	}
	endpoint, _, _ := strings.Cut(event.Endpoint, "?")
	rows := [][2]string{
		{text("Action", "处理结果", "處理結果"), lang.action(event)},
		{text("Risk Level", "风险等级", "風險等級"), lang.riskLevel(event.RiskLevel)},
		{text("Risk Categories", "风险类别", "風險類別"), lang.categories(result.Categories)},
		{text("Trigger Rule", "触发规则", "觸發規則"), trigger},
		{text("Review Time", "审核时间", "審核時間"), createdAt},
		{text("Model", "模型", "模型"), event.Model},
		{text("Endpoint", "请求接口", "請求端點"), endpoint},
		{text("Request ID", "请求编号", "請求編號"), event.RequestID},
	}
	brandMark := ""
	if logoURL := common.ResolveEmailLogoURL(common.Logo, system_setting.ServerAddress); logoURL != "" {
		brandMark = fmt.Sprintf(`<img src="%s" width="30" height="30" alt="%s" style="display:block;width:30px;height:30px;object-fit:contain;border:0;">`, html.EscapeString(logoURL), html.EscapeString(siteName))
	}
	var body strings.Builder
	fmt.Fprintf(&body, `<!doctype html>
<html lang="%s">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>%s</title></head>
<body style="margin:0;padding:0;background:#f1f4f8;color:#1c293f;font-family:Arial,'Microsoft YaHei',sans-serif;">
<table role="presentation" width="100%%" border="0" cellpadding="0" cellspacing="0" style="background:#f1f4f8;table-layout:fixed;">
<tr><td align="center" style="padding:30px 12px;">
<table role="presentation" width="100%%" border="0" cellpadding="0" cellspacing="0" style="max-width:580px;table-layout:fixed;background:#fff;border:1px solid #dbe2eb;border-radius:8px;text-align:left;word-break:break-word;overflow-wrap:anywhere;">
<tr><td style="padding:18px 22px;background:#172b45;color:#fff;border-radius:7px 7px 0 0;font-size:16px;line-height:24px;"><table role="presentation" border="0" cellpadding="0" cellspacing="0"><tr><td style="padding-right:10px;vertical-align:middle;">%s</td><td style="vertical-align:middle;"><strong>%s</strong> <span style="color:#c7d9ee;font-size:13px;">&nbsp; %s</span></td></tr></table></td></tr>
<tr><td style="padding:24px 22px 16px;">
<h1 style="margin:0 0 14px;font-size:23px;line-height:31px;color:#14273e;">%s</h1>
<p style="margin:0;font-size:15px;line-height:25px;color:#38506c;">%s %s</p></td></tr>
<tr><td style="padding:0 22px 18px;">
<table role="presentation" width="100%%" border="0" cellpadding="0" cellspacing="0" style="table-layout:fixed;border-collapse:collapse;">
<tr><td colspan="2" style="background:#fff4e3;padding:12px;color:#87430c;font-size:14px;line-height:23px;">%s &nbsp; <strong style="font-size:17px;">%s</strong></td></tr>`,
		lang, html.EscapeString(title), brandMark, html.EscapeString(siteName), text("Risk Control Center", "风控中心", "風控中心"),
		text("Security review notice", "请求安全审核提醒", "請求安全審核提醒"), html.EscapeString(greeting),
		text("A request from your account matched a content safety rule. Review the details below.", "您的账户有一条请求触发了内容安全规则，请核对以下记录。", "您的帳戶有一筆請求觸發了內容安全規則，請核對以下紀錄。"),
		text("Audit Code", "审核代码", "審核代碼"), code)
	for _, row := range rows {
		if row[1] == "" {
			continue
		}
		fmt.Fprintf(&body, `<tr><td width="36%%" valign="top" style="padding:10px 8px 10px 0;border-bottom:1px solid #e6ebf1;font-size:13px;line-height:21px;color:#52647b;">%s</td><td valign="top" style="padding:10px 0;border-bottom:1px solid #e6ebf1;font-size:14px;line-height:21px;color:#162b44;overflow-wrap:anywhere;word-break:break-word;">%s</td></tr>`, row[0], html.EscapeString(row[1]))
	}
	fmt.Fprintf(&body, `</table></td></tr>
<tr><td style="padding:0 22px 22px;font-size:14px;line-height:23px;color:#38506c;"><strong style="color:#14273e;">%s</strong>
<p style="margin:6px 0 0;">%s</p>`, text("Need a review?", "需要复核？", "需要複核？"),
		text("Contact an administrator with the request ID and audit code. Do not include your API key or the original request.", "如有疑问，请将请求编号和审核代码提供给管理员。请勿附上 API 密钥或原始请求内容。", "如有疑問，請將請求編號和審核代碼提供給管理員。請勿附上 API 金鑰或原始請求內容。"))
	if link := validTelegramGroupURL(common.TelegramGroupURL); common.TelegramGroupEnabled && link != "" {
		label := strings.TrimSpace(common.TelegramGroupText)
		if label == "" {
			label = text("Contact support on Telegram", "通过 Telegram 联系支持团队", "透過 Telegram 聯絡支援團隊")
		}
		fmt.Fprintf(&body, `<p style="margin:14px 0 0;"><a href="%s" style="display:inline-block;color:#fff;background:#164c87;padding:10px 14px;border-radius:5px;font-weight:bold;text-decoration:underline;">%s</a></p>`, html.EscapeString(link), html.EscapeString(label))
	}
	fmt.Fprintf(&body, `</td></tr><tr><td style="padding:16px 22px;background:#f8fafc;border-top:1px solid #e6ebf1;color:#52647b;font-size:12px;line-height:19px;">%s</td></tr>
</table></td></tr></table></body></html>`, text("This is an automated security notice. Please do not reply.", "本邮件由系统自动发送，请勿直接回复。", "本郵件由系統自動寄出，請勿直接回覆。"))
	return title, body.String()
}

func (language auditEmailLanguage) riskLevel(level string) string {
	switch strings.ToLower(strings.TrimSpace(level)) {
	case "critical", "high":
		return language.text("High", "高", "高")
	case "medium", "moderate":
		return language.text("Medium", "中", "中")
	case "low":
		return language.text("Low", "低", "低")
	default:
		return language.text("Unknown", "未知", "未知")
	}
}

func (language auditEmailLanguage) action(event *model.SecurityAuditEvent) string {
	if event.Mode == "observe" || event.Mode == "async_audit" {
		return language.text("Recorded for review", "已记录，供复核", "已記錄，供複核")
	}
	switch strings.ToLower(strings.TrimSpace(event.Action)) {
	case "block", "blocked", "reject", "rejected":
		return language.text("Blocked", "已拦截", "已攔截")
	case "allow", "allowed", "pass":
		return language.text("Allowed", "已放行", "已放行")
	case "warn":
		return language.text("Warning", "警告", "警告")
	case "error":
		return language.text("Review Error", "审核异常", "審核異常")
	default:
		return language.text("Unknown", "未知", "未知")
	}
}

func (language auditEmailLanguage) categories(categories []string) string {
	text := language.text
	labels := map[string]string{
		"keyword":                text("Keyword Match", "关键词命中", "關鍵字命中"),
		"cyber_policy":           text("Cyber Policy Match", "网络安全策略", "網路安全政策"),
		"harassment":             text("Harassment", "骚扰", "騷擾"),
		"harassment/threatening": text("Threatening Harassment", "威胁性骚扰", "威脅性騷擾"),
		"hate":                   text("Hate Speech", "仇恨言论", "仇恨言論"),
		"hate/threatening":       text("Threatening Hate Speech", "威胁性仇恨言论", "威脅性仇恨言論"),
		"illicit":                text("Illicit Content", "违法内容", "違法內容"),
		"illicit/violent":        text("Illicit Violent Content", "违法暴力内容", "違法暴力內容"),
		"self-harm":              text("Self-Harm", "自我伤害", "自我傷害"),
		"self-harm/instructions": text("Self-Harm Instructions", "自伤指导", "自傷指導"),
		"self-harm/intent":       text("Self-Harm Intent", "自伤意图", "自傷意圖"),
		"sexual":                 text("Sexual Content", "色情内容", "色情內容"),
		"sexual/minors":          text("Sexual Content Involving Minors", "涉及未成年人的色情内容", "涉及未成年人的色情內容"),
		"violence":               text("Violent Content", "暴力内容", "暴力內容"),
		"violence/graphic":       text("Graphic Violence", "血腥暴力", "血腥暴力"),
	}
	var result []string
	for _, category := range categories {
		label := labels[strings.ToLower(strings.TrimSpace(category))]
		if label == "" {
			label = text("Other", "其他", "其他")
		}
		if !slices.Contains(result, label) {
			result = append(result, label)
		}
	}
	if len(result) == 0 {
		return text("Uncategorized", "未分类", "未分類")
	}
	return strings.Join(result, text(", ", "、", "、"))
}
