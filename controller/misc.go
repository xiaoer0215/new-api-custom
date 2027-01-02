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
	return common.ResolveEmailLogoURL(raw, baseURL)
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
	subject, content := service.RenderSiteEmailTemplate(common.EmailTemplateVerification, lang, name, logo, origin, map[string]any{
		"Code": code, "Minutes": common.VerificationValidMinutes,
	})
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
	subject, content := service.RenderSiteEmailTemplate(common.EmailTemplatePasswordReset, lang, name, logo, serverAddress, map[string]any{
		"Link": link, "Minutes": common.VerificationValidMinutes,
	})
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
