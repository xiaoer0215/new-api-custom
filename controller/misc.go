package controller

import (
	"context"
	"errors"
	"fmt"
	"html"
	"net/http"
	"net/url"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/oauth"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/console_setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/system_setting"

	"github.com/gin-gonic/gin"
	"golang.org/x/sync/semaphore"
)

func buildEmailBrandLogo(systemName, logoURL string) string {
	return buildEmailBrandLogoWithBase(systemName, logoURL, "")
}

func buildEmailBrandLogoWithBase(systemName, logoURL, baseURL string) string {
	rawSystemName := strings.TrimSpace(systemName)
	if rawSystemName == "" {
		rawSystemName = "Service"
	}
	safeSystemName := html.EscapeString(rawSystemName)
	trimmedLogo := resolveEmailLogoURL(logoURL, baseURL)
	if trimmedLogo != "" {
		return fmt.Sprintf(`<img src="%s" width="42" height="42" alt="%s" style="display:block;width:42px;height:42px;border:0;outline:none;text-decoration:none;border-radius:10px;background:#ffffff;object-fit:contain;">`, html.EscapeString(trimmedLogo), safeSystemName)
	}
	initial := "S"
	for _, r := range rawSystemName {
		initial = html.EscapeString(strings.ToUpper(string(r)))
		break
	}
	return fmt.Sprintf(`<table role="presentation" width="42" height="42" cellspacing="0" cellpadding="0" style="width:42px;height:42px;border-collapse:separate;"><tr><td align="center" valign="middle" style="width:42px;height:42px;border-radius:10px;background:#2563eb;color:#ffffff;font-size:20px;line-height:42px;font-weight:900;font-family:Arial,Helvetica,sans-serif;">%s</td></tr></table>`, initial)
}

func resolveEmailLogoURL(raw, baseURL string) string {
	value := strings.TrimSpace(raw)
	if value == "" {
		value = "/logo.png"
	}

	parsed, err := url.Parse(value)
	if err == nil && (strings.EqualFold(parsed.Scheme, "http") || strings.EqualFold(parsed.Scheme, "https")) && parsed.Host != "" {
		return value
	}

	serverAddress := strings.TrimSpace(baseURL)
	if serverAddress == "" {
		serverAddress = strings.TrimSpace(system_setting.ServerAddress)
	}
	base, err := url.Parse(serverAddress)
	if err != nil || base.Host == "" || (base.Scheme != "http" && base.Scheme != "https") {
		return ""
	}
	if strings.HasPrefix(value, "//") {
		return base.Scheme + ":" + value
	}
	if strings.HasPrefix(value, "/") {
		base.Path = ""
		base.RawPath = ""
		base.RawQuery = ""
		base.Fragment = ""
		return strings.TrimRight(base.String(), "/") + value
	}
	return strings.TrimRight(base.String(), "/") + "/" + value
}

func requestEmailOrigin(c *gin.Context) string {
	host := strings.TrimSpace(strings.Split(c.GetHeader("X-Forwarded-Host"), ",")[0])
	if host == "" {
		host = strings.TrimSpace(c.Request.Host)
	}
	if host == "" {
		return ""
	}
	scheme := strings.TrimSpace(strings.Split(c.GetHeader("X-Forwarded-Proto"), ",")[0])
	if !strings.EqualFold(scheme, "http") && !strings.EqualFold(scheme, "https") {
		scheme = "http"
		if c.Request.TLS != nil {
			scheme = "https"
		}
	}
	return scheme + "://" + host
}

func buildEmailVerificationContent(systemName, logoURL, code string, validMinutes int, baseURL string) string {
	safeSystemName := html.EscapeString(strings.TrimSpace(systemName))
	if safeSystemName == "" {
		safeSystemName = "Service"
	}
	safeCode := html.EscapeString(code)
	brandLogo := buildEmailBrandLogoWithBase(systemName, logoURL, baseURL)

	return fmt.Sprintf(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Email Verification</title>
  </head>
  <body style="margin:0;padding:0;background:#eef3fb;color:#0f172a;-webkit-text-size-adjust:100%%;-ms-text-size-adjust:100%%;">
    <div style="display:none !important;visibility:hidden;mso-hide:all;max-height:0;max-width:0;overflow:hidden;opacity:0;color:transparent;font-size:1px;line-height:1px;">Your %s verification code is %s. It expires in %d minutes.</div>
    <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" border="0" style="width:100%%;background:#eef3fb;margin:0;padding:0;border-collapse:collapse;">
      <tr><td align="center" style="padding:32px 12px;">
        <table role="presentation" width="640" cellspacing="0" cellpadding="0" border="0" style="width:640px;max-width:640px;background:#ffffff;border:1px solid #d6e2f2;border-radius:20px;border-collapse:separate;font-family:Arial,Helvetica,sans-serif;">
          <tr><td bgcolor="#2563eb" style="padding:30px 36px 28px;background:#2563eb;border-radius:20px 20px 0 0;">
            <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;"><tr>
              <td width="62" valign="middle"><table role="presentation" width="54" height="54" cellspacing="0" cellpadding="0" border="0" style="width:54px;height:54px;background:#ffffff;border-radius:14px;border-collapse:separate;"><tr><td align="center" valign="middle" style="padding:6px;">%s</td></tr></table></td>
              <td valign="middle"><div style="font-size:21px;line-height:25px;font-weight:800;color:#ffffff;">%s</div><div style="margin-top:4px;font-size:12px;line-height:18px;letter-spacing:1.8px;text-transform:uppercase;color:#bfdbfe;font-weight:800;">Secure Email Verification</div></td>
              <td align="right" valign="middle" style="font-size:12px;line-height:18px;color:#dbeafe;font-weight:700;">10 MIN</td>
            </tr></table>
            <h1 style="margin:30px 0 0;font-size:30px;line-height:38px;font-weight:800;color:#ffffff;">Verify your email address</h1>
            <p style="margin:10px 0 0;font-size:15px;line-height:24px;color:#dbeafe;">Use the code below to continue with %s.</p>
            <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" border="0" style="margin-top:24px;border-collapse:collapse;"><tr><td width="34%%" height="4" bgcolor="#60a5fa" style="height:4px;background:#60a5fa;font-size:0;line-height:0;">&nbsp;</td><td width="2%%" height="4" style="height:4px;font-size:0;line-height:0;">&nbsp;</td><td width="30%%" height="4" bgcolor="#a78bfa" style="height:4px;background:#a78bfa;font-size:0;line-height:0;">&nbsp;</td><td width="2%%" height="4" style="height:4px;font-size:0;line-height:0;">&nbsp;</td><td width="32%%" height="4" bgcolor="#22d3ee" style="height:4px;background:#22d3ee;font-size:0;line-height:0;">&nbsp;</td></tr></table>
          </td></tr>
          <tr><td style="padding:32px 36px 16px;">
            <p style="margin:0 0 14px;font-size:16px;line-height:26px;color:#334155;">Hello,</p>
            <p style="margin:0;font-size:16px;line-height:26px;color:#334155;">A request was made to verify this email address for <strong style="color:#0f172a;">%s</strong>.</p>
            <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" border="0" style="margin:28px 0 24px;width:100%%;background:#f8fbff;border:1px solid #bfdbfe;border-radius:18px;border-collapse:separate;"><tr><td align="center" style="padding:28px 18px;"><div style="font-size:12px;line-height:18px;color:#64748b;letter-spacing:2px;text-transform:uppercase;font-weight:800;margin-bottom:14px;">Verification Code</div><table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" style="border-collapse:separate;background:#ffffff;border:2px solid #93c5fd;border-radius:16px;"><tr><td align="center" style="padding:16px 26px;font-size:38px;line-height:44px;font-weight:800;letter-spacing:9px;color:#2563eb;font-family:'Courier New',Courier,monospace;"><strong>%s</strong></td></tr></table><div style="margin-top:14px;font-size:12px;line-height:18px;color:#64748b;">Copy this code into the verification window.</div></td></tr></table>
            <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 22px;border-collapse:separate;border-spacing:0 10px;"><tr><td width="38" valign="top" style="width:38px;"><span style="display:inline-block;width:28px;height:28px;border-radius:14px;background:#eff6ff;color:#2563eb;text-align:center;line-height:28px;font-weight:800;font-size:14px;">1</span></td><td valign="top" style="font-size:14px;line-height:24px;color:#475569;">This code expires in <strong style="color:#0f172a;">%d minutes</strong>.</td></tr><tr><td width="38" valign="top" style="width:38px;"><span style="display:inline-block;width:28px;height:28px;border-radius:14px;background:#fff7ed;color:#ea580c;text-align:center;line-height:28px;font-weight:800;font-size:14px;">2</span></td><td valign="top" style="font-size:14px;line-height:24px;color:#475569;">Never share this code with anyone, including support staff.</td></tr></table>
            <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" border="0" style="width:100%%;background:#f8fafc;border:1px solid #e2e8f0;border-left:4px solid #2563eb;border-radius:14px;border-collapse:separate;"><tr><td style="padding:14px 16px;color:#64748b;font-size:13px;line-height:22px;">If you did not request this verification, no action is required. You can safely ignore this email.</td></tr></table>
          </td></tr>
          <tr><td style="padding:22px 36px 34px;"><table role="presentation" width="100%%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;"><tr><td height="1" style="height:1px;background:#e2e8f0;font-size:0;line-height:0;">&nbsp;</td></tr></table><p style="margin:18px 0 0;text-align:center;font-size:12px;line-height:20px;color:#94a3b8;">This is an automated message from %s. Please do not reply to this email.</p></td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`, safeSystemName, safeCode, validMinutes, brandLogo, safeSystemName, safeSystemName, safeSystemName, safeCode, validMinutes, safeSystemName)
}

func buildPasswordResetContent(systemName, logoURL, link string, validMinutes int, baseURL string) string {
	safeSystemName := html.EscapeString(strings.TrimSpace(systemName))
	if safeSystemName == "" {
		safeSystemName = "Service"
	}
	safeLink := html.EscapeString(link)
	brandLogo := buildEmailBrandLogoWithBase(systemName, logoURL, baseURL)

	return fmt.Sprintf(`<!doctype html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Password Reset</title></head>
<body style="margin:0;padding:0;background:#eef3fb;color:#0f172a;-webkit-text-size-adjust:100%%;-ms-text-size-adjust:100%%;">
<div style="display:none !important;visibility:hidden;mso-hide:all;max-height:0;max-width:0;overflow:hidden;opacity:0;color:transparent;font-size:1px;line-height:1px;">Reset your %s password. The link expires in %d minutes.</div>
<table role="presentation" width="100%%" cellspacing="0" cellpadding="0" border="0" style="width:100%%;background:#eef3fb;margin:0;padding:0;border-collapse:collapse;"><tr><td align="center" style="padding:32px 12px;">
<table role="presentation" width="640" cellspacing="0" cellpadding="0" border="0" style="width:640px;max-width:640px;background:#ffffff;border:1px solid #d6e2f2;border-radius:20px;border-collapse:separate;font-family:Arial,Helvetica,sans-serif;"><tr><td bgcolor="#0f766e" style="padding:30px 36px 28px;background:#0f766e;border-radius:20px 20px 0 0;">
<table role="presentation" width="100%%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;"><tr><td width="62" valign="middle"><table role="presentation" width="54" height="54" cellspacing="0" cellpadding="0" border="0" style="width:54px;height:54px;background:#ffffff;border-radius:14px;border-collapse:separate;"><tr><td align="center" valign="middle" style="padding:6px;">%s</td></tr></table></td><td valign="middle"><div style="font-size:21px;line-height:25px;font-weight:800;color:#ffffff;">%s</div><div style="margin-top:4px;font-size:12px;line-height:18px;letter-spacing:1.8px;text-transform:uppercase;color:#ccfbf1;font-weight:800;">Account Security</div></td></tr></table>
<h1 style="margin:30px 0 0;font-size:30px;line-height:38px;font-weight:800;color:#ffffff;">Reset your password</h1><p style="margin:10px 0 0;font-size:15px;line-height:24px;color:#ccfbf1;">We received a request to reset the password for your %s account.</p>
<table role="presentation" width="100%%" cellspacing="0" cellpadding="0" border="0" style="margin-top:24px;border-collapse:collapse;"><tr><td width="42%%" height="4" bgcolor="#5eead4" style="height:4px;background:#5eead4;font-size:0;line-height:0;">&nbsp;</td><td width="2%%" height="4" style="height:4px;font-size:0;line-height:0;">&nbsp;</td><td width="26%%" height="4" bgcolor="#93c5fd" style="height:4px;background:#93c5fd;font-size:0;line-height:0;">&nbsp;</td><td width="2%%" height="4" style="height:4px;font-size:0;line-height:0;">&nbsp;</td><td width="28%%" height="4" bgcolor="#a78bfa" style="height:4px;background:#a78bfa;font-size:0;line-height:0;">&nbsp;</td></tr></table>
</td></tr><tr><td style="padding:32px 36px 16px;"><p style="margin:0 0 18px;font-size:16px;line-height:26px;color:#334155;">Click the button below to set a new password.</p>
<table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" style="margin:28px auto;border-collapse:separate;"><tr><td align="center" bgcolor="#2563eb" style="border-radius:12px;background:#2563eb;"><a href="%s" style="display:inline-block;padding:14px 24px;border-radius:12px;background:#2563eb;color:#ffffff;text-decoration:none;font-size:15px;line-height:20px;font-weight:800;font-family:Arial,Helvetica,sans-serif;">Reset Password</a></td></tr></table>
<table role="presentation" width="100%%" cellspacing="0" cellpadding="0" border="0" style="width:100%%;background:#f8fafc;border:1px solid #e2e8f0;border-left:4px solid #0f766e;border-radius:14px;border-collapse:separate;"><tr><td style="padding:14px 16px;color:#64748b;font-size:13px;line-height:22px;">This link expires in <strong style="color:#0f172a;">%d minutes</strong>. If the button does not work, copy and paste this link into your browser:<br><span style="word-break:break-all;color:#2563eb;">%s</span></td></tr></table>
<p style="margin:18px 0 0;font-size:13px;line-height:22px;color:#64748b;">If you did not request a password reset, you can safely ignore this email.</p></td></tr><tr><td style="padding:22px 36px 34px;"><table role="presentation" width="100%%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;"><tr><td height="1" style="height:1px;background:#e2e8f0;font-size:0;line-height:0;">&nbsp;</td></tr></table><p style="margin:18px 0 0;text-align:center;font-size:12px;line-height:20px;color:#94a3b8;">This is an automated message from %s. Please do not reply to this email.</p></td></tr></table>
</td></tr></table></body></html>`, safeSystemName, validMinutes, brandLogo, safeSystemName, safeSystemName, safeLink, validMinutes, safeLink, safeSystemName)
}

func TestStatus(c *gin.Context) {
	err := model.PingDB()
	if err != nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{
			"success": false,
			"message": "Database connection failed",
		})
		return
	}
	// 鑾峰彇HTTP缁熻淇℃伅
	httpStats := middleware.GetStats()
	c.JSON(http.StatusOK, gin.H{
		"success":    true,
		"message":    "Server is running",
		"http_stats": httpStats,
	})
	return
}

func GetStatus(c *gin.Context) {
	passkeySetting := system_setting.PasskeySettingsSnapshot()
	cs := console_setting.GetConsoleSetting()
	oauthHost := strings.TrimSpace(strings.Split(c.GetHeader("X-Forwarded-Host"), ",")[0])
	if oauthHost == "" {
		oauthHost = c.Request.Host
	}
	githubClientID, _ := system_setting.GetGitHubOAuthCredentials(oauthHost)
	discordClientID, _ := system_setting.GetDiscordOAuthCredentials(oauthHost)
	linuxDOClientID, _ := system_setting.GetLinuxDOOAuthCredentials(oauthHost)
	common.OptionMapRWMutex.RLock()
	defer common.OptionMapRWMutex.RUnlock()
	botProtection, _ := system_setting.ParseBotProtectionConfig(common.OptionMap[system_setting.BotProtectionOptionKey])

	legalSetting := system_setting.GetLegalSettings()
	var siteTheme *system_setting.SiteTheme
	if raw := common.OptionMap[system_setting.SiteThemeOptionKey]; raw != "" {
		siteTheme, _ = system_setting.ParseSiteTheme(raw)
	}

	data := gin.H{
		"version":                          common.Version,
		"upstream_monitor_enabled":         true,
		"start_time":                       common.StartTime,
		"email_verification":               common.EmailVerificationEnabled,
		"github_oauth":                     common.GitHubOAuthEnabled,
		"github_client_id":                 githubClientID,
		"google_oauth":                     system_setting.GetGoogleSettings().Enabled,
		"google_client_id":                 system_setting.GetGoogleSettings().ClientId,
		"discord_oauth":                    system_setting.GetDiscordSettings().Enabled,
		"discord_client_id":                discordClientID,
		"linuxdo_oauth":                    common.LinuxDOOAuthEnabled,
		"linuxdo_client_id":                linuxDOClientID,
		"linuxdo_minimum_trust_level":      common.LinuxDOMinimumTrustLevel,
		"telegram_oauth":                   common.TelegramOAuthEnabled,
		"telegram_oauth_configured":        oauth.TelegramConfigurationError() == nil,
		"telegram_bot_name":                common.TelegramBotName,
		"theme":                            "default",
		"system_name":                      common.SystemName,
		"system_subtitle":                  common.SystemSubtitle,
		"auth_artwork_config":              common.OptionMap[system_setting.AuthArtworkOptionKey],
		"system_description":               common.SystemDescription,
		"seo_keywords":                     common.SeoKeywords,
		"seo_description":                  common.SeoDescription,
		"logo":                             common.Logo,
		"logo_dark":                        common.OptionMap["LogoDark"],
		"favicon":                          common.Favicon,
		"footer_html":                      common.Footer,
		"wechat_qrcode":                    common.WeChatAccountQRCodeImageURL,
		"wechat_login":                     common.WeChatAuthEnabled,
		"server_address":                   system_setting.ServerAddress,
		"force_language_enabled":           common.ForceLanguageEnabled,
		"forced_language":                  common.ForcedLanguage,
		"hide_language_switcher":           common.HideLanguageSwitcher,
		"show_profile_password_setup":      common.OptionMap["ShowProfilePasswordSetup"] != "false",
		"show_ai_helper_import":            common.OptionMap["ShowAIHelperImport"] != "false",
		"show_magpie_import":               common.OptionMap["ShowMagpieImport"] != "false",
		"show_client_downloads":            common.OptionMap["ShowClientDownloads"] == "true",
		"hide_simplified_chinese_language": common.HideSimplifiedChineseLanguage,
		"hide_language_from_user_id":       common.HideLanguageFromUserID,
		"hide_language_option":             common.HideLanguageOption,
		"browser_translate_disabled":       common.BrowserTranslateDisabled,
		"telegram_group_enabled":           common.TelegramGroupEnabled,
		"telegram_group_url":               common.TelegramGroupURL,
		"telegram_group_text":              common.TelegramGroupText,
		"pause_api_call_enabled":           common.PauseAPICallEnabled,
		"turnstile_check":                  common.TurnstileCheckEnabled,
		"turnstile_site_key":               common.TurnstileSiteKey,
		"turnstile_scopes":                 gin.H{"login_register": botProtection.LoginRegister, "login_failures": botProtection.LoginFailureChallenge, "account_security": botProtection.AccountSecurity, "checkin": botProtection.Checkin},
		"docs_link":                        operation_setting.GetGeneralSetting().DocsLink,
		"console_events_enabled":           true,
		"pricing_revision":                 model.PricingRevision(),
		"quota_per_unit":                   common.QuotaPerUnit,
		"quota_remind_enabled":             common.QuotaRemindEnabled,
		// 鍏煎鏃у墠绔細淇濈暀 display_in_currency锛屽悓鏃舵彁渚涙柊鐨?quota_display_type
		"display_in_currency":                     operation_setting.IsCurrencyDisplay(),
		"quota_display_type":                      operation_setting.GetQuotaDisplayType(),
		"custom_currency_symbol":                  operation_setting.GetGeneralSetting().CustomCurrencySymbol,
		"custom_currency_exchange_rate":           operation_setting.GetGeneralSetting().CustomCurrencyExchangeRate,
		"enable_batch_update":                     common.BatchUpdateEnabled,
		"enable_drawing":                          common.DrawingEnabled,
		"enable_task":                             common.TaskEnabled,
		"enable_data_export":                      common.DataExportEnabled,
		"data_export_default_time":                common.DataExportDefaultTime,
		"log_max_range_days":                      operation_setting.GetLogSetting().MaxRangeSeconds() / 86400,
		"default_collapse_sidebar":                common.DefaultCollapseSidebar,
		"mj_notify_enabled":                       setting.MjNotifyEnabled,
		"chats":                                   setting.Chats,
		"demo_site_enabled":                       operation_setting.DemoSiteEnabled,
		"self_use_mode_enabled":                   operation_setting.SelfUseModeEnabled,
		"register_page_disabled":                  common.RegisterPageDisabled,
		"invite_only_register_enabled":            common.InviteOnlyRegisterEnabled,
		"invite_only_register_quick_only_enabled": common.InviteOnlyRegisterQuickOnlyEnabled,
		"register_enabled":                        common.RegisterEnabled,
		"password_login_enabled":                  common.PasswordLoginEnabled,
		"password_register_enabled":               common.PasswordRegisterEnabled,
		"default_use_auto_group":                  setting.DefaultUseAutoGroup,
		"user_group_display_names":                setting.GetUserGroupDisplayNamesEnglishCopy(),
		"user_group_display_names_localized":      setting.GetUserGroupDisplayNamesCopy(),
		"user_group_icons":                        setting.GetUserGroupIconsCopy(),

		"usd_exchange_rate": getStatusUSDExchangeRate(c),
		"price":             operation_setting.Price,
		"stripe_unit_price": setting.StripeUnitPrice,

		"api_info_enabled":            cs.ApiInfoEnabled,
		"uptime_kuma_enabled":         cs.UptimeKumaEnabled,
		"announcements_enabled":       cs.AnnouncementsEnabled,
		"top_notice_enabled":          cs.TopNoticeEnabled,
		"top_notice_rotation_seconds": cs.TopNoticeRotationSec,
		"faq_enabled":                 cs.FAQEnabled,

		// 妯″潡绠＄悊閰嶇疆
		"site_corner_radius":                 common.OptionMap["SiteCornerRadius"],
		"site_theme":                         siteTheme,
		"HeaderNavModules":                   common.OptionMap["HeaderNavModules"],
		"SidebarModulesAdmin":                common.OptionMap["SidebarModulesAdmin"],
		"MemberUpgradeEnabled":               common.OptionMap["MemberUpgradeEnabled"],
		"MemberUpgradeAdminOnly":             common.OptionMap["MemberUpgradeAdminOnly"],
		"MemberUpgradeFAQ":                   common.OptionMap["MemberUpgradeFAQ"],
		"MemberUpgradeFAQZh":                 common.OptionMap["MemberUpgradeFAQZh"],
		"MemberUpgradeFAQZhTW":               common.OptionMap["MemberUpgradeFAQZhTW"],
		"MemberUpgradeFAQEn":                 common.OptionMap["MemberUpgradeFAQEn"],
		"MemberUpgradeBenefitsZh":            common.OptionMap["MemberUpgradeBenefitsZh"],
		"MemberUpgradeBenefitsZhTW":          common.OptionMap["MemberUpgradeBenefitsZhTW"],
		"MemberUpgradeBenefitsEn":            common.OptionMap["MemberUpgradeBenefitsEn"],
		"MemberBalanceConversionTitle":       common.OptionMap["MemberBalanceConversionTitle"],
		"MemberBalanceConversionContent":     common.OptionMap["MemberBalanceConversionContent"],
		"MemberBalanceConversionEnabled":     common.OptionMap["MemberBalanceConversionEnabled"],
		"MemberBalanceConversionTitleZh":     common.OptionMap["MemberBalanceConversionTitleZh"],
		"MemberBalanceConversionContentZh":   common.OptionMap["MemberBalanceConversionContentZh"],
		"MemberBalanceConversionTitleZhTW":   common.OptionMap["MemberBalanceConversionTitleZhTW"],
		"MemberBalanceConversionContentZhTW": common.OptionMap["MemberBalanceConversionContentZhTW"],
		"MemberBalanceConversionTitleEn":     common.OptionMap["MemberBalanceConversionTitleEn"],
		"MemberBalanceConversionContentEn":   common.OptionMap["MemberBalanceConversionContentEn"],

		"oidc_enabled":                system_setting.GetOIDCSettings().Enabled,
		"oidc_client_id":              system_setting.GetOIDCSettings().ClientId,
		"oidc_authorization_endpoint": system_setting.GetOIDCSettings().AuthorizationEndpoint,
		"oidc_display_name":           system_setting.GetOIDCSettings().GetEffectiveDisplayName(),
		"passkey_login":               passkeySetting.Enabled,
		"passkey_display_name":        passkeySetting.RPDisplayName,
		"passkey_rp_id":               passkeySetting.EffectiveRPID(),
		"passkey_rp_ids":              passkeySetting.RelyingPartyIDs(),
		"passkey_allow_insecure":      passkeySetting.AllowInsecureOrigin,
		"passkey_user_verification":   passkeySetting.UserVerification,
		"passkey_attachment":          passkeySetting.AttachmentPreference,
		"setup":                       constant.Setup,
		"user_agreement_enabled":      strings.TrimSpace(legalSetting.UserAgreement) != "",
		"privacy_policy_enabled":      strings.TrimSpace(legalSetting.PrivacyPolicy) != "",
		"topup_refund_policy_enabled": strings.TrimSpace(legalSetting.TopupRefundPolicy) != "",
		"checkin_enabled":             operation_setting.GetCheckinSetting().Enabled,
	}

	if cs.ContactMethods != "" {
		data["contact_methods"] = console_setting.PublicContactMethods(cs.ContactMethods)
	} else {
		data["contact_enabled"] = cs.ContactEnabled
		data["contact2_enabled"] = cs.Contact2Enabled
		if cs.ContactEnabled {
			data["contact_image"] = cs.ContactImage
			data["contact_title"] = cs.ContactTitle
			data["contact_title_zh_tw"] = cs.ContactTitleZhTw
			data["contact_caption"] = cs.ContactCaption
			data["contact_caption_zh_tw"] = cs.ContactCaptionZhTw
		}
		if cs.Contact2Enabled {
			data["contact_image2"] = cs.ContactImage2
			data["contact_title2"] = cs.ContactTitle2
			data["contact2_title_zh_tw"] = cs.Contact2TitleZhTw
			data["contact_caption2"] = cs.ContactCaption2
			data["contact2_caption_zh_tw"] = cs.Contact2CaptionZhTw
		}
	}
	if cs.ApiInfoEnabled {
		data["api_info"] = console_setting.GetApiInfo()
	}
	data["api_endpoints"] = cs.ApiEndpoints
	if cs.AnnouncementsEnabled {
		data["announcements"] = console_setting.GetAnnouncements()
		data["announcements_en"] = console_setting.GetJSONListForStatus(cs.AnnouncementsEn)
		data["announcements_zh_tw"] = console_setting.GetJSONListForStatus(cs.AnnouncementsZhTw)
	}
	if cs.TopNoticeEnabled {
		data["top_notice_items"] = console_setting.GetTopNoticeItems()
	}
	if cs.FAQEnabled {
		data["faq"] = console_setting.GetFAQ()
	}

	// Add enabled custom OAuth providers
	customProviders := oauth.GetEnabledCustomProviders()
	if len(customProviders) > 0 {
		type CustomOAuthInfo struct {
			Id                    int    `json:"id"`
			Name                  string `json:"name"`
			Slug                  string `json:"slug"`
			Icon                  string `json:"icon"`
			ClientId              string `json:"client_id"`
			AuthorizationEndpoint string `json:"authorization_endpoint"`
			Scopes                string `json:"scopes"`
		}
		providersInfo := make([]CustomOAuthInfo, 0, len(customProviders))
		for _, p := range customProviders {
			config := p.GetConfig()
			providersInfo = append(providersInfo, CustomOAuthInfo{
				Id:                    config.Id,
				Name:                  config.Name,
				Slug:                  config.Slug,
				Icon:                  config.Icon,
				ClientId:              config.ClientId,
				AuthorizationEndpoint: config.AuthorizationEndpoint,
				Scopes:                config.Scopes,
			})
		}
		data["custom_oauth_providers"] = providersInfo
	}

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    data,
	})
	return
}

func GetNotice(c *gin.Context) {
	common.OptionMapRWMutex.RLock()
	notice := common.OptionMap["Notice"]
	common.OptionMapRWMutex.RUnlock()
	serveRevalidatedJSON(c, notice)
}

func GetAbout(c *gin.Context) {
	common.OptionMapRWMutex.RLock()
	about := common.OptionMap["About"]
	common.OptionMapRWMutex.RUnlock()
	serveRevalidatedJSON(c, about)
}

func GetUserAgreement(c *gin.Context) {
	serveRevalidatedJSON(c, system_setting.GetLegalSettings().UserAgreement)
}

func GetPrivacyPolicy(c *gin.Context) {
	serveRevalidatedJSON(c, system_setting.GetLegalSettings().PrivacyPolicy)
}

func GetTopupRefundPolicy(c *gin.Context) {
	serveRevalidatedJSON(c, system_setting.GetLegalSettings().TopupRefundPolicy)
}

func GetMidjourney(c *gin.Context) {
	common.OptionMapRWMutex.RLock()
	defer common.OptionMapRWMutex.RUnlock()
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    common.OptionMap["Midjourney"],
	})
	return
}

func GetHomePageContent(c *gin.Context) {
	common.OptionMapRWMutex.RLock()
	homePageContent := common.OptionMap["HomePageContent"]
	common.OptionMapRWMutex.RUnlock()
	serveRevalidatedJSON(c, homePageContent)
}

// Limit anonymous email work independently of the per-IP request limits.
const maxAccountEmails = 32

var accountEmailSlots = semaphore.NewWeighted(maxAccountEmails)

// WaitForAccountEmails drains accepted work after HTTP shutdown, before the DB closes.
func WaitForAccountEmails(ctx context.Context) error {
	if err := accountEmailSlots.Acquire(ctx, maxAccountEmails); err != nil {
		return err
	}
	accountEmailSlots.Release(maxAccountEmails)
	return nil
}

// Keep both the account lookup and provider latency out of the HTTP response.
// Never pass a pooled Gin context or the original request to the worker.
func dispatchAccountEmail(c *gin.Context, email string, deliver func(email, lang, requestID string)) {
	lang, requestID := i18n.StatedLang(c), c.GetString(common.RequestIdKey)
	if !accountEmailSlots.TryAcquire(1) {
		common.ApiErrorStatus(c, http.StatusServiceUnavailable, common.NewMessage("Please try again later."))
		return
	}
	go func() {
		defer accountEmailSlots.Release(1)
		defer func() {
			if recover() != nil {
				common.SysError(common.LogText("Account email worker panicked (request %s)", requestID))
			}
		}()
		deliver(email, lang, requestID)
	}()
	c.JSON(http.StatusOK, gin.H{"success": true, "message": ""})
}

func SendEmailVerification(c *gin.Context) {
	affCode := strings.TrimSpace(c.Query("aff"))
	inviterId := 0
	if affCode != "" {
		inviterId, _ = model.GetUserIdByAffCode(affCode)
	}
	requireEmail, err := passwordRegistrationPolicy(affCode, inviterId)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if !requireEmail {
		common.ApiErrorT(c, "Email verification for registration is disabled")
		return
	}
	email, err := service.ValidateAccountEmail(c.Query("email"))
	if err != nil {
		writeSecurityOperationError(c, err)
		return
	}
	if !middleware.AllowBotProtection(c, email, "send", false) {
		return
	}
	origin := requestEmailOrigin(c)
	dispatchAccountEmail(c, email, func(email, lang, requestID string) {
		deliverRegistrationEmail(email, lang, requestID, origin, affCode, inviterId)
	})
}

func deliverRegistrationEmail(email, lang, requestID, origin, affCode string, inviterId int) {
	count, err := model.CountUsersByEmail(email)
	if err != nil {
		common.SysError(common.LogText("Registration email lookup failed (request %s)", requestID))
		return
	}
	if count > 0 {
		return
	}
	// Registration may have closed while the lookup was in flight.
	if requireEmail, err := passwordRegistrationPolicy(affCode, inviterId); err != nil || !requireEmail {
		return
	}
	common.OptionMapRWMutex.RLock()
	name, logo := common.SystemName, common.Logo
	common.OptionMapRWMutex.RUnlock()
	code := common.GenerateVerificationCode(6)
	subject := i18n.Translate(lang, i18n.MsgEmailVerificationSubject, map[string]any{"SystemName": name})
	content := buildEmailVerificationContent(name, logo, code, common.VerificationValidMinutes, origin)
	common.RegisterVerificationCodeWithKey(email, code, common.EmailVerificationPurpose)
	if err := common.SendAuthEmail(subject, email, content); err != nil {
		// A later delivery may already have replaced this code.
		common.ConsumeCodeWithKey(email, code, common.EmailVerificationPurpose)
		common.SysError(common.LogText("Registration email delivery failed (request %s, error %T)", requestID, err))
	}
}

func SendPasswordResetEmail(c *gin.Context) {
	if !requirePasswordLogin(c) {
		return
	}
	email := model.NormalizeEmail(c.Query("email"))
	if err := common.Validate.Var(email, "required,email"); err != nil {
		common.ApiErrorI18n(c, i18n.MsgInvalidParams)
		return
	}
	if !middleware.AllowBotProtection(c, email, "send", true) {
		return
	}
	dispatchAccountEmail(c, email, deliverPasswordResetEmail)
}

func deliverPasswordResetEmail(email, lang, requestID string) {
	user, err := model.GetUniqueUserByEmail(email)
	if err != nil {
		if !errors.Is(err, model.ErrEmailNotFound) {
			common.SysError(common.LogText("Password reset email lookup failed (request %s)", requestID))
		}
		return
	}
	storedEmail := model.NormalizeEmail(user.Email)
	if storedEmail == "" || storedEmail != email {
		return
	}
	common.OptionMapRWMutex.RLock()
	enabled, serverAddress := common.PasswordLoginEnabled, strings.TrimRight(system_setting.ServerAddress, "/")
	name, logo := common.SystemName, common.Logo
	common.OptionMapRWMutex.RUnlock()
	if !enabled {
		return
	}
	if preferred := user.GetSetting().Language; preferred != "" {
		lang = preferred
	}
	code := common.GenerateVerificationCode(0)
	link := fmt.Sprintf("%s/user/reset?email=%s&token=%s", serverAddress, url.QueryEscape(storedEmail), url.QueryEscape(code))
	subject := i18n.Translate(lang, i18n.MsgEmailPasswordResetSubject, map[string]any{"SystemName": name})
	content := buildPasswordResetContent(name, logo, link, common.VerificationValidMinutes, serverAddress)
	// Keep the mailbox spelling on file for delivery, including legacy mixed-case local parts.
	common.RegisterVerificationCodeWithKey(storedEmail, code, common.PasswordResetPurpose)
	if err := common.SendAuthEmail(subject, strings.TrimSpace(user.Email), content); err != nil {
		common.ConsumeCodeWithKey(storedEmail, code, common.PasswordResetPurpose)
		common.SysError(common.LogText("Password reset email delivery failed (request %s, error %T)", requestID, err))
	}
}

type PasswordResetRequest struct {
	Email string `json:"email"`
	Token string `json:"token"`
}

func ResetPassword(c *gin.Context) {
	if !requirePasswordLogin(c) {
		return
	}
	var req PasswordResetRequest
	err := common.DecodeJson(c.Request.Body, &req)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	req.Email = model.NormalizeEmail(req.Email)
	if req.Email == "" || req.Token == "" {
		common.ApiErrorI18n(c, i18n.MsgInvalidParams)
		return
	}
	if !middleware.AllowBotProtection(c, req.Email, "change", true) {
		return
	}
	if !common.ConsumeCodeWithKey(req.Email, req.Token, common.PasswordResetPurpose) {
		common.ApiErrorT(c, "Password reset link is invalid or has expired")
		return
	}
	password := common.GenerateVerificationCode(12)
	err = model.ResetUserPasswordByEmail(req.Email, password)
	if err != nil {
		if errors.Is(err, model.ErrEmailNotFound) || errors.Is(err, model.ErrEmailAmbiguous) {
			common.ApiErrorI18n(c, i18n.MsgUserPasswordResetLinkInvalid)
			return
		}
		common.ApiError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    password,
	})
	return
}

func getStatusUSDExchangeRate(c *gin.Context) float64 {
	fallback := operation_setting.USDExchangeRate
	if fallback <= 0 {
		fallback = 1
	}
	if !operation_setting.AutoUSDExchangeRateEnabled {
		return fallback
	}
	rate, _, err := service.GetRealtimeUSDToCNYRate(c.Request.Context())
	if err != nil || rate <= 0 {
		return fallback
	}
	return rate
}
