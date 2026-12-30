package model

import (
	"errors"
	"fmt"
	"maps"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/config"
	"github.com/QuantumNous/new-api/setting/console_setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/performance_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type Option struct {
	Key   string `json:"key" gorm:"primaryKey"`
	Value string `json:"value"`
}

func AllOption() ([]*Option, error) {
	var options []*Option
	var err error
	err = DB.Find(&options).Error
	return options, err
}

func InitOptionMap() {
	common.OptionMapRWMutex.Lock()
	common.OptionMap = make(map[string]string)

	// 添加原有的系统配置
	common.OptionMap["FileUploadPermission"] = strconv.Itoa(common.FileUploadPermission)
	common.OptionMap["FileDownloadPermission"] = strconv.Itoa(common.FileDownloadPermission)
	common.OptionMap["ImageUploadPermission"] = strconv.Itoa(common.ImageUploadPermission)
	common.OptionMap["ImageDownloadPermission"] = strconv.Itoa(common.ImageDownloadPermission)
	common.OptionMap["PasswordLoginEnabled"] = strconv.FormatBool(common.PasswordLoginEnabled)
	common.OptionMap["PasswordRegisterEnabled"] = strconv.FormatBool(common.PasswordRegisterEnabled)
	common.OptionMap["RegisterPageDisabled"] = strconv.FormatBool(common.RegisterPageDisabled)
	common.OptionMap["EmailVerificationEnabled"] = strconv.FormatBool(common.EmailVerificationEnabled)
	common.OptionMap["GitHubOAuthEnabled"] = strconv.FormatBool(common.GitHubOAuthEnabled)
	common.OptionMap["LinuxDOOAuthEnabled"] = strconv.FormatBool(common.LinuxDOOAuthEnabled)
	common.OptionMap["TelegramOAuthEnabled"] = strconv.FormatBool(common.TelegramOAuthEnabled)
	common.OptionMap["WeChatAuthEnabled"] = strconv.FormatBool(common.WeChatAuthEnabled)
	common.OptionMap["TurnstileCheckEnabled"] = strconv.FormatBool(common.TurnstileCheckEnabled)
	common.OptionMap["RegisterEnabled"] = strconv.FormatBool(common.RegisterEnabled)
	common.OptionMap["InviteOnlyRegisterEnabled"] = strconv.FormatBool(common.InviteOnlyRegisterEnabled)
	common.OptionMap["InviteOnlyRegisterQuickOnlyEnabled"] = strconv.FormatBool(common.InviteOnlyRegisterQuickOnlyEnabled)
	common.OptionMap["AutomaticDisableChannelEnabled"] = strconv.FormatBool(common.AutomaticDisableChannelEnabled)
	common.OptionMap["AutomaticEnableChannelEnabled"] = strconv.FormatBool(common.AutomaticEnableChannelEnabled)
	common.OptionMap["LogConsumeEnabled"] = strconv.FormatBool(common.LogConsumeEnabled)
	common.OptionMap["ErrorLogEnabled"] = strconv.FormatBool(constant.ErrorLogEnabled)
	common.OptionMap["DisplayInCurrencyEnabled"] = strconv.FormatBool(common.DisplayInCurrencyEnabled)
	common.OptionMap["DisplayTokenStatEnabled"] = strconv.FormatBool(common.DisplayTokenStatEnabled)
	common.OptionMap["DrawingEnabled"] = strconv.FormatBool(common.DrawingEnabled)
	common.OptionMap["DrawingTokenGroup"] = ""
	common.OptionMap["DrawingTokenModels"] = ""
	common.OptionMap["DrawingDefaultModel"] = ""
	common.OptionMap["DrawingCDNMode"] = "fastest"
	common.OptionMap["DrawingCDNProviders"] = "skyimg,litterbox_72h,scdn_cn,scdn_edgeone,scdn_anycast,tuchuang_xqd,wzapi_360"
	common.OptionMap["TaskEnabled"] = strconv.FormatBool(common.TaskEnabled)
	common.OptionMap["TaskPluginEnabled"] = strconv.FormatBool(constant.TaskPluginEnabled)
	jsplugin.DefaultRegistry.SetEnabled(constant.TaskPluginEnabled)
	common.OptionMap[setting.TaskPluginMarketplaceSourcesKey] = setting.TaskPluginMarketplaceSources2JsonString()
	common.OptionMap[setting.TaskPluginDisabledFactoryKeysKey] = "[]"
	jsplugin.DefaultRegistry.SetDisabledFactoryKeys(nil)
	common.OptionMap["DataExportEnabled"] = strconv.FormatBool(common.DataExportEnabled)
	common.OptionMap["ChannelDisableThreshold"] = strconv.FormatFloat(common.ChannelDisableThreshold, 'f', -1, 64)
	common.OptionMap["EmailDomainRestrictionEnabled"] = strconv.FormatBool(common.EmailDomainRestrictionEnabled)
	common.OptionMap["EmailAliasRestrictionEnabled"] = strconv.FormatBool(common.EmailAliasRestrictionEnabled)
	common.OptionMap["EmailDomainWhitelist"] = strings.Join(common.EmailDomainWhitelist, ",")
	common.OptionMap["SMTPServer"] = ""
	common.OptionMap["SMTPFrom"] = ""
	common.OptionMap["SMTPPort"] = strconv.Itoa(common.SMTPPort)
	common.OptionMap["SMTPAccount"] = ""
	common.OptionMap["SMTPToken"] = ""
	common.OptionMap["SMTPSSLEnabled"] = strconv.FormatBool(common.SMTPSSLEnabled)
	common.OptionMap["SMTPStartTLSEnabled"] = strconv.FormatBool(common.SMTPStartTLSEnabled)
	common.OptionMap["SMTPInsecureSkipVerify"] = strconv.FormatBool(common.SMTPInsecureSkipVerify)
	common.OptionMap["SMTPForceAuthLogin"] = strconv.FormatBool(common.SMTPForceAuthLogin)
	common.OptionMap["Notice"] = ""
	common.OptionMap["About"] = ""
	common.OptionMap["HomePageContent"] = ""
	common.OptionMap[system_setting.AuthArtworkOptionKey] = ""
	common.OptionMap[system_setting.BotProtectionOptionKey] = ""
	common.OptionMap[system_setting.IPRiskOptionKey] = ""
	common.OptionMap[system_setting.WebRegionRestrictionOptionKey] = "false"
	common.OptionMap[system_setting.WebRegionCountriesOptionKey] = ""
	common.OptionMap["Footer"] = common.Footer
	common.OptionMap["SystemName"] = common.SystemName
	common.OptionMap["SystemSubtitle"] = common.SystemSubtitle
	common.OptionMap["SystemDescription"] = common.SystemDescription
	common.OptionMap["SeoKeywords"] = common.SeoKeywords
	common.OptionMap["SeoDescription"] = common.SeoDescription
	common.OptionMap[system_setting.SitemapEnabledOptionKey] = "false"
	common.OptionMap["Logo"] = common.Logo
	common.OptionMap["LogoDark"] = ""
	common.OptionMap["Favicon"] = common.Favicon
	common.OptionMap["ServerAddress"] = ""
	common.OptionMap["TaskPublicAddress"] = system_setting.TaskPublicAddress
	common.OptionMap["WorkerUrl"] = system_setting.WorkerUrl
	common.OptionMap["WorkerValidKey"] = system_setting.WorkerValidKey
	common.OptionMap["WorkerAllowHttpImageRequestEnabled"] = strconv.FormatBool(system_setting.WorkerAllowHttpImageRequestEnabled)
	common.OptionMap["PayAddress"] = ""
	common.OptionMap["CustomCallbackAddress"] = ""
	common.OptionMap["EpayId"] = ""
	common.OptionMap["EpayKey"] = ""
	common.OptionMap["Price"] = strconv.FormatFloat(operation_setting.Price, 'f', -1, 64)
	common.OptionMap["USDExchangeRate"] = strconv.FormatFloat(operation_setting.USDExchangeRate, 'f', -1, 64)
	common.OptionMap["AutoUSDExchangeRateEnabled"] = strconv.FormatBool(operation_setting.AutoUSDExchangeRateEnabled)
	common.OptionMap["MinTopUp"] = strconv.Itoa(operation_setting.MinTopUp)
	common.OptionMap["StripeMinTopUp"] = strconv.Itoa(setting.StripeMinTopUp)
	common.OptionMap["StripeApiSecret"] = setting.StripeApiSecret
	common.OptionMap["StripeWebhookSecret"] = setting.StripeWebhookSecret
	common.OptionMap["StripePriceId"] = setting.StripePriceId
	common.OptionMap["StripeUnitPrice"] = strconv.FormatFloat(setting.StripeUnitPrice, 'f', -1, 64)
	common.OptionMap["StripePromotionCodesEnabled"] = strconv.FormatBool(setting.StripePromotionCodesEnabled)
	common.OptionMap["CreemApiKey"] = setting.CreemApiKey
	common.OptionMap["CreemProducts"] = setting.CreemProducts
	common.OptionMap["CreemTestMode"] = strconv.FormatBool(setting.CreemTestMode)
	common.OptionMap["CreemWebhookSecret"] = setting.CreemWebhookSecret
	common.OptionMap["WaffoEnabled"] = strconv.FormatBool(setting.WaffoEnabled)
	common.OptionMap["WaffoApiKey"] = setting.WaffoApiKey
	common.OptionMap["WaffoPrivateKey"] = setting.WaffoPrivateKey
	common.OptionMap["WaffoPublicCert"] = setting.WaffoPublicCert
	common.OptionMap["WaffoSandboxPublicCert"] = setting.WaffoSandboxPublicCert
	common.OptionMap["WaffoSandboxApiKey"] = setting.WaffoSandboxApiKey
	common.OptionMap["WaffoSandboxPrivateKey"] = setting.WaffoSandboxPrivateKey
	common.OptionMap["WaffoSandbox"] = strconv.FormatBool(setting.WaffoSandbox)
	common.OptionMap["WaffoMerchantId"] = setting.WaffoMerchantId
	common.OptionMap["WaffoNotifyUrl"] = setting.WaffoNotifyUrl
	common.OptionMap["WaffoReturnUrl"] = setting.WaffoReturnUrl
	common.OptionMap["WaffoSubscriptionReturnUrl"] = setting.WaffoSubscriptionReturnUrl
	common.OptionMap["WaffoCurrency"] = setting.WaffoCurrency
	common.OptionMap["WaffoUnitPrice"] = strconv.FormatFloat(setting.WaffoUnitPrice, 'f', -1, 64)
	common.OptionMap["WaffoMinTopUp"] = strconv.Itoa(setting.WaffoMinTopUp)
	common.OptionMap["WaffoPayMethods"] = setting.WaffoPayMethods2JsonString()
	common.OptionMap["WaffoPancakeMerchantID"] = setting.WaffoPancakeMerchantID
	common.OptionMap["WaffoPancakePrivateKey"] = setting.WaffoPancakePrivateKey
	common.OptionMap["WaffoPancakeReturnURL"] = setting.WaffoPancakeReturnURL
	common.OptionMap["WaffoPancakeUnitPrice"] = strconv.FormatFloat(setting.WaffoPancakeUnitPrice, 'f', -1, 64)
	common.OptionMap["WaffoPancakeMinTopUp"] = strconv.Itoa(setting.WaffoPancakeMinTopUp)
	common.OptionMap["WaffoPancakeStoreID"] = setting.WaffoPancakeStoreID
	common.OptionMap["WaffoPancakeProductID"] = setting.WaffoPancakeProductID
	common.OptionMap["WaffoPancakeExchangeRate"] = strconv.FormatFloat(setting.WaffoPancakeExchangeRate, 'f', -1, 64)
	common.OptionMap["WaffoPancakeAutoExchangeRate"] = strconv.FormatBool(setting.WaffoPancakeAutoExchangeRate)
	common.OptionMap["TopupGroupRatio"] = common.TopupGroupRatio2JSONString()
	common.OptionMap["TopupGroupCreditRatio"] = common.TopupGroupCreditRatio2JSONString()
	common.OptionMap["Chats"] = setting.Chats2JsonString()
	common.OptionMap["AutoGroups"] = setting.AutoGroups2JsonString()
	common.OptionMap["DefaultUseAutoGroup"] = strconv.FormatBool(setting.DefaultUseAutoGroup)
	common.OptionMap["MaxTokenAutoGroups"] = strconv.Itoa(setting.GetMaxTokenAutoGroups())
	common.OptionMap["PayMethods"] = operation_setting.PayMethods2JsonString()
	common.OptionMap["GitHubClientId"] = ""
	common.OptionMap["GitHubClientSecret"] = ""
	common.OptionMap[system_setting.GitHubOAuthDomainAppsOptionKey] = "[]"
	common.OptionMap["LinuxDOOAuthDomainApps"] = "[]"
	common.OptionMap["TelegramBotToken"] = ""
	common.OptionMap["TelegramBotName"] = ""
	common.OptionMap["WeChatServerAddress"] = ""
	common.OptionMap["WeChatServerToken"] = ""
	common.OptionMap["WeChatAccountQRCodeImageURL"] = ""
	common.OptionMap["TurnstileSiteKey"] = ""
	common.OptionMap["TurnstileSecretKey"] = ""
	common.OptionMap["QuotaForNewUser"] = strconv.Itoa(common.QuotaForNewUser)
	common.OptionMap["QuotaForInviter"] = strconv.Itoa(common.QuotaForInviter)
	common.OptionMap["QuotaForInvitee"] = strconv.Itoa(common.QuotaForInvitee)
	common.OptionMap["AffiliateCommissionPercentage"] = strconv.FormatFloat(common.AffiliateCommissionPercentage, 'f', -1, 64)
	common.OptionMap["AffiliateCommissionTiers"] = common.AffiliateCommissionTiersToJSONString()
	common.OptionMap["AffiliateEnabled"] = strconv.FormatBool(common.AffiliateEnabled)
	common.OptionMap["AffiliateHoldDays"] = strconv.Itoa(common.AffiliateHoldDays)
	common.OptionMap["AffiliateUserDefaultVisible"] = strconv.FormatBool(common.AffiliateUserDefaultVisible)
	common.OptionMap["AffiliateTransferEnabled"] = strconv.FormatBool(common.AffiliateTransferEnabled)
	common.OptionMap["AffiliateWithdrawEnabled"] = strconv.FormatBool(common.AffiliateWithdrawEnabled)
	common.OptionMap["AffiliateWithdrawBalanceEnabled"] = strconv.FormatBool(common.AffiliateWithdrawBalanceEnabled)
	common.OptionMap["AffiliateWithdrawAlipayEnabled"] = strconv.FormatBool(common.AffiliateWithdrawAlipayEnabled)
	common.OptionMap["AffiliateWithdrawUSDTEnabled"] = strconv.FormatBool(common.AffiliateWithdrawUSDTEnabled)
	common.OptionMap["AffiliateMinWithdrawQuota"] = strconv.Itoa(common.AffiliateMinWithdrawQuota)
	common.OptionMap["AffiliateBackfillHistoricalTopupEnabled"] = strconv.FormatBool(common.AffiliateBackfillHistoricalTopupEnabled)
	common.OptionMap["AffiliateLeaderboardEnabled"] = strconv.FormatBool(common.AffiliateLeaderboardEnabled)
	common.OptionMap["AffiliateCodeResetLimit"] = strconv.Itoa(common.AffiliateCodeResetLimit)
	common.OptionMap["AffiliateWithdrawNotice"] = ""
	common.OptionMap["InvitationRegisterReward"] = strconv.FormatFloat(operation_setting.InvitationRegisterReward, 'f', -1, 64)
	common.OptionMap["InvitationFirstTopupThreshold"] = strconv.FormatFloat(operation_setting.InvitationFirstTopupThreshold, 'f', -1, 64)
	common.OptionMap["InvitationFirstTopupReward"] = strconv.FormatFloat(operation_setting.InvitationFirstTopupReward, 'f', -1, 64)
	common.OptionMap["InvitationRewardRule"] = operation_setting.InvitationRewardRule
	common.OptionMap["QuotaRemindEnabled"] = strconv.FormatBool(common.QuotaRemindEnabled)
	common.OptionMap["QuotaTimeWarning30mEnabled"] = "true"
	common.OptionMap["QuotaTimeWarning10mEnabled"] = "true"
	common.OptionMap["QuotaRemindThreshold"] = strconv.Itoa(common.QuotaRemindThreshold)
	common.OptionMap["PreConsumedQuota"] = strconv.Itoa(common.PreConsumedQuota)
	common.OptionMap["ModelRequestRateLimitCount"] = strconv.Itoa(setting.ModelRequestRateLimitCount)
	common.OptionMap["ModelRequestRateLimitDurationMinutes"] = strconv.Itoa(setting.ModelRequestRateLimitDurationMinutes)
	common.OptionMap["ModelRequestRateLimitSuccessCount"] = strconv.Itoa(setting.ModelRequestRateLimitSuccessCount)
	common.OptionMap["ModelRequestRateLimitGroup"] = setting.ModelRequestRateLimitGroup2JSONString()
	common.OptionMap["ModelRatio"] = ratio_setting.ModelRatio2JSONString()
	common.OptionMap["ModelPrice"] = ratio_setting.ModelPrice2JSONString()
	common.OptionMap["CacheRatio"] = ratio_setting.CacheRatio2JSONString()
	common.OptionMap["CreateCacheRatio"] = ratio_setting.CreateCacheRatio2JSONString()
	common.OptionMap["GroupRatio"] = ratio_setting.GroupRatio2JSONString()
	common.OptionMap["GroupRatioDiscounts"] = ratio_setting.GroupRatioDiscounts2JSONString()
	common.OptionMap["GroupGroupRatio"] = ratio_setting.GroupGroupRatio2JSONString()
	common.OptionMap["GroupGroupRatioDiscounts"] = ratio_setting.GroupGroupRatioDiscounts2JSONString()
	common.OptionMap["UserUsableGroups"] = setting.UserUsableGroups2JSONString()
	common.OptionMap["UserGroupDisplayNames"] = setting.UserGroupDisplayNames2JSONString()
	common.OptionMap["UserGroupIcons"] = setting.UserGroupIcons2JSONString()
	common.OptionMap["CompletionRatio"] = ratio_setting.CompletionRatio2JSONString()
	common.OptionMap["ImageRatio"] = ratio_setting.ImageRatio2JSONString()
	common.OptionMap["AudioRatio"] = ratio_setting.AudioRatio2JSONString()
	common.OptionMap["AudioCompletionRatio"] = ratio_setting.AudioCompletionRatio2JSONString()
	common.OptionMap["TopUpLink"] = common.TopUpLink
	common.OptionMap["ForceLanguageEnabled"] = strconv.FormatBool(common.ForceLanguageEnabled)
	common.OptionMap["ForcedLanguage"] = common.ForcedLanguage
	common.OptionMap["HideLanguageSwitcher"] = strconv.FormatBool(common.HideLanguageSwitcher)
	common.OptionMap["ShowProfilePasswordSetup"] = "true"
	common.OptionMap["ShowAIHelperImport"] = "true"
	common.OptionMap["ShowMagpieImport"] = "true"
	common.OptionMap["ShowClientDownloads"] = "false"
	common.OptionMap["HideSimplifiedChineseLanguage"] = strconv.FormatBool(common.HideSimplifiedChineseLanguage)
	common.OptionMap["HideLanguageFromUserID"] = ""
	if common.HideLanguageFromUserID > 0 {
		common.OptionMap["HideLanguageFromUserID"] = strconv.Itoa(common.HideLanguageFromUserID)
	}
	common.OptionMap["HideLanguageOption"] = common.HideLanguageOption
	common.OptionMap["BrowserTranslateDisabled"] = strconv.FormatBool(common.BrowserTranslateDisabled)
	common.OptionMap["TelegramGroupEnabled"] = strconv.FormatBool(common.TelegramGroupEnabled)
	common.OptionMap["TelegramGroupURL"] = common.TelegramGroupURL
	common.OptionMap["TelegramGroupText"] = common.TelegramGroupText
	common.OptionMap["PauseAPICallEnabled"] = strconv.FormatBool(common.PauseAPICallEnabled)
	common.OptionMap["AllowedCallbackDomains"] = operation_setting.AllowedCallbackDomains
	common.OptionMap["payment_setting.amount_options"] = func() string {
		b, e := common.Marshal(operation_setting.GetPaymentSetting().AmountOptions)
		if e != nil {
			return "[]"
		}
		return string(b)
	}()
	common.OptionMap["payment_setting.amount_discount"] = func() string {
		b, e := common.Marshal(operation_setting.GetPaymentSetting().AmountDiscount)
		if e != nil {
			return "{}"
		}
		return string(b)
	}()
	common.OptionMap["payment_setting.amount_gift"] = func() string {
		b, e := common.Marshal(operation_setting.GetPaymentSetting().AmountGift)
		if e != nil {
			return "{}"
		}
		return string(b)
	}()
	common.OptionMap["payment_setting.custom_discount"] = strconv.FormatFloat(operation_setting.GetPaymentSetting().CustomDiscount, 'f', -1, 64)
	common.OptionMap["payment_setting.group_amount_overrides"] = func() string {
		b, e := common.Marshal(operation_setting.GetPaymentSetting().GroupAmountOverrides)
		if e != nil {
			return "{}"
		}
		return string(b)
	}()
	common.OptionMap["payment_setting.group_min_topup"] = func() string {
		b, e := common.Marshal(operation_setting.GetPaymentSetting().GroupMinTopup)
		if e != nil {
			return "{}"
		}
		return string(b)
	}()
	common.OptionMap["payment_setting.processing_fee_threshold"] = strconv.FormatFloat(operation_setting.GetPaymentSetting().ProcessingFeeThreshold, 'f', -1, 64)
	common.OptionMap["payment_setting.processing_fee_amount"] = strconv.FormatFloat(operation_setting.GetPaymentSetting().ProcessingFeeAmount, 'f', -1, 64)
	common.OptionMap["payment_setting.processing_fee_rate"] = strconv.FormatFloat(operation_setting.GetPaymentSetting().ProcessingFeeRate, 'f', -1, 64)
	common.OptionMap["payment_setting.processing_fee_methods"] = func() string {
		b, e := common.Marshal(operation_setting.GetPaymentSetting().ProcessingFeeMethods)
		if e != nil {
			return "[]"
		}
		return string(b)
	}()
	common.OptionMap["payment_setting.processing_fee_tiers"] = func() string {
		b, e := common.Marshal(operation_setting.GetPaymentSetting().ProcessingFeeTiers)
		if e != nil {
			return "[]"
		}
		return string(b)
	}()
	common.OptionMap["payment_setting.deduct_fee_mode_enabled"] = strconv.FormatBool(operation_setting.GetPaymentSetting().DeductFeeModeEnabled)
	common.OptionMap["payment_setting.deduct_fee_mode_start_user_id"] = strconv.Itoa(operation_setting.GetPaymentSetting().DeductFeeModeStartUserID)
	common.OptionMap["payment_setting.deduct_fee_mode_whitelist_ids"] = operation_setting.GetPaymentSetting().DeductFeeModeWhitelistIDs
	common.OptionMap["payment_setting.deduct_fee_mode_hidden_methods"] = func() string {
		b, e := common.Marshal(operation_setting.GetPaymentSetting().DeductFeeModeHiddenMethods)
		if e != nil {
			return "[]"
		}
		return string(b)
	}()
	common.OptionMap["payment_setting.user_restrictions"] = func() string {
		b, e := common.Marshal(operation_setting.GetPaymentSetting().UserRestrictions)
		if e != nil {
			return "[]"
		}
		return string(b)
	}()
	//common.OptionMap["ChatLink"] = common.ChatLink
	//common.OptionMap["ChatLink2"] = common.ChatLink2
	common.OptionMap["QuotaPerUnit"] = strconv.FormatFloat(common.QuotaPerUnit, 'f', -1, 64)
	common.OptionMap["RetryTimes"] = strconv.Itoa(common.RetryTimes)
	common.OptionMap["DataExportInterval"] = strconv.Itoa(common.DataExportInterval)
	common.OptionMap["DataExportDefaultTime"] = common.DataExportDefaultTime
	common.OptionMap["DefaultCollapseSidebar"] = strconv.FormatBool(common.DefaultCollapseSidebar)
	common.OptionMap["MemberUpgradeEnabled"] = "true"
	common.OptionMap["MemberUpgradeAdminOnly"] = "false"
	common.OptionMap["MemberUpgradeFAQ"] = `[
  {"question":"What happens when my PRO plan expires?","answer":"Your account returns to the standard user state. Historical data and account settings remain unchanged."},
  {"question":"Can I change plans before the current plan expires?","answer":"A new plan can be purchased after the current plan expires, subject to the plan rules configured by the administrator."},
  {"question":"Can a PRO purchase be refunded?","answer":"Subscription purchases are non-refundable after activation. Please review the plan details before confirming payment."}
]`
	common.OptionMap["MemberUpgradeFAQZh"] = ""
	common.OptionMap["MemberUpgradeFAQZhTW"] = ""
	common.OptionMap["MemberUpgradeFAQEn"] = ""
	common.OptionMap["MemberUpgradeBenefitsZh"] = `[
  {"title":"PRO 身份展示","description":"在个人资料及相关页面显示 PRO 专属身份标识。"},
  {"title":"优惠使用费率","description":"升级后使用 PRO 套餐配置的更低基础价格。"},
  {"title":"每日签到奖励","description":"每日签到可获得额外额度奖励。"},
  {"title":"优先体验","description":"PRO 用户可优先体验部分新功能。"},
  {"title":"会员数据面板","description":"查看会员状态、使用统计和相关数据。"},
  {"title":"优先技术支持","description":"PRO 用户享有更快的问题响应和技术支持。"}
]`
	common.OptionMap["MemberUpgradeBenefitsZhTW"] = common.OptionMap["MemberUpgradeBenefitsZh"]
	common.OptionMap["MemberUpgradeBenefitsEn"] = `[
  {"title":"PRO identity display","description":"Show a premium PRO badge on personal and related pages."},
  {"title":"Preferential usage rates","description":"Use lower base pricing configured for PRO plans after upgrade."},
  {"title":"Daily check-in rewards","description":"Daily check-ins can provide extra quota rewards."},
  {"title":"Priority experience","description":"PRO users can access selected new capabilities earlier."},
  {"title":"Membership data panel","description":"View membership status, usage statistics, and analytics."},
  {"title":"Priority technical support","description":"PRO users receive faster issue response and support."}
]`
	common.OptionMap["MemberBalanceConversionTitle"] = ""
	common.OptionMap["MemberBalanceConversionContent"] = ""
	common.OptionMap["MemberBalanceConversionEnabled"] = "true"
	common.OptionMap["MemberBalanceConversionTitleZh"] = ""
	common.OptionMap["MemberBalanceConversionContentZh"] = ""
	common.OptionMap["MemberBalanceConversionTitleZhTW"] = ""
	common.OptionMap["MemberBalanceConversionContentZhTW"] = ""
	common.OptionMap["MemberBalanceConversionTitleEn"] = ""
	common.OptionMap["MemberBalanceConversionContentEn"] = ""
	common.OptionMap["MjNotifyEnabled"] = strconv.FormatBool(setting.MjNotifyEnabled)
	common.OptionMap["MjAccountFilterEnabled"] = strconv.FormatBool(setting.MjAccountFilterEnabled)
	common.OptionMap["MjModeClearEnabled"] = strconv.FormatBool(setting.MjModeClearEnabled)
	common.OptionMap["MjForwardUrlEnabled"] = strconv.FormatBool(setting.MjForwardUrlEnabled)
	common.OptionMap["MjActionCheckSuccessEnabled"] = strconv.FormatBool(setting.MjActionCheckSuccessEnabled)
	common.OptionMap["DemoSiteEnabled"] = strconv.FormatBool(operation_setting.DemoSiteEnabled)
	common.OptionMap["SelfUseModeEnabled"] = strconv.FormatBool(operation_setting.SelfUseModeEnabled)
	common.OptionMap["ModelRequestRateLimitEnabled"] = strconv.FormatBool(setting.ModelRequestRateLimitEnabled)
	common.OptionMap["CheckSensitiveEnabled"] = strconv.FormatBool(setting.CheckSensitiveEnabled)
	common.OptionMap["CheckSensitiveOnPromptEnabled"] = strconv.FormatBool(setting.CheckSensitiveOnPromptEnabled)
	common.OptionMap["StopOnSensitiveEnabled"] = strconv.FormatBool(setting.StopOnSensitiveEnabled)
	common.OptionMap["SensitiveWords"] = setting.SensitiveWordsToString()
	common.OptionMap[setting.CyberSessionBlockEnabledOption] = "false"
	common.OptionMap[setting.CyberSessionBlockTTLSecondsOption] = "3600"
	common.OptionMap[setting.CyberPolicyUserAllowlistOption] = ""
	common.OptionMap["StreamCacheQueueLength"] = strconv.Itoa(setting.StreamCacheQueueLength)
	common.OptionMap["AutomaticDisableKeywords"] = operation_setting.AutomaticDisableKeywordsToString()
	common.OptionMap["AutomaticDisableStatusCodes"] = operation_setting.AutomaticDisableStatusCodesToString()
	common.OptionMap["AutomaticRetryStatusCodes"] = operation_setting.AutomaticRetryStatusCodesToString()
	common.OptionMap["ExposeRatioEnabled"] = strconv.FormatBool(ratio_setting.IsExposeRatioEnabled())

	// 自动添加所有注册的模型配置
	modelConfigs := config.GlobalConfig.ExportAllConfigs()
	maps.Copy(common.OptionMap, modelConfigs)

	common.OptionMapRWMutex.Unlock()
	if err := LoadOptionsFromDatabase(); err != nil {
		common.SysError(common.LogText("failed to load options from database: %s", err.Error()))
	}
}

// LoadOptionsFromDatabase applies every stored option. A failed read keeps
// the options in memory as they are.
func LoadOptionsFromDatabase() error {
	requestPolicyOptionMutex.Lock()
	defer requestPolicyOptionMutex.Unlock()
	passkeyOptionMutex.Lock()
	defer passkeyOptionMutex.Unlock()
	options, err := AllOption()
	if err != nil {
		return err
	}
	defer func() {
		if err := refreshRequestPolicySnapshot(); err != nil {
			common.SysError("invalid request policy: " + err.Error())
		}
	}()
	passkeyOptions := make(map[string]string)
	regionEnabled := "false"
	var regionCountries *Option
	for _, option := range options {
		switch option.Key {
		case system_setting.WebRegionRestrictionOptionKey:
			regionEnabled = option.Value
			continue
		case system_setting.WebRegionCountriesOptionKey:
			regionCountries = option
			continue
		}
		if IsPasskeyDomainOption(option.Key) {
			passkeyOptions[option.Key] = option.Value
			continue
		}
		err := updateOptionMap(option.Key, option.Value)
		if err != nil {
			common.SysLog(fmt.Sprintf("failed to update option map for %s: %v", option.Key, err))
		}
	}
	countries := ""
	if regionCountries != nil {
		countries = regionCountries.Value
	} else if regionEnabled == "true" {
		// Installations predating the country selector used CN when the switch was on.
		countries = "CN"
	}
	common.OptionMapRWMutex.Lock()
	common.OptionMap[system_setting.WebRegionRestrictionOptionKey] = regionEnabled
	common.OptionMap[system_setting.WebRegionCountriesOptionKey] = countries
	common.OptionMapRWMutex.Unlock()
	applyPasskeyDomainOptions(passkeyOptions)
	return nil
}

func SyncOptions(frequency int) {
	for {
		time.Sleep(time.Duration(frequency) * time.Second)
		common.SysLog(common.LogText("syncing options from database"))
		if err := LoadOptionsFromDatabase(); err != nil {
			common.SysError(common.LogText("failed to load options from database: %s", err.Error()))
		}
	}
}

func validateOptionValue(key string, value string) error {
	switch key {
	case "QuotaRemindEnabled", "QuotaTimeWarning30mEnabled", "QuotaTimeWarning10mEnabled":
		if value != "true" && value != "false" {
			return fmt.Errorf("%s must be true or false", key)
		}
	}
	if key == "AffiliateHoldDays" {
		days, err := strconv.Atoi(value)
		if err != nil || days < 0 || days > 365 {
			return errors.New("affiliate hold days must be an integer between 0 and 365")
		}
	}
	if key == console_setting.ContactMethodsOptionKey {
		return console_setting.ValidateConsoleSettings(value, "ContactMethods")
	}
	if key == system_setting.WebRegionCountriesOptionKey {
		_, err := system_setting.NormalizeWebRegionCountries(value)
		return err
	}
	if key == system_setting.WebRegionRestrictionOptionKey && value != "true" && value != "false" {
		return fmt.Errorf("WebRegionRestrictionEnabled must be true or false")
	}
	if key == system_setting.BotProtectionOptionKey {
		_, err := system_setting.ParseBotProtectionConfig(value)
		return err
	}
	if key == system_setting.IPRiskOptionKey {
		_, err := system_setting.ParseIPRiskConfig(value)
		return err
	}
	if key == system_setting.AuthArtworkOptionKey {
		return system_setting.ValidateAuthArtworkConfig(value)
	}
	if key == system_setting.SiteThemeOptionKey {
		_, err := system_setting.ParseSiteTheme(value)
		return err
	}
	if key == legacyAccessTokenRetireAtKey {
		return errLegacyRetireAtReadOnly
	}
	if err := operation_setting.ValidateQuotaOption(key, value); err != nil {
		return err
	}
	if err := operation_setting.ValidateEpaySignOption(key, value); err != nil {
		return err
	}
	if err := operation_setting.ValidateModelSquareOption(key, value); err != nil {
		return err
	}
	if key == "EmailProvider" || key == "ResendApiKey" || key == "ResendFrom" {
		if key == "EmailProvider" && value != "smtp" && value != "resend" {
			return common.NewMessage("Email sending method must be SMTP or Resend")
		}
		common.OptionMapRWMutex.RLock()
		settings := map[string]string{
			"EmailProvider": common.OptionMap["EmailProvider"],
			"ResendApiKey":  common.OptionMap["ResendApiKey"],
			"ResendFrom":    common.OptionMap["ResendFrom"],
		}
		common.OptionMapRWMutex.RUnlock()
		settings[key] = value
		// While Resend is the active method, a change must keep settings it can
		// send with. Inactive drafts are checked when Resend is turned on.
		if settings["EmailProvider"] == "resend" {
			return common.ValidateResendConfiguration(settings["ResendApiKey"], settings["ResendFrom"])
		}
	}
	if key == "ResendKeyConfigured" {
		return common.NewMessage("Resend key configuration status is read-only")
	}
	if key == operation_setting.ToolPriceOptionKey {
		return operation_setting.ValidateToolPricesJSON(value)
	}
	if key == operation_setting.ChannelTestConcurrencyOptionKey {
		return operation_setting.ValidateChannelTestConcurrency(value)
	}
	if key == operation_setting.LogMaxRangeDaysOptionKey {
		return operation_setting.ValidateLogMaxRangeDays(value)
	}
	if key == operation_setting.SystemTaskRetentionDaysOptionKey {
		return operation_setting.ValidateSystemTaskRetentionDays(value)
	}
	if key == "MaxTokenAutoGroups" {
		return setting.ValidateMaxTokenAutoGroups(value)
	}
	return nil
}

func UpdateOption(key string, value string) error {
	switch key {
	case "QuotaRemindEnabled", "QuotaTimeWarning30mEnabled", "QuotaTimeWarning10mEnabled":
		return UpdateOptionsBulk(map[string]string{key: value})
	}
	if key == "SidebarModulesAdmin" {
		return UpdateOptionsBulk(map[string]string{key: value})
	}
	if key == "AffiliateHoldDays" {
		return UpdateOptionsBulk(map[string]string{key: value})
	}
	if key == console_setting.ContactMethodsOptionKey {
		return UpdateOptionsBulk(map[string]string{key: value})
	}
	if key == system_setting.WebRegionRestrictionOptionKey || key == system_setting.WebRegionCountriesOptionKey {
		return UpdateOptionsBulk(map[string]string{key: value})
	}
	if key == system_setting.BotProtectionOptionKey || key == system_setting.IPRiskOptionKey {
		return UpdateOptionsBulk(map[string]string{key: value})
	}
	if key == system_setting.AuthArtworkOptionKey || key == system_setting.SiteThemeOptionKey {
		return UpdateOptionsBulk(map[string]string{key: value})
	}
	if IsRequestPolicyOption(key) {
		return UpdateRequestPolicyOptions(map[string]string{key: value})
	}
	if IsPasskeyDomainOption(key) {
		_, err := UpdatePasskeyDomainOptions(map[string]string{key: value}, false, "")
		return err
	}
	if IsModelPricingOption(key) {
		return UpdateModelPricingOptions(map[string]string{key: value})
	}
	if err := validateOptionValue(key, value); err != nil {
		return err
	}
	// Save to database first
	option := Option{
		Key: key,
	}
	// https://gorm.io/docs/update.html#Save-All-Fields
	DB.FirstOrCreate(&option, Option{Key: key})
	option.Value = value
	// Save is a combination function.
	// If save value does not contain primary key, it will execute Create,
	// otherwise it will execute Update (with all fields).
	DB.Save(&option)
	BumpSyncTopic(SyncTopicOptions)
	// Update OptionMap
	return updateOptionMap(key, value)
}

// UpdateOptionsBulk persists multiple key/value pairs in a single database
// transaction, then dispatches them through updateOptionMap in one pass. If
// any DB write fails the whole transaction rolls back and no in-memory state
// is touched — safe for callers that must commit a set of related options
// atomically (e.g. payment gateway binding).
func UpdateOptionsBulk(values map[string]string) error {
	if raw, ok := values[operation_setting.DispatchPolicyKey]; ok {
		if _, err := operation_setting.ParseDispatchPolicy(raw); err != nil {
			return err
		}
	}
	if len(values) == 0 {
		return nil
	}
	if raw, exists := values[system_setting.SiteThemeOptionKey]; exists {
		theme, err := system_setting.ParseSiteTheme(raw)
		if err != nil {
			return err
		}
		normalized, err := common.Marshal(theme)
		if err != nil {
			return err
		}
		// Keep the legacy radius option available to older clients.
		values[system_setting.SiteThemeOptionKey] = string(normalized)
		values["SiteCornerRadius"] = theme.Radius
	}
	if raw, exists := values[system_setting.WebRegionCountriesOptionKey]; exists {
		normalized, err := system_setting.NormalizeWebRegionCountries(raw)
		if err != nil {
			return err
		}
		values[system_setting.WebRegionCountriesOptionKey] = normalized
	}
	for key := range values {
		if IsPasskeyDomainOption(key) {
			_, err := UpdatePasskeyDomainOptions(values, false, "")
			return err
		}
	}
	for key, value := range values {
		if err := validateOptionValue(key, value); err != nil {
			return err
		}
	}
	var policySnapshot *RequestPolicySnapshot
	for key := range values {
		if IsRequestPolicyOption(key) {
			requestPolicyOptionMutex.Lock()
			defer requestPolicyOptionMutex.Unlock()
			options := maps.Clone(CurrentRequestPolicy().Options)
			for key, value := range values {
				if IsRequestPolicyOption(key) {
					options[key] = value
				}
			}
			var err error
			policySnapshot, err = BuildRequestPolicy(options)
			if err != nil {
				return err
			}
			break
		}
	}

	err := DB.Transaction(func(tx *gorm.DB) error {
		enabled, setsEnabled := values[system_setting.WebRegionRestrictionOptionKey]
		countries, setsCountries := values[system_setting.WebRegionCountriesOptionKey]
		if setsEnabled || setsCountries {
			// Lock the same row first for both edits so enabling and clearing cannot race.
			row := Option{Key: system_setting.WebRegionRestrictionOptionKey, Value: "false"}
			if err := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&row).Error; err != nil {
				return err
			}
			if err := lockForUpdate(tx).First(&row, &Option{Key: row.Key}).Error; err != nil {
				return err
			}
			if !setsEnabled {
				enabled = row.Value
			}
			if !setsCountries {
				countryRow := Option{Key: system_setting.WebRegionCountriesOptionKey}
				if row.Value == "true" {
					countryRow.Value = "CN" // Preserve the legacy switch-only configuration.
				}
				if err := tx.Where(&Option{Key: countryRow.Key}).Attrs(Option{Value: countryRow.Value}).FirstOrCreate(&countryRow).Error; err != nil {
					return err
				}
				countries = countryRow.Value
			}
			if enabled == "true" && countries == "" {
				return errors.New("select at least one country or region")
			}
		}
		for k, v := range values {
			option := Option{Key: k}
			if err := tx.FirstOrCreate(&option, Option{Key: k}).Error; err != nil {
				return err
			}
			option.Value = v
			if err := tx.Save(&option).Error; err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return err
	}
	BumpSyncTopic(SyncTopicOptions)
	for k, v := range values {
		if err := updateOptionMap(k, v); err != nil {
			return err
		}
	}
	if policySnapshot != nil {
		requestPolicySnapshot.Store(policySnapshot)
	}
	return nil
}

func updateOptionMap(key string, value string) (err error) {
	var affinityRules []operation_setting.ChannelAffinityRule
	if key == "channel_affinity_setting.rules" {
		value, err = operation_setting.ResolveBuiltinAffinityRules(value)
		if err != nil {
			return err
		}
		// Decode into fresh elements. Reusing the default slice would retain
		// omitted fields such as session_mode on legacy administrator rules.
		if err := common.UnmarshalJsonStr(value, &affinityRules); err != nil {
			return err
		}
	}
	if key == retiredThemeOptionKey || key == legacyAccessTokenRetireAtKey {
		common.OptionMapRWMutex.Lock()
		delete(common.OptionMap, key)
		common.OptionMapRWMutex.Unlock()
		return nil
	}
	if key == "PayMethods" {
		value, err = operation_setting.NormalizePayMethodsJSONString(value)
		if err != nil {
			return err
		}
	}
	common.OptionMapRWMutex.Lock()
	defer common.OptionMapRWMutex.Unlock()
	if key == "QuotaPerUnit" {
		common.QuotaPerUnit, _ = strconv.ParseFloat(value, 64)
	}
	if old, ok := common.OptionMap[key]; !ok || old != value {
		defer func() {
			if err == nil {
				if key == system_setting.SiteThemeOptionKey || key == "SiteCornerRadius" || key == "SidebarModulesAdmin" {
					common.NotifyConsoleAppearance()
				}
				RecordPricingOption(key, value)
			}
		}()
	}
	if key == operation_setting.DispatchPolicyKey && common.OptionMap[key] != value {
		if err := operation_setting.LoadDispatchPolicy(value); err != nil {
			return err
		}
	}
	common.OptionMap[key] = value
	if key == "channel_affinity_setting.rules" {
		operation_setting.GetChannelAffinitySetting().Rules = affinityRules
		return nil
	}

	// 检查是否是模型配置 - 使用更规范的方式处理
	if handleConfigUpdate(key, value) {
		return nil // 已由配置系统处理
	}

	// 处理传统配置项...
	if strings.HasSuffix(key, "Permission") {
		intValue, _ := strconv.Atoi(value)
		switch key {
		case "FileUploadPermission":
			common.FileUploadPermission = intValue
		case "FileDownloadPermission":
			common.FileDownloadPermission = intValue
		case "ImageUploadPermission":
			common.ImageUploadPermission = intValue
		case "ImageDownloadPermission":
			common.ImageDownloadPermission = intValue
		}
	}
	if strings.HasSuffix(key, "Enabled") || key == "RegisterPageDisabled" || key == "DefaultCollapseSidebar" || key == "DefaultUseAutoGroup" || key == "ForceLanguageEnabled" || key == "HideLanguageSwitcher" || key == "HideSimplifiedChineseLanguage" || key == "BrowserTranslateDisabled" || key == "TelegramGroupEnabled" || key == "PauseAPICallEnabled" || key == "SMTPForceAuthLogin" || key == "SMTPInsecureSkipVerify" {
		boolValue := value == "true"
		switch key {
		case "PasswordRegisterEnabled":
			common.PasswordRegisterEnabled = boolValue
		case "QuotaRemindEnabled":
			common.QuotaRemindEnabled = boolValue
		case "RegisterPageDisabled":
			common.RegisterPageDisabled = boolValue
		case "PasswordLoginEnabled":
			common.PasswordLoginEnabled = boolValue
		case "EmailVerificationEnabled":
			common.EmailVerificationEnabled = boolValue
		case "GitHubOAuthEnabled":
			common.GitHubOAuthEnabled = boolValue
		case "LinuxDOOAuthEnabled":
			common.LinuxDOOAuthEnabled = boolValue
		case "WeChatAuthEnabled":
			common.WeChatAuthEnabled = boolValue
		case "TelegramOAuthEnabled":
			common.TelegramOAuthEnabled = boolValue
		case "TurnstileCheckEnabled":
			common.TurnstileCheckEnabled = boolValue
		case "RegisterEnabled":
			common.RegisterEnabled = boolValue
		case "InviteOnlyRegisterEnabled":
			common.InviteOnlyRegisterEnabled = boolValue
		case "InviteOnlyRegisterQuickOnlyEnabled":
			common.InviteOnlyRegisterQuickOnlyEnabled = boolValue
		case "EmailDomainRestrictionEnabled":
			common.EmailDomainRestrictionEnabled = boolValue
		case "EmailAliasRestrictionEnabled":
			common.EmailAliasRestrictionEnabled = boolValue
		case "AutomaticDisableChannelEnabled":
			common.AutomaticDisableChannelEnabled = boolValue
		case "AutomaticEnableChannelEnabled":
			common.AutomaticEnableChannelEnabled = boolValue
		case "LogConsumeEnabled":
			common.LogConsumeEnabled = boolValue
		case "ErrorLogEnabled":
			constant.ErrorLogEnabled = boolValue
		case "DisplayInCurrencyEnabled":
			// 兼容旧字段：同步到新配置 general_setting.quota_display_type（运行时生效）
			// true -> USD, false -> TOKENS
			newVal := "USD"
			if !boolValue {
				newVal = "TOKENS"
			}
			if cfg := config.GlobalConfig.Get("general_setting"); cfg != nil {
				_ = config.UpdateConfigFromMap(cfg, map[string]string{"quota_display_type": newVal})
			}
		case "DisplayTokenStatEnabled":
			common.DisplayTokenStatEnabled = boolValue
		case "DrawingEnabled":
			common.DrawingEnabled = boolValue
		case "TaskEnabled":
			common.TaskEnabled = boolValue
		case "TaskPluginEnabled":
			constant.TaskPluginEnabled = boolValue
			jsplugin.DefaultRegistry.SetEnabled(boolValue)
		case "DataExportEnabled":
			common.DataExportEnabled = boolValue
		case "DefaultCollapseSidebar":
			common.DefaultCollapseSidebar = boolValue
		case "ForceLanguageEnabled":
			common.ForceLanguageEnabled = boolValue
		case "HideLanguageSwitcher":
			common.HideLanguageSwitcher = boolValue
		case "HideSimplifiedChineseLanguage":
			common.HideSimplifiedChineseLanguage = boolValue
		case "BrowserTranslateDisabled":
			common.BrowserTranslateDisabled = boolValue
		case "TelegramGroupEnabled":
			common.TelegramGroupEnabled = boolValue
		case "PauseAPICallEnabled":
			common.PauseAPICallEnabled = boolValue
		case "MjNotifyEnabled":
			setting.MjNotifyEnabled = boolValue
		case "MjAccountFilterEnabled":
			setting.MjAccountFilterEnabled = boolValue
		case "MjModeClearEnabled":
			setting.MjModeClearEnabled = boolValue
		case "MjForwardUrlEnabled":
			setting.MjForwardUrlEnabled = boolValue
		case "CheckSensitiveEnabled":
			setting.CheckSensitiveEnabled = boolValue
		case "CheckSensitiveOnPromptEnabled":
			setting.CheckSensitiveOnPromptEnabled = boolValue
		case "StopOnSensitiveEnabled":
			setting.StopOnSensitiveEnabled = boolValue
		case "MjActionCheckSuccessEnabled":
			setting.MjActionCheckSuccessEnabled = boolValue
		case "DemoSiteEnabled":
			operation_setting.DemoSiteEnabled = boolValue
		case "SelfUseModeEnabled":
			operation_setting.SelfUseModeEnabled = boolValue
		case "ModelRequestRateLimitEnabled":
			setting.ModelRequestRateLimitEnabled = boolValue
		case "SMTPSSLEnabled":
			common.SMTPSSLEnabled = boolValue
		case "SMTPStartTLSEnabled":
			common.SMTPStartTLSEnabled = boolValue
		case "SMTPInsecureSkipVerify":
			common.SMTPInsecureSkipVerify = boolValue
		case "SMTPForceAuthLogin":
			common.SMTPForceAuthLogin = boolValue
		case "WorkerAllowHttpImageRequestEnabled":
			system_setting.WorkerAllowHttpImageRequestEnabled = boolValue
		case "DefaultUseAutoGroup":
			setting.DefaultUseAutoGroup = boolValue
		case "ExposeRatioEnabled":
			ratio_setting.SetExposeRatioEnabled(boolValue)
		case "AffiliateTransferEnabled":
			common.AffiliateTransferEnabled = boolValue
		case "AffiliateWithdrawEnabled":
			common.AffiliateWithdrawEnabled = boolValue
		case "AffiliateEnabled":
			common.AffiliateEnabled = boolValue
		case "AffiliateUserDefaultVisible":
			common.AffiliateUserDefaultVisible = boolValue
		case "AffiliateWithdrawBalanceEnabled":
			common.AffiliateWithdrawBalanceEnabled = boolValue
		case "AffiliateWithdrawAlipayEnabled":
			common.AffiliateWithdrawAlipayEnabled = boolValue
		case "AffiliateWithdrawUSDTEnabled":
			common.AffiliateWithdrawUSDTEnabled = boolValue
		case "AffiliateBackfillHistoricalTopupEnabled":
			common.AffiliateBackfillHistoricalTopupEnabled = boolValue
		case "AffiliateLeaderboardEnabled":
			common.AffiliateLeaderboardEnabled = boolValue
		}
	}
	if key == setting.TaskPluginDisabledFactoryKeysKey {
		jsplugin.DefaultRegistry.SetDisabledFactoryKeys(setting.ParseTaskPluginDisabledFactoryKeys(value))
	}
	switch key {
	case "EmailDomainWhitelist":
		common.EmailDomainWhitelist = strings.Split(value, ",")
	case "SMTPServer":
		common.SMTPServer = value
	case "SMTPPort":
		intValue, _ := strconv.Atoi(value)
		common.SMTPPort = intValue
	case "SMTPAccount":
		common.SMTPAccount = value
	case "SMTPFrom":
		common.SMTPFrom = value
	case "SMTPToken":
		common.SMTPToken = value
	case "ServerAddress":
		system_setting.ServerAddress = value
	case "TaskPublicAddress":
		system_setting.TaskPublicAddress = value
	case "WorkerUrl":
		system_setting.WorkerUrl = value
	case "WorkerValidKey":
		system_setting.WorkerValidKey = value
	case "PayAddress":
		operation_setting.PayAddress = value
	case "Chats":
		err = setting.UpdateChatsByJsonString(value)
	case "AutoGroups":
		err = setting.UpdateAutoGroupsByJsonString(value)
	case "MaxTokenAutoGroups":
		err = setting.UpdateMaxTokenAutoGroups(value)
	case "CustomCallbackAddress":
		operation_setting.CustomCallbackAddress = value
	case "EpayId":
		operation_setting.EpayId = value
	case "EpayKey":
		operation_setting.EpayKey = value
	case "Price":
		operation_setting.Price, _ = strconv.ParseFloat(value, 64)
	case "USDExchangeRate":
		operation_setting.USDExchangeRate, _ = strconv.ParseFloat(value, 64)
	case "AutoUSDExchangeRateEnabled":
		operation_setting.AutoUSDExchangeRateEnabled = value == "true"
	case "MinTopUp":
		operation_setting.MinTopUp, _ = strconv.Atoi(value)
	case "StripeApiSecret":
		setting.StripeApiSecret = value
	case "StripeWebhookSecret":
		setting.StripeWebhookSecret = value
	case "StripePriceId":
		setting.StripePriceId = value
	case "StripeUnitPrice":
		setting.StripeUnitPrice, _ = strconv.ParseFloat(value, 64)
	case "StripeMinTopUp":
		setting.StripeMinTopUp, _ = strconv.Atoi(value)
	case "StripePromotionCodesEnabled":
		setting.StripePromotionCodesEnabled = value == "true"
	case "CreemApiKey":
		setting.CreemApiKey = value
	case "CreemProducts":
		setting.CreemProducts = value
	case "CreemTestMode":
		setting.CreemTestMode = value == "true"
	case "CreemWebhookSecret":
		setting.CreemWebhookSecret = value
	case "WaffoEnabled":
		setting.WaffoEnabled = value == "true"
	case "WaffoApiKey":
		setting.WaffoApiKey = value
	case "WaffoPrivateKey":
		setting.WaffoPrivateKey = value
	case "WaffoPublicCert":
		setting.WaffoPublicCert = value
	case "WaffoSandboxPublicCert":
		setting.WaffoSandboxPublicCert = value
	case "WaffoSandboxApiKey":
		setting.WaffoSandboxApiKey = value
	case "WaffoSandboxPrivateKey":
		setting.WaffoSandboxPrivateKey = value
	case "WaffoSandbox":
		setting.WaffoSandbox = value == "true"
	case "WaffoMerchantId":
		setting.WaffoMerchantId = value
	case "WaffoNotifyUrl":
		setting.WaffoNotifyUrl = value
	case "WaffoReturnUrl":
		setting.WaffoReturnUrl = value
	case "WaffoSubscriptionReturnUrl":
		setting.WaffoSubscriptionReturnUrl = value
	case "WaffoCurrency":
		setting.WaffoCurrency = value
	case "WaffoUnitPrice":
		setting.WaffoUnitPrice, _ = strconv.ParseFloat(value, 64)
	case "WaffoMinTopUp":
		setting.WaffoMinTopUp, _ = strconv.Atoi(value)
	case "WaffoPancakeMerchantID":
		setting.WaffoPancakeMerchantID = value
	case "WaffoPancakePrivateKey":
		setting.WaffoPancakePrivateKey = value
	case "WaffoPancakeReturnURL":
		setting.WaffoPancakeReturnURL = value
	case "WaffoPancakeStoreID":
		setting.WaffoPancakeStoreID = value
	case "WaffoPancakeProductID":
		setting.WaffoPancakeProductID = value
	case "WaffoPancakeUnitPrice":
		setting.WaffoPancakeUnitPrice, _ = strconv.ParseFloat(value, 64)
	case "WaffoPancakeMinTopUp":
		setting.WaffoPancakeMinTopUp, _ = strconv.Atoi(value)
	case "WaffoPancakeExchangeRate":
		setting.WaffoPancakeExchangeRate, _ = strconv.ParseFloat(value, 64)
	case "WaffoPancakeAutoExchangeRate":
		setting.WaffoPancakeAutoExchangeRate = value == "true"
	case "TopupGroupRatio":
		err = common.UpdateTopupGroupRatioByJSONString(value)
	case "TopupGroupCreditRatio":
		err = common.UpdateTopupGroupCreditRatioByJSONString(value)
	case "GitHubClientId":
		common.GitHubClientId = value
	case "GitHubClientSecret":
		common.GitHubClientSecret = value
	case "LinuxDOClientId":
		common.LinuxDOClientId = value
	case "LinuxDOClientSecret":
		common.LinuxDOClientSecret = value
	case "LinuxDOMinimumTrustLevel":
		common.LinuxDOMinimumTrustLevel, _ = strconv.Atoi(value)
	case "Footer":
		common.Footer = value
	case "SystemName":
		common.SystemName = value
	case "SystemSubtitle":
		common.SystemSubtitle = value
	case "SystemDescription":
		common.SystemDescription = value
	case "SeoKeywords":
		common.SeoKeywords = value
	case "SeoDescription":
		common.SeoDescription = value
	case "Logo":
		common.Logo = value
	case "Favicon":
		common.Favicon = value
	case "WeChatServerAddress":
		common.WeChatServerAddress = value
	case "WeChatServerToken":
		common.WeChatServerToken = value
	case "WeChatAccountQRCodeImageURL":
		common.WeChatAccountQRCodeImageURL = value
	case "TelegramBotToken":
		common.TelegramBotToken = value
	case "TelegramBotName":
		common.TelegramBotName = value
	case "TurnstileSiteKey":
		common.TurnstileSiteKey = value
	case "TurnstileSecretKey":
		common.TurnstileSecretKey = value
	case "QuotaForNewUser":
		common.QuotaForNewUser, _ = strconv.Atoi(value)
	case "QuotaForInviter":
		common.QuotaForInviter, _ = strconv.Atoi(value)
	case "QuotaForInvitee":
		common.QuotaForInvitee, _ = strconv.Atoi(value)
	case "AffiliateCommissionPercentage":
		common.AffiliateCommissionPercentage, _ = strconv.ParseFloat(value, 64)
		common.SetAffiliateCommissionTiers(nil, common.AffiliateCommissionPercentage)
		common.OptionMap["AffiliateCommissionTiers"] = common.AffiliateCommissionTiersToJSONString()
	case "AffiliateCommissionTiers":
		err = common.UpdateAffiliateCommissionTiersByJSONString(value)
		common.OptionMap["AffiliateCommissionPercentage"] = strconv.FormatFloat(common.AffiliateCommissionPercentage, 'f', -1, 64)
	case "AffiliateMinWithdrawQuota":
		common.AffiliateMinWithdrawQuota, _ = strconv.Atoi(value)
	case "AffiliateHoldDays":
		if err := validateOptionValue(key, value); err != nil {
			return err
		}
		common.AffiliateHoldDays, _ = strconv.Atoi(value)
	case "AffiliateCodeResetLimit":
		common.AffiliateCodeResetLimit, _ = strconv.Atoi(value)
		if common.AffiliateCodeResetLimit < 0 {
			common.AffiliateCodeResetLimit = 0
		}
	case "AffiliateWithdrawNotice":
		common.OptionMap["AffiliateWithdrawNotice"] = value
	case "AffiliateEnabled":
		common.AffiliateEnabled, _ = strconv.ParseBool(value)
	case "AffiliateUserDefaultVisible":
		common.AffiliateUserDefaultVisible, _ = strconv.ParseBool(value)
	case "AffiliateWithdrawBalanceEnabled":
		common.AffiliateWithdrawBalanceEnabled, _ = strconv.ParseBool(value)
	case "AffiliateWithdrawAlipayEnabled":
		common.AffiliateWithdrawAlipayEnabled, _ = strconv.ParseBool(value)
	case "AffiliateWithdrawUSDTEnabled":
		common.AffiliateWithdrawUSDTEnabled, _ = strconv.ParseBool(value)
	case "AffiliateBackfillHistoricalTopupEnabled":
		common.AffiliateBackfillHistoricalTopupEnabled, _ = strconv.ParseBool(value)
	case "AffiliateLeaderboardEnabled":
		common.AffiliateLeaderboardEnabled, _ = strconv.ParseBool(value)
	case "InvitationRegisterReward":
		operation_setting.InvitationRegisterReward, _ = strconv.ParseFloat(value, 64)
	case "InvitationFirstTopupThreshold":
		operation_setting.InvitationFirstTopupThreshold, _ = strconv.ParseFloat(value, 64)
	case "InvitationFirstTopupReward":
		operation_setting.InvitationFirstTopupReward, _ = strconv.ParseFloat(value, 64)
	case "InvitationRewardRule":
		operation_setting.InvitationRewardRule = value
	case "QuotaRemindThreshold":
		common.QuotaRemindThreshold, _ = strconv.Atoi(value)
	case "PreConsumedQuota":
		common.PreConsumedQuota, _ = strconv.Atoi(value)
	case "ModelRequestRateLimitCount":
		setting.ModelRequestRateLimitCount, _ = strconv.Atoi(value)
	case "ModelRequestRateLimitDurationMinutes":
		setting.ModelRequestRateLimitDurationMinutes, _ = strconv.Atoi(value)
	case "ModelRequestRateLimitSuccessCount":
		setting.ModelRequestRateLimitSuccessCount, _ = strconv.Atoi(value)
	case "ModelRequestRateLimitGroup":
		err = setting.UpdateModelRequestRateLimitGroupByJSONString(value)
	case "RetryTimes":
		common.RetryTimes, _ = strconv.Atoi(value)
	case "DataExportInterval":
		common.DataExportInterval, _ = strconv.Atoi(value)
	case "DataExportDefaultTime":
		common.DataExportDefaultTime = value
	case "ModelRatio":
		err = ratio_setting.UpdateModelRatioByJSONString(value)
	case "GroupRatio":
		err = ratio_setting.UpdateGroupRatioByJSONString(value)
	case "GroupRatioDiscounts":
		err = ratio_setting.UpdateGroupRatioDiscountsByJSONString(value)
	case "GroupGroupRatio":
		err = ratio_setting.UpdateGroupGroupRatioByJSONString(value)
	case "GroupGroupRatioDiscounts":
		err = ratio_setting.UpdateGroupGroupRatioDiscountsByJSONString(value)
	case "UserUsableGroups":
		err = setting.UpdateUserUsableGroupsByJSONString(value)
	case "UserGroupDisplayNames":
		err = setting.UpdateUserGroupDisplayNamesByJSONString(value)
	case "CompletionRatio":
		err = ratio_setting.UpdateCompletionRatioByJSONString(value)
	case "ModelPrice":
		err = ratio_setting.UpdateModelPriceByJSONString(value)
	case "CacheRatio":
		err = ratio_setting.UpdateCacheRatioByJSONString(value)
	case "CreateCacheRatio":
		err = ratio_setting.UpdateCreateCacheRatioByJSONString(value)
	case "ImageRatio":
		err = ratio_setting.UpdateImageRatioByJSONString(value)
	case "AudioRatio":
		err = ratio_setting.UpdateAudioRatioByJSONString(value)
	case "AudioCompletionRatio":
		err = ratio_setting.UpdateAudioCompletionRatioByJSONString(value)
	case "TopUpLink":
		common.TopUpLink = value
	case "ForcedLanguage":
		common.ForcedLanguage = value
	case "HideLanguageFromUserID":
		common.HideLanguageFromUserID, _ = strconv.Atoi(value)
	case "HideLanguageOption":
		common.HideLanguageOption = value
	case "TelegramGroupURL":
		common.TelegramGroupURL = value
	case "TelegramGroupText":
		common.TelegramGroupText = value
	case "AllowedCallbackDomains":
		operation_setting.AllowedCallbackDomains = value
	//case "ChatLink":
	//	common.ChatLink = value
	//case "ChatLink2":
	//	common.ChatLink2 = value
	case "ChannelDisableThreshold":
		common.ChannelDisableThreshold, _ = strconv.ParseFloat(value, 64)
	case "SensitiveWords":
		setting.SensitiveWordsFromString(value)
	case "QuotaPerUnit":
		common.QuotaPerUnit, _ = strconv.ParseFloat(value, 64)
	case "AutomaticDisableKeywords":
		operation_setting.AutomaticDisableKeywordsFromString(value)
	case "AutomaticDisableStatusCodes":
		err = operation_setting.AutomaticDisableStatusCodesFromString(value)
	case "AutomaticRetryStatusCodes":
		err = operation_setting.AutomaticRetryStatusCodesFromString(value)
	case "PayMethods":
		err = operation_setting.UpdatePayMethodsByJsonString(value)
	case "WaffoPayMethods":
		// WaffoPayMethods is read directly from OptionMap via setting.GetWaffoPayMethods().
		// The value is already stored in OptionMap at the top of this function (line: common.OptionMap[key] = value).
		// No additional in-memory variable to update.
	case "UserGroupIcons":
		err = setting.UpdateUserGroupIconsByJSONString(value)
	}
	return err
}

// handleConfigUpdate 处理分层配置更新，返回是否已处理
func handleConfigUpdate(key, value string) bool {
	if key == operation_setting.ToolPriceOptionKey {
		operation_setting.LoadToolPricesFromJSONString(value)
		return true
	}

	parts := strings.SplitN(key, ".", 2)
	if len(parts) != 2 {
		return false // 不是分层配置
	}

	configName := parts[0]
	configKey := parts[1]

	// 获取配置对象
	cfg := config.GlobalConfig.Get(configName)
	if cfg == nil {
		return false // 未注册的配置
	}

	// 更新配置
	configMap := map[string]string{
		configKey: value,
	}
	config.UpdateConfigFromMap(cfg, configMap)

	// 特定配置的后处理
	if configName == "performance_setting" {
		performance_setting.UpdateAndSync()
	} else if monitor, ok := cfg.(*operation_setting.ChannelMonitorSetting); ok {
		operation_setting.UpdateChannelMonitorSetting(*monitor)
	} else if configName == "billing_setting" {
		InvalidatePricingCache()
		ratio_setting.InvalidateExposedDataCache()
	}

	return true // 已处理
}
