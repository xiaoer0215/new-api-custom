package router

import (
	"net/http"

	"github.com/QuantumNous/new-api/controller"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/service/authz"

	// Import oauth package to register providers via init()
	_ "github.com/QuantumNous/new-api/oauth"

	"github.com/gin-contrib/gzip"
	"github.com/gin-gonic/gin"
)

func SetApiRouter(router *gin.Engine) {
	apiRouter := router.Group("/api")
	apiRouter.Use(middleware.RouteTag("api"))
	apiRouter.Use(middleware.IPRiskProtection())
	apiRouter.Use(middleware.LoginFloodProtection())
	apiRouter.Use(gzip.Gzip(gzip.DefaultCompression, gzip.WithExcludedPaths([]string{"/api/user/self/events"})))
	apiRouter.Use(middleware.AccessTokenAudit())
	apiRouter.Use(middleware.BodyStorageCleanup()) // 清理请求体存储
	apiRouter.Use(middleware.GlobalAPIRateLimit())
	anonymousRequestBodyLimit := middleware.AnonymousRequestBodyLimit()
	ipRisk := apiRouter.Group("/admin/ip-risk", middleware.IPRiskPageAccess(), middleware.DisableCache())
	ipRisk.GET("", middleware.AdminAuth(), controller.GetIPRisk)
	ipRisk.PUT("/rules", middleware.RootAuth(), controller.UpdateIPRiskRules)
	ipRisk.POST("/release", middleware.RootAuth(), controller.ReleaseIPRiskBan)
	for _, module := range []string{"risk-control", "prompt-audit"} {
		audit := apiRouter.Group("/admin/"+module, middleware.AdminAuth())
		audit.GET("/config", controller.SecurityAuditHandler(module, "config"))
		audit.PUT("/config", controller.SecurityAuditHandler(module, "config"))
		audit.GET("/runtime", controller.SecurityAuditHandler(module, "runtime"))
		audit.POST("/endpoints/probe", controller.SecurityAuditHandler(module, "probe"))
		audit.GET("/events", controller.SecurityAuditHandler(module, "events"))
		audit.GET("/events/:id", controller.SecurityAuditHandler(module, "detail"))
		audit.DELETE("/events/:id", controller.SecurityAuditHandler(module, "delete"))
		audit.POST("/events/batch-delete", controller.SecurityAuditHandler(module, "batch-delete"))
		audit.POST("/events/preview-delete", controller.SecurityAuditHandler(module, "preview-delete"))
		audit.POST("/events/filter-delete", controller.SecurityAuditHandler(module, "filter-delete"))
		audit.POST("/users/:id/unban", controller.SecurityAuditHandler(module, "unban"))
	}
	{
		apiRouter.GET("/setup", controller.GetSetup)
		apiRouter.POST("/setup", anonymousRequestBodyLimit, controller.PostSetup)
		apiRouter.GET("/status", middleware.BotProtectionBrowser(), controller.GetStatus)
		apiRouter.GET("/endpoint/test", controller.TestApiEndpoint)
		apiRouter.GET("/uptime/status", controller.GetUptimeKumaStatus)
		apiRouter.GET("/status-board/status", controller.GetStatusBoardStatus)
		apiRouter.GET("/models", middleware.UserAuth(), controller.DashboardListModels)
		apiRouter.GET("/status/test", middleware.AdminAuth(), controller.TestStatus)
		customUpdateRoute := apiRouter.Group("/custom-update")
		customUpdateRoute.Use(middleware.RootAuth())
		{
			customUpdateRoute.GET("/", controller.GetCustomUpdateStatus)
			customUpdateRoute.POST("/check", controller.CheckCustomUpdate)
			customUpdateRoute.POST("/apply", middleware.CriticalRateLimit(), controller.CustomUpdateAction("apply"))
			customUpdateRoute.POST("/rollback", middleware.CriticalRateLimit(), controller.CustomUpdateAction("rollback"))
		}
		apiRouter.GET("/notice", controller.GetNotice)
		apiRouter.GET("/user-agreement", controller.GetUserAgreement)
		apiRouter.GET("/privacy-policy", controller.GetPrivacyPolicy)
		apiRouter.GET("/topup-refund-policy", controller.GetTopupRefundPolicy)
		apiRouter.GET("/about", controller.GetAbout)
		//apiRouter.GET("/midjourney", controller.GetMidjourney)
		apiRouter.GET("/home_page_content", controller.GetHomePageContent)
		apiRouter.GET("/pricing", middleware.DisableCache(), middleware.HeaderNavModuleAuth("pricing"), controller.GetPricing)
		redPacketRoute := apiRouter.Group("/red-packets")
		redPacketRoute.Use(middleware.UserAuth())
		{
			redPacketRoute.GET("", controller.ListActiveRedPackets)
			redPacketRoute.GET("/recipient", middleware.SearchRateLimit(), controller.FindRedPacketRecipient)
			redPacketRoute.POST("", middleware.UserCriticalRateLimit("red-packet-publish"), controller.CreateRedPacket)
			redPacketRoute.POST("/send-verification-code", middleware.EmailVerificationRateLimit(), controller.SendRedPacketVerificationCode)
			redPacketRoute.POST("/:id/claim", controller.ClaimRedPacket)
		}
		redPacketAdminRoute := apiRouter.Group("/red-packets/admin")
		redPacketAdminRoute.Use(middleware.AdminAuth())
		{
			redPacketAdminRoute.GET("", controller.AdminListRedPackets)
		}
		securityKeyRoute := apiRouter.Group("/user/security-key")
		securityKeyRoute.Use(middleware.UserAuth())
		securityKeyRoute.Use(middleware.CriticalRateLimit())
		securityKeyRoute.Use(middleware.UserCriticalRateLimit("security-key"))
		securityKeyRoute.Use(middleware.DisableCache())
		{
			securityKeyRoute.GET("/status", controller.GetSecurityKeyStatus)
			securityKeyRoute.POST("/send-code", middleware.EmailVerificationRateLimit(), middleware.TurnstileCheck(middleware.TurnstileAccountSecurity), controller.SendSecurityKeyCode)
			securityKeyRoute.POST("", middleware.TurnstileCheck(middleware.TurnstileAccountSecurity), controller.SetSecurityKey)
		}
		apiRouter.POST("/site/logo/upload", middleware.AdminAuth(), controller.UploadLogoImage)
		apiRouter.POST("/site/favicon/upload", middleware.AdminAuth(), controller.UploadFaviconImage)
		apiRouter.POST("/site/contact/upload", middleware.AdminAuth(), controller.UploadContactImage)
		groupQuality := apiRouter.Group("/group_quality", middleware.DisableCache(), middleware.UserAuth(), middleware.GroupQualityAccess())
		groupQuality.GET("", controller.GetGroupQuality)
		groupQuality.GET("/svg/:id", controller.GetGroupQualitySVG)
		// Retired clients must not trigger expensive on-demand group aggregation.
		apiRouter.GET("/group_monitor/status", func(c *gin.Context) {
			c.Status(http.StatusGone)
		})
		groupMonitorAdminRoute := apiRouter.Group("/group_monitor/admin")
		groupMonitorAdminRoute.Use(middleware.AdminAuth())
		{
			groupMonitorAdminRoute.GET("/config", controller.AdminGetGroupMonitorConfig)
			groupMonitorAdminRoute.PUT("/config", controller.AdminUpdateGroupMonitorConfig)
		}
		channelMonitorRoute := apiRouter.Group("/channel_monitor")
		channelMonitorRoute.Use(middleware.AdminAuth())
		{
			channelMonitorRoute.GET("/status", controller.GetChannelMonitorStatus)
			channelMonitorRoute.GET("/dispatch/settings", middleware.DisableCache(), controller.GetDispatchSettings)
			channelMonitorRoute.PUT("/dispatch/settings", controller.SaveDispatchSettings)
			channelMonitorRoute.GET("/dispatch/status", middleware.DisableCache(), controller.GetDispatchStatus)
			channelMonitorRoute.GET("/dispatch/history", middleware.DisableCache(), controller.GetDispatchHistory)
			channelMonitorRoute.GET("/dispatch/pool", middleware.DisableCache(), controller.GetDispatchPool)
			channelMonitorRoute.GET("/cache-usage", controller.GetChannelCacheUsage)
			channelMonitorRoute.GET("/settings", controller.ChannelMonitorGetSettings)
			channelMonitorRoute.PUT("/settings", controller.ChannelMonitorUpdateSettings)
			channelMonitorRoute.POST("/settings/reset", controller.ChannelMonitorResetSettings)
			channelMonitorRoute.GET("/users", controller.ChannelMonitorUserStatus)
			channelMonitorRoute.POST("/test_all", controller.ChannelMonitorTestAllChannels)
			channelMonitorRoute.POST("/recover_blocked", controller.ChannelMonitorRecoverBlockedChannels)
			channelMonitorRoute.POST("/disable_failed_models", controller.ChannelMonitorDisableFailedModels)
			channelMonitorRoute.POST("/model_status", controller.ChannelMonitorSetModelStatus)
			channelMonitorRoute.POST("/priority", controller.ChannelMonitorUpdateChannelPriority)
			channelMonitorRoute.POST("/channel_name", controller.ChannelMonitorUpdateChannelName)
			channelMonitorRoute.POST("/priority/cache/reset", controller.ChannelMonitorResetPriorityCache)
			channelMonitorRoute.POST("/fuse", controller.ChannelMonitorFuseChannel)
			channelMonitorRoute.POST("/upstream_ratio", controller.ChannelMonitorUpdateUpstreamRatio)
			channelMonitorRoute.POST("/upstream_ratios", controller.ChannelMonitorUpdateUpstreamRatios)
			channelMonitorRoute.POST("/ratio_sync/fetch", controller.ChannelMonitorFetchUpstreamRatios)
		}
		ticketRoute := apiRouter.Group("/ticket")
		ticketRoute.Use(middleware.UserAuth())
		{
			ticketRoute.GET("/self", controller.ListSelfTickets)
			ticketRoute.POST("/self", controller.CreateSelfTicket)
			ticketRoute.GET("/self/summary", controller.GetSelfTicketSummary)
			ticketRoute.GET("/self/:id", controller.GetSelfTicket)
			ticketRoute.POST("/self/:id/read", controller.MarkSelfTicketRead)
			ticketRoute.POST("/self/:id/reply", controller.ReplySelfTicket)
			ticketRoute.PUT("/self/:id/close", controller.CloseSelfTicket)
			ticketRoute.POST("/upload", controller.UploadTicketImage)
		}
		ticketAdminRoute := apiRouter.Group("/ticket/admin")
		ticketAdminRoute.Use(middleware.AdminAuth())
		{
			ticketAdminRoute.GET("/", controller.ListAdminTickets)
			ticketAdminRoute.POST("/", controller.CreateAdminTicket)
			ticketAdminRoute.GET("/summary", controller.GetAdminTicketSummary)
			ticketAdminRoute.GET("/:id", controller.GetAdminTicket)
			ticketAdminRoute.POST("/:id/reply", controller.ReplyAdminTicket)
			ticketAdminRoute.PUT("/:id/status", controller.UpdateAdminTicketStatus)
		}

		perfMetricsRoute := apiRouter.Group("/perf-metrics")
		perfMetricsRoute.Use(middleware.DisableCache(), middleware.PricingMetricsAuth())
		{
			perfMetricsRoute.GET("/summary", controller.GetPerfMetricsSummary)
			perfMetricsRoute.GET("", controller.GetPerfMetrics)
		}
		apiRouter.GET("/rankings", middleware.HeaderNavModuleAuth("rankings"), controller.GetRankings)
		apiRouter.GET("/verification", middleware.DisableCache(), middleware.EmailVerificationRateLimit(), middleware.TurnstileCheck(middleware.TurnstileLoginRegister), controller.SendEmailVerification)
		apiRouter.GET("/reset_password", middleware.DisableCache(), middleware.CriticalRateLimit(), middleware.EmailVerificationRateLimit(), middleware.TurnstileCheck(middleware.TurnstileAccountSecurity), controller.SendPasswordResetEmail)
		apiRouter.POST("/user/reset", middleware.DisableCache(), middleware.CriticalRateLimit(), anonymousRequestBodyLimit, controller.ResetPassword)
		// OAuth routes - specific routes must come before :provider wildcard
		apiRouter.POST("/oauth/state", middleware.CriticalRateLimit(), middleware.DisableCache(), middleware.TryUserAuth(), anonymousRequestBodyLimit, controller.GenerateOAuthCode)
		apiRouter.POST("/oauth/email/bind/start", middleware.UserAuth(), middleware.CriticalRateLimit(), middleware.UserCriticalRateLimit("account-security"), middleware.EmailVerificationRateLimit(), middleware.DisableCache(), controller.EmailBindStart)
		apiRouter.POST("/oauth/email/bind/resend", middleware.UserAuth(), middleware.CriticalRateLimit(), middleware.UserCriticalRateLimit("account-security"), middleware.EmailVerificationRateLimit(), middleware.DisableCache(), controller.EmailBindResend)
		apiRouter.POST("/oauth/email/bind", middleware.UserAuth(), middleware.CriticalRateLimit(), middleware.UserCriticalRateLimit("account-security"), middleware.DisableCache(), controller.EmailBind)
		// WeChat uses its existing authorization-code service.
		apiRouter.GET("/oauth/wechat", middleware.CriticalRateLimit(), middleware.DisableCache(), controller.WeChatAuth)
		apiRouter.POST("/oauth/wechat/bind", middleware.UserAuth(), middleware.CriticalRateLimit(), controller.WeChatBind)
		apiRouter.GET("/oauth/telegram/login", middleware.CriticalRateLimit(), middleware.DisableCache(), controller.TelegramLegacyAuth)
		apiRouter.POST("/oauth/telegram/bind/start", middleware.UserAuth(), middleware.CriticalRateLimit(), middleware.DisableCache(), controller.TelegramLegacyAuth)
		apiRouter.GET("/oauth/telegram/bind/:flow_token", middleware.CriticalRateLimit(), middleware.DisableCache(), controller.TelegramLegacyAuth)
		// Standard OAuth providers (GitHub, Discord, OIDC, LinuxDO, Telegram) - unified route
		apiRouter.GET("/oauth/:provider", middleware.CriticalRateLimit(), middleware.DisableCache(), middleware.TryUserAuth(), controller.HandleOAuth)
		oauthDomainAppsRoute := apiRouter.Group("/oauth-domain-apps")
		oauthDomainAppsRoute.Use(middleware.RootAuth())
		{
			oauthDomainAppsRoute.GET("/:provider", controller.GetOAuthDomainApps)
			oauthDomainAppsRoute.PUT("/:provider", controller.UpdateOAuthDomainApps)
		}
		apiRouter.GET("/ratio_config", middleware.CriticalRateLimit(), controller.GetRatioConfig)

		apiRouter.POST("/stripe/webhook", anonymousRequestBodyLimit, controller.StripeWebhook)
		apiRouter.POST("/creem/webhook", anonymousRequestBodyLimit, controller.CreemWebhook)
		apiRouter.POST("/waffo/webhook", anonymousRequestBodyLimit, controller.WaffoWebhook)
		// :env separates test vs prod URLs so the operator can register each
		// in Pancake's matching webhook slot; handler enforces env match.
		apiRouter.POST("/waffo-pancake/webhook/:env", anonymousRequestBodyLimit, controller.WaffoPancakeWebhook)

		// Universal secure verification routes
		apiRouter.GET("/verify/methods", middleware.UserAuth(), middleware.DisableCache(), controller.GetVerificationMethods)
		apiRouter.POST("/verify", middleware.UserAuth(), middleware.CriticalRateLimit(), middleware.UserCriticalRateLimit("security-verification"), middleware.DisableCache(), controller.UniversalVerify)

		userRoute := apiRouter.Group("/user")
		{
			userRoute.GET("/auth/probe", middleware.SessionCookieOriginGuard(), middleware.DisableCache(), controller.ProbeAuthRefreshCookie)
			userRoute.POST("/auth/refresh", middleware.SessionCookieOriginGuard(), middleware.CriticalRateLimit(), middleware.DisableCache(), controller.RefreshAuth)
			userRoute.POST("/auth/logout", middleware.SessionCookieOriginGuard(), middleware.CriticalRateLimit(), middleware.DisableCache(), controller.AuthLogout)
			userRoute.POST("/register", middleware.CriticalRateLimit(), anonymousRequestBodyLimit, middleware.TurnstileCheck(middleware.TurnstileLoginRegister), controller.Register)
			userRoute.GET("/login/encryption-key", middleware.DisableCache(), controller.GetPasswordEncryptionKey)
			userRoute.POST("/login", middleware.LoginRateLimit(), middleware.CriticalRateLimit(), middleware.DisableCache(), anonymousRequestBodyLimit, middleware.TurnstileCheck(middleware.TurnstileLoginRegister), middleware.LoginFailureChallengeCheck(), middleware.LoginValidationConcurrencyLimit(), controller.Login)
			userRoute.POST("/login/2fa", middleware.CriticalRateLimit(), middleware.DisableCache(), anonymousRequestBodyLimit, controller.Verify2FALogin)
			userRoute.POST("/login/verify", middleware.CriticalRateLimit(), middleware.DisableCache(), anonymousRequestBodyLimit, controller.VerifyLogin)
			userRoute.POST("/login/passkey/begin", middleware.CriticalRateLimit(), middleware.DisableCache(), anonymousRequestBodyLimit, controller.LoginPasskeyBegin)
			userRoute.POST("/login/passkey/finish", middleware.CriticalRateLimit(), middleware.DisableCache(), anonymousRequestBodyLimit, controller.LoginPasskeyFinish)
			userRoute.POST("/passkey/login/begin", middleware.CriticalRateLimit(), middleware.DisableCache(), anonymousRequestBodyLimit, controller.PasskeyLoginBegin)
			userRoute.POST("/passkey/login/finish", middleware.CriticalRateLimit(), middleware.DisableCache(), anonymousRequestBodyLimit, controller.PasskeyLoginFinish)
			//userRoute.POST("/tokenlog", middleware.CriticalRateLimit(), controller.TokenLog)
			userRoute.POST("/epay/notify", anonymousRequestBodyLimit, controller.EpayNotify)
			userRoute.GET("/epay/notify", controller.EpayNotify)
			userRoute.POST("/epay/return", anonymousRequestBodyLimit, controller.EpayReturn)
			userRoute.GET("/epay/return", controller.EpayReturn)
			userRoute.GET("/groups", controller.GetUserGroups)

			selfRoute := userRoute.Group("/")
			selfRoute.Use(middleware.DisableCache(), middleware.UserAuth())
			{
				selfRoute.GET("/sessions", middleware.DisableCache(), controller.GetLoginSessions)
				selfRoute.GET("/self/events", controller.ConsoleEvents)
				selfRoute.DELETE("/sessions/:sid", middleware.DisableCache(), controller.DeleteLoginSession)
				selfRoute.POST("/sessions/revoke-others", middleware.DisableCache(), controller.RevokeOtherLoginSessions)
				selfRoute.GET("/self/groups", controller.GetUserGroups)
				selfRoute.GET("/self/compensation", controller.GetSelfCompensation)
				selfRoute.POST("/self/compensation/:compensation_id/claim", middleware.CriticalRateLimit(), controller.ClaimCompensationToken)
				selfRoute.GET("/self", controller.GetSelf)
				selfRoute.POST("/self/site-visit", controller.RecordWebsiteVisit)
				selfRoute.GET("/self/performance", controller.GetUserPerfMetricsSummary)
				selfRoute.GET("/self/drawing/init", controller.GetUserDrawingInit)
				selfRoute.GET("/self/drawing/download", controller.DownloadUserDrawingImage)
				selfRoute.POST("/self/drawing/upload", controller.UploadUserDrawingImage)
				selfRoute.POST("/self/drawing/resolve", controller.ResolveUserDrawingImage)
				selfRoute.GET("/models", controller.GetUserModels)
				selfRoute.GET("/site_message", controller.ListSiteMessages)
				selfRoute.GET("/site_message/summary", controller.SiteMessageSummary)
				selfRoute.GET("/site_message/:id", controller.GetSiteMessage)
				selfRoute.POST("/site_message/:id/read", controller.MarkSiteMessageRead)
				selfRoute.POST("/site_message/read_all", controller.MarkAllSiteMessagesRead)
				selfRoute.PUT("/self", middleware.CriticalRateLimit(), middleware.DisableCache(), controller.UpdateSelf)
				selfRoute.DELETE("/self", middleware.DisableCache(), controller.DeleteSelf)
				accessTokenRoute := selfRoute.Group("/access_tokens")
				accessTokenRoute.Use(middleware.DisableCache())
				{
					accessTokenRoute.GET("", controller.ListAccessTokens)
					accessTokenRoute.GET("/catalog", controller.GetAccessTokenCatalog)
					accessTokenRoute.GET("/scopes", controller.GetAccessTokenScopes)
					accessTokenRoute.POST("", middleware.CriticalRateLimit(), middleware.UserCriticalRateLimit("access-token"), controller.CreateAccessToken)
					accessTokenRoute.PATCH("/:id", middleware.CriticalRateLimit(), middleware.UserCriticalRateLimit("access-token"), controller.UpdateAccessToken)
					accessTokenRoute.DELETE("/:id", middleware.CriticalRateLimit(), middleware.UserCriticalRateLimit("access-token"), controller.DeleteAccessToken)
					accessTokenRoute.DELETE("/legacy", middleware.CriticalRateLimit(), middleware.UserCriticalRateLimit("access-token"), controller.RevokeLegacyAccessToken)
				}
				selfRoute.GET("/passkey", controller.PasskeyStatus)
				selfRoute.POST("/passkey/register/begin", middleware.UserCriticalRateLimit("security-verification"), middleware.DisableCache(), controller.PasskeyRegisterBegin)
				selfRoute.POST("/passkey/register/finish", middleware.UserCriticalRateLimit("security-verification"), middleware.DisableCache(), controller.PasskeyRegisterFinish)
				selfRoute.POST("/passkey/verify/begin", middleware.UserCriticalRateLimit("security-verification"), middleware.DisableCache(), controller.PasskeyVerifyBegin)
				selfRoute.POST("/passkey/verify/finish", middleware.UserCriticalRateLimit("security-verification"), middleware.DisableCache(), controller.PasskeyVerifyFinish)
				selfRoute.DELETE("/passkey", middleware.DisableCache(), controller.PasskeyDelete)
				selfRoute.GET("/aff", controller.GetAffCode)
				selfRoute.POST("/affiliate/code/reset", middleware.UserCriticalRateLimit("aff-code-reset"), controller.ResetAffiliateCode)
				selfRoute.GET("/self/aff/rewards", controller.GetSelfInvitationRewards)
				selfRoute.GET("/affiliate/summary", controller.GetAffiliateSummary)
				selfRoute.GET("/affiliate/codes", controller.GetAffiliateCampaigns)
				selfRoute.POST("/affiliate/codes", middleware.UserCriticalRateLimit("aff-codes"), controller.SaveAffiliateCampaign)
				selfRoute.GET("/affiliate/records", controller.GetAffiliateRecords)
				selfRoute.GET("/affiliate/invitees", controller.GetAffiliateInvitees)
				selfRoute.GET("/affiliate/leaderboard", controller.GetAffiliateLeaderboard)
				selfRoute.GET("/affiliate/withdrawals", controller.GetAffiliateWithdrawals)
				selfRoute.POST("/affiliate/transfer", middleware.UserCriticalRateLimit("aff-transfer"), controller.TransferAffiliateQuota)
				selfRoute.POST("/affiliate/withdraw", middleware.UserCriticalRateLimit("aff-withdraw"), controller.CreateAffiliateWithdrawal)
				selfRoute.GET("/topup/info", controller.GetTopUpInfo)
				selfRoute.GET("/topup/self", controller.GetUserTopUps)
				selfRoute.GET("/topup/refunds", controller.GetTopUpRefunds)
				selfRoute.POST("/topup", middleware.CriticalRateLimit(), middleware.UserCriticalRateLimit("redemption"), middleware.RedemptionBrowserIdentity(), controller.TopUp)
				selfRoute.POST("/pay", middleware.CriticalRateLimit(), controller.RequestEpay)
				selfRoute.POST("/amount", controller.RequestAmount)
				selfRoute.POST("/stripe/pay", middleware.CriticalRateLimit(), controller.RequestStripePay)
				selfRoute.POST("/stripe/amount", controller.RequestStripeAmount)
				selfRoute.POST("/creem/pay", middleware.CriticalRateLimit(), controller.RequestCreemPay)
				selfRoute.POST("/waffo/amount", controller.RequestWaffoAmount)
				selfRoute.POST("/waffo/pay", middleware.CriticalRateLimit(), controller.RequestWaffoPay)
				selfRoute.POST("/waffo-pancake/amount", controller.RequestWaffoPancakeAmount)
				selfRoute.POST("/waffo-pancake/pay", middleware.CriticalRateLimit(), controller.RequestWaffoPancakePay)
				selfRoute.POST("/aff_transfer", middleware.UserCriticalRateLimit("aff-transfer"), controller.TransferAffQuota)
				selfRoute.PUT("/setting", controller.UpdateUserSetting)

				// 2FA routes
				selfRoute.GET("/2fa/status", controller.Get2FAStatus)
				selfRoute.POST("/2fa/setup", middleware.UserCriticalRateLimit("security-verification"), middleware.DisableCache(), controller.Setup2FA)
				selfRoute.POST("/2fa/enable", middleware.UserCriticalRateLimit("security-verification"), middleware.DisableCache(), controller.Enable2FA)
				selfRoute.POST("/2fa/disable", middleware.DisableCache(), controller.Disable2FA)
				selfRoute.POST("/2fa/backup_codes", middleware.DisableCache(), controller.RegenerateBackupCodes)

				// Check-in routes
				selfRoute.GET("/checkin", controller.GetCheckinStatus)
				selfRoute.POST("/checkin", middleware.TurnstileCheck(middleware.TurnstileCheckin), controller.DoCheckin)

				// Custom OAuth bindings
				selfRoute.GET("/oauth/bindings", controller.GetUserOAuthBindings)
				selfRoute.DELETE("/oauth/bindings/:provider_id", controller.UnbindCustomOAuth)
			}

			adminRoute := userRoute.Group("/")
			adminRoute.Use(middleware.AdminAuth())
			{
				adminRoute.GET("/", controller.GetAllUsers)
				adminRoute.GET("/stats", controller.AdminUserStats)
				adminRoute.GET("/topup", controller.GetAllTopUps)
				adminRoute.GET("/topup/whitelist/rules", controller.AdminPaymentWhitelistRules)
				adminRoute.POST("/topup/whitelist/rules", controller.AdminSavePaymentWhitelistRule)
				adminRoute.GET("/topup/whitelist/entries", controller.AdminPaymentWhitelistEntries)
				adminRoute.POST("/topup/whitelist/scan", middleware.CriticalRateLimit(), controller.AdminScanPaymentWhitelist)
				adminRoute.POST("/topup/whitelist/manual", controller.AdminManualPaymentWhitelist)
				adminRoute.POST("/topup/whitelist/entries/:id/review", controller.AdminReviewPaymentWhitelist)
				adminRoute.GET("/topup/whitelist/events", controller.AdminPaymentWhitelistEvents)
				adminRoute.GET("/topup/stats", controller.AdminTopUpStats)
				adminRoute.POST("/topup/complete", controller.AdminCompleteTopUp)
				adminRoute.GET("/topup/refund/quote", controller.GetTopUpRefundQuote)
				adminRoute.POST("/topup/refund", middleware.CriticalRateLimit(), controller.AdminRecordTopUpRefund)
				adminRoute.DELETE("/topup/pending_old", controller.AdminClearOldPendingTopUps)
				adminRoute.GET("/admin/affiliate/invite-relations", controller.AdminGetAffiliateInviteRelations)
				adminRoute.POST("/admin/affiliate/invite-relations/unbind", middleware.CriticalRateLimit(), controller.AdminUnbindAffiliateInvite)
				adminRoute.GET("/aff/rewards", controller.AdminListInvitationRewards)
				adminRoute.GET("/admin/affiliate/records", controller.AdminGetAffiliateCommissionRecords)
				adminRoute.GET("/admin/affiliate/total-ranking", controller.AdminGetAffiliateTotalRanking)
				adminRoute.GET("/admin/affiliate/codes/:id", controller.AdminGetAffiliateCampaigns)
				adminRoute.GET("/admin/affiliate/withdrawals", controller.AdminGetAffiliateWithdrawals)
				adminRoute.POST("/admin/affiliate/withdrawals/:id/review", controller.AdminReviewAffiliateWithdrawal)
				adminRoute.POST("/aff/rewards/:id/review", controller.AdminReviewInvitationReward)
				adminRoute.GET("/admin/affiliate/settings", controller.AdminGetAffiliateSettings)
				adminRoute.PUT("/admin/affiliate/settings", controller.AdminUpdateAffiliateSettings)
				adminRoute.GET("/site_message/:id/admin", controller.AdminGetSiteMessage)
				adminRoute.PUT("/site_message/:id/admin", controller.AdminUpdateSiteMessage)
				adminRoute.GET("/mail_broadcast/targets", controller.AdminPreviewMailBroadcastTargets)
				adminRoute.POST("/mail_broadcast/send", controller.AdminSendMailBroadcast)
				adminRoute.GET("/mail_broadcast/progress/:request_id", controller.AdminMailBroadcastProgress)
				adminRoute.GET("/mail_broadcast/polish/models", controller.MailBroadcastPolishModels)
				adminRoute.POST("/mail_broadcast/polish",
					func(c *gin.Context) {
						originalPath := c.Request.URL.Path
						c.Request.URL.Path = "/pg/chat/completions"
						defer func() { c.Request.URL.Path = originalPath }()
						c.Next()
					},
					controller.PrepareMailBroadcastPolishToken,
					middleware.Distribute(),
					controller.MailBroadcastPolish,
				)
				adminRoute.GET("/search", controller.SearchUsers)
				adminRoute.GET("/:id/oauth/bindings", controller.GetUserOAuthBindingsByAdmin)
				adminRoute.DELETE("/:id/oauth/bindings/:provider_id", controller.UnbindCustomOAuthByAdmin)
				adminRoute.DELETE("/:id/bindings/:binding_type", controller.AdminClearUserBinding)
				adminRoute.GET("/:id", controller.GetUser)
				adminRoute.POST("/", controller.CreateUser)
				adminRoute.POST("/manage", controller.ManageUser)
				adminRoute.POST("/quota-compensation/preview", controller.PreviewQuotaCompensation)
				adminRoute.POST("/quota-compensation/execute", middleware.CriticalRateLimit(), controller.ExecuteQuotaCompensation)
				adminRoute.GET("/quota-compensation/grants", controller.ListGroupCompensationGrants)
				adminRoute.DELETE("/quota-compensation/grants/:id", controller.EndGroupCompensationByID)
				adminRoute.DELETE("/quota-compensation/batches/:batch_id", controller.EndGroupCompensationBatch)
				adminRoute.PUT("/", controller.UpdateUser)
				adminRoute.POST("/batch-limits", middleware.DisableCache(), controller.AdminBatchUserLimits)
				adminRoute.DELETE("/:id", controller.DeleteUser)
				adminRoute.POST("/:id/release", controller.ReleaseDeletedUser)
				adminRoute.DELETE("/:id/reset_passkey", controller.AdminResetPasskey)

				// Admin 2FA routes
				adminRoute.GET("/2fa/stats", controller.Admin2FAStats)
				adminRoute.DELETE("/:id/2fa", controller.AdminDisable2FA)
			}
		}

		// Subscription billing (plans, purchase, admin management)
		subscriptionRoute := apiRouter.Group("/subscription")
		subscriptionRoute.Use(middleware.UserAuth())
		{
			subscriptionRoute.GET("/plans", controller.GetSubscriptionPlans)
			subscriptionRoute.GET("/self", controller.GetSubscriptionSelf)
			subscriptionRoute.PUT("/self/preference", controller.UpdateSubscriptionPreference)
			subscriptionRoute.POST("/balance/pay", middleware.CriticalRateLimit(), controller.SubscriptionRequestBalancePay)
			subscriptionRoute.POST("/epay/pay", middleware.CriticalRateLimit(), controller.SubscriptionRequestEpay)
			subscriptionRoute.POST("/stripe/pay", middleware.CriticalRateLimit(), controller.SubscriptionRequestStripePay)
			subscriptionRoute.POST("/creem/pay", middleware.CriticalRateLimit(), controller.SubscriptionRequestCreemPay)
			subscriptionRoute.POST("/waffo-pancake/pay", middleware.CriticalRateLimit(), controller.SubscriptionRequestWaffoPancakePay)
		}
		subscriptionAdminRoute := apiRouter.Group("/subscription/admin")
		subscriptionAdminRoute.Use(middleware.AdminAuth())
		{
			subscriptionAdminRoute.GET("/plans", controller.AdminListSubscriptionPlans)
			subscriptionAdminRoute.GET("/subscriptions", controller.AdminListSubscriptions)
			subscriptionAdminRoute.DELETE("/plans/:id", controller.AdminDeleteSubscriptionPlan)
			subscriptionAdminRoute.POST("/plans", controller.AdminCreateSubscriptionPlan)
			subscriptionAdminRoute.PUT("/plans/:id", controller.AdminUpdateSubscriptionPlan)
			subscriptionAdminRoute.PATCH("/plans/:id", controller.AdminUpdateSubscriptionPlanStatus)
			subscriptionAdminRoute.POST("/bind", controller.AdminBindSubscription)
			subscriptionAdminRoute.POST("/batch", middleware.DisableCache(), controller.AdminBatchSubscriptions)
			subscriptionAdminRoute.POST("/plans/:id/subscriptions/reset", controller.AdminResetPlanSubscriptions)

			// User subscription management (admin)
			subscriptionAdminRoute.GET("/users/:id/subscriptions", controller.AdminListUserSubscriptions)
			subscriptionAdminRoute.POST("/users/:id/subscriptions", controller.AdminCreateUserSubscription)
			subscriptionAdminRoute.POST("/users/:id/subscriptions/reset", controller.AdminResetUserSubscriptionsByPlan)
			subscriptionAdminRoute.POST("/user_subscriptions/:id/invalidate", controller.AdminInvalidateUserSubscription)
			subscriptionAdminRoute.DELETE("/user_subscriptions/:id", controller.AdminDeleteUserSubscription)
		}

		// Subscription payment callbacks (no auth)
		apiRouter.POST("/subscription/epay/notify", anonymousRequestBodyLimit, controller.SubscriptionEpayNotify)
		apiRouter.GET("/subscription/epay/notify", controller.SubscriptionEpayNotify)
		apiRouter.GET("/subscription/epay/return", controller.SubscriptionEpayReturn)
		apiRouter.POST("/subscription/epay/return", anonymousRequestBodyLimit, controller.SubscriptionEpayReturn)
		optionRoute := apiRouter.Group("/option")
		optionRoute.Use(middleware.RootAuth())
		{
			optionRoute.GET("/", controller.GetOptions)
			optionRoute.GET("/email-pool", middleware.DisableCache(), controller.GetEmailPool)
			optionRoute.PUT("/email-pool", middleware.DisableCache(), controller.UpdateEmailPool)
			optionRoute.POST("/email-pool/test", middleware.DisableCache(), middleware.UserCriticalRateLimit("email-pool-test"), controller.TestEmailPoolChannel)
			optionRoute.GET("/bot-protection", middleware.DisableCache(), controller.GetBotProtectionSettings)
			optionRoute.PUT("/bot-protection", middleware.DisableCache(), controller.UpdateBotProtectionSettings)
			optionRoute.GET("/request_policy", controller.GetRequestPolicy)
			optionRoute.PATCH("/request_policy", controller.UpdateRequestPolicy)
			optionRoute.PUT("/", controller.UpdateOption)
			optionRoute.PUT("/passkey/domains", controller.UpdatePasskeyDomains)
			optionRoute.GET("/model_pricing", controller.GetModelPricingConfig)
			optionRoute.GET("/model_pricing/issues", controller.GetModelPricingIssues)
			optionRoute.GET("/model_pricing/integrity", middleware.DisableCache(), controller.GetPricingIntegrity)
			optionRoute.GET("/model_pricing/audit", middleware.DisableCache(), controller.GetPricingAudit)
			optionRoute.PATCH("/model_pricing", controller.UpdateModelPricingConfig)
			optionRoute.POST("/model_pricing/convert", controller.PreviewModelPricingConversion)
			optionRoute.POST("/model_pricing/preview", controller.PreviewModelPricing)
			optionRoute.POST("/payment_compliance", controller.ConfirmPaymentCompliance)
			optionRoute.GET("/channel_affinity_cache", controller.GetChannelAffinityCacheStats)
			optionRoute.DELETE("/channel_affinity_cache", controller.ClearChannelAffinityCache)
			optionRoute.POST("/rest_model_ratio", controller.ResetModelRatio)
			optionRoute.GET("/waffo-pancake/catalog", controller.ListWaffoPancakeCatalog)
			optionRoute.POST("/waffo-pancake/pair", controller.CreateWaffoPancakePair)
			optionRoute.POST("/waffo-pancake/save", controller.SaveWaffoPancake)
			optionRoute.GET("/waffo-pancake/exchange-rate", controller.GetWaffoPancakeExchangeRate)
			optionRoute.POST("/waffo-pancake/subscription-product", controller.CreateWaffoPancakeSubscriptionProduct)
			optionRoute.GET("/waffo-pancake/subscription-product-options", controller.ListWaffoPancakeSubscriptionProductOptions)
		}
		apiRouter.GET("/pricing/history", controller.GetPricingHistory)

		// Custom OAuth provider management (root only)
		customOAuthRoute := apiRouter.Group("/custom-oauth-provider")
		customOAuthRoute.Use(middleware.RootAuth())
		{
			customOAuthRoute.POST("/discovery", controller.FetchCustomOAuthDiscovery)
			customOAuthRoute.GET("/", controller.GetCustomOAuthProviders)
			customOAuthRoute.GET("/:id", controller.GetCustomOAuthProvider)
			customOAuthRoute.POST("/", controller.CreateCustomOAuthProvider)
			customOAuthRoute.PUT("/:id", controller.UpdateCustomOAuthProvider)
			customOAuthRoute.DELETE("/:id", controller.DeleteCustomOAuthProvider)
		}
		performanceRoute := apiRouter.Group("/performance")
		performanceRoute.Use(middleware.RootAuth())
		{
			performanceRoute.GET("/stats", controller.GetPerformanceStats)
			performanceRoute.DELETE("/disk_cache", controller.ClearDiskCache)
			performanceRoute.POST("/reset_stats", controller.ResetPerformanceStats)
			performanceRoute.POST("/gc", controller.ForceGC)
			performanceRoute.GET("/logs", controller.GetLogFiles)
			performanceRoute.DELETE("/logs", controller.CleanupLogFiles)
		}
		ratioSyncRoute := apiRouter.Group("/ratio_sync")
		ratioSyncRoute.Use(middleware.RootAuth())
		{
			ratioSyncRoute.GET("/channels", controller.GetSyncableChannels)
			ratioSyncRoute.POST("/fetch", controller.FetchUpstreamRatios)
		}
		taskPluginRoute := apiRouter.Group("/plugin/task")
		taskPluginRoute.Use(middleware.RootAuth())
		{
			taskPluginRoute.GET("", controller.ListTaskPlugins)
			taskPluginRoute.POST("", controller.UploadTaskPlugin)
			taskPluginRoute.PUT("", controller.UploadTaskPlugin)
			taskPluginRoute.GET("/runtime/status", controller.GetTaskPluginRuntime)
			taskPluginRoute.GET("/marketplace/sources", controller.GetTaskPluginMarketplaceSources)
			taskPluginRoute.PUT("/marketplace/sources", controller.UpdateTaskPluginMarketplaceSources)
			taskPluginRoute.GET("/:key", controller.GetTaskPlugin)
			taskPluginRoute.GET("/:key/icon", controller.GetTaskPluginIcon)
			taskPluginRoute.GET("/:key/versions", controller.GetTaskPluginVersions)
			taskPluginRoute.POST("/:key/activate", controller.ActivateTaskPlugin)
			taskPluginRoute.POST("/:key/status", controller.SetTaskPluginStatus)
			taskPluginRoute.POST("/:key/dryrun", controller.DryRunTaskPlugin)
			taskPluginRoute.DELETE("/:key/versions/:version", controller.DeleteTaskPluginVersion)
		}
		handlePermissionRoute(apiRouter.Group("", middleware.AdminAuth()), http.MethodGet, "/task_plugin_options", authz.TaskPluginBind, controller.GetTaskPluginOptions)
		// Channel editors read the instances to bind them; changing them is
		// plugin management, as installing a plugin is.
		handlePermissionRoute(apiRouter.Group("", middleware.AdminAuth()), http.MethodGet, "/request_plugin/instances", authz.TaskPluginBind, controller.GetRequestPluginInstances)
		requestPluginRoute := apiRouter.Group("/request_plugin")
		requestPluginRoute.Use(middleware.RootAuth())
		{
			requestPluginRoute.PUT("/instances", controller.UpdateRequestPluginInstances)
			requestPluginRoute.POST("/dry_run", controller.DryRunRequestPlugins)
		}
		registerChannelRoutes(apiRouter)
		registerAuthzRoutes(apiRouter)
		tokenRoute := apiRouter.Group("/token")
		tokenRoute.Use(middleware.UserAuth())
		tokenRoute.Use(middleware.TokenOperationAudit())
		{
			tokenRoute.GET("/", controller.GetAllTokens)
			tokenRoute.GET("/search", middleware.SearchRateLimit(), controller.SearchTokens)
			tokenRoute.GET("/auto-groups", controller.GetTokenAutoGroups)
			tokenRoute.GET("/client-ip", middleware.DisableCache(), controller.GetTokenClientIP)
			tokenRoute.GET("/recent-ips", middleware.DisableCache(), controller.GetRecentTokenIPs)
			tokenRoute.GET("/:id", controller.GetToken)
			tokenRoute.POST("/:id/key", middleware.CriticalRateLimit(), middleware.DisableCache(), controller.GetTokenKey)
			tokenRoute.POST("/:id/rotate-key", middleware.CriticalRateLimit(), middleware.DisableCache(), controller.RotateTokenKey)
			tokenRoute.PUT("/:id/reveal-policy", middleware.CriticalRateLimit(), controller.SetTokenRevealPolicy)
			tokenRoute.POST("/", controller.AddToken)
			tokenRoute.PUT("/", controller.UpdateToken)
			tokenRoute.DELETE("/:id", controller.DeleteToken)
			tokenRoute.POST("/batch", controller.DeleteTokenBatch)
			tokenRoute.POST("/batch/keys", middleware.CriticalRateLimit(), middleware.DisableCache(), controller.GetTokenKeysBatch)
		}

		usageRoute := apiRouter.Group("/usage")
		usageRoute.Use(middleware.CORS(), middleware.CriticalRateLimit())
		{
			tokenUsageRoute := usageRoute.Group("/token")
			tokenUsageRoute.Use(middleware.TokenAuthReadOnly())
			{
				tokenUsageRoute.GET("/", controller.GetTokenUsage)
			}
		}

		redemptionRoute := apiRouter.Group("/redemption")
		redemptionRoute.Use(middleware.AdminAuth())
		{
			redemptionRoute.GET("/", controller.GetAllRedemptions)
			redemptionRoute.GET("/search", controller.SearchRedemptions)
			redemptionRoute.GET("/batches", controller.GetRedemptionBatches)
			redemptionRoute.GET("/risk-events", controller.ListRedemptionRiskEvents)
			redemptionRoute.GET("/audit", controller.ListRedemptionAuditLogs)
			redemptionRoute.POST("/risk-events/:id/review", controller.ReviewRedemptionRiskEvent)
			redemptionRoute.POST("/import", middleware.UploadRateLimit(), controller.ImportRedemptionCSV)
			redemptionRoute.POST("/bulk-update", controller.BulkUpdateRedemptions)
			redemptionRoute.GET("/batches/:batch_id/export", controller.ExportRedemptionBatch)
			redemptionRoute.PUT("/batches/status", controller.UpdateRedemptionBatchStatus)
			redemptionRoute.DELETE("/batches/:batch_id", controller.DeleteRedemptionBatchByID)
			redemptionRoute.GET("/:id", controller.GetRedemption)
			redemptionRoute.POST("/", controller.AddRedemption)
			redemptionRoute.POST("/batch", controller.DeleteRedemptionBatch)
			redemptionRoute.PUT("/", controller.UpdateRedemption)
			redemptionRoute.DELETE("/invalid", controller.DeleteInvalidRedemption)
			redemptionRoute.DELETE("/:id", controller.DeleteRedemption)
		}
		apiRouter.POST("/redemption/preview", middleware.UserAuth(), middleware.RedemptionBrowserIdentity(), middleware.UserCriticalRateLimit("redemption-preview"), controller.PreviewRedemption)
		handlePermissionRoute(apiRouter.Group("", middleware.DisableCache(), middleware.AdminAuth()), http.MethodGet, "/audit", authz.AuditRead, controller.GetAuditLogs)
		apiRouter.GET("/audit/self", middleware.DisableCache(), middleware.UserAuth(), controller.GetAuditLogs)
		logRoute := apiRouter.Group("/log")
		logRoute.GET("/", middleware.AdminAuth(), controller.GetAllLogs)
		logRoute.GET("/stat", middleware.AdminAuth(), controller.GetLogsStat)
		logRoute.GET("/self/stat", middleware.UserAuth(), controller.GetLogsSelfStat)
		logRoute.GET("/channel_affinity_usage_cache", middleware.AdminAuth(), controller.GetChannelAffinityUsageCacheStats)
		logRoute.GET("/search", middleware.AdminAuth(), controller.SearchAllLogs)
		logRoute.GET("/self", middleware.UserAuth(), controller.GetUserLogs)
		logRoute.GET("/export", middleware.AdminAuth(), controller.ExportAllLogs)
		logRoute.GET("/self/export", middleware.UserAuth(), controller.ExportUserLogs)
		logRoute.GET("/export/tasks", middleware.AdminAuth(), controller.LogExportTasks(true))
		logRoute.POST("/export/tasks", middleware.AdminAuth(), controller.LogExportTasks(true))
		logRoute.GET("/export/tasks/:task_id", middleware.AdminAuth(), controller.LogExportTasks(true))
		logRoute.DELETE("/export/tasks/:task_id", middleware.AdminAuth(), controller.LogExportTasks(true))
		logRoute.GET("/self/export/tasks", middleware.UserAuth(), controller.LogExportTasks(false))
		logRoute.POST("/self/export/tasks", middleware.UserAuth(), controller.LogExportTasks(false))
		logRoute.GET("/self/export/tasks/:task_id", middleware.UserAuth(), controller.LogExportTasks(false))
		logRoute.DELETE("/self/export/tasks/:task_id", middleware.UserAuth(), controller.LogExportTasks(false))
		logRoute.GET("/self/search", middleware.UserAuth(), middleware.SearchRateLimit(), controller.SearchUserLogs)

		systemTaskRoute := apiRouter.Group("/system-task")
		systemTaskRoute.Use(middleware.RootAuth())
		{
			systemTaskRoute.POST("/log-cleanup", controller.CreateLogCleanupSystemTask)
			systemTaskRoute.GET("/log-cleanup/preview", middleware.DisableCache(), controller.PreviewLogCleanup)
			systemTaskRoute.GET("/list", controller.ListSystemTasks)
			systemTaskRoute.DELETE("/history", controller.DeleteSystemTaskHistory)
			systemTaskRoute.GET("/current", controller.GetCurrentSystemTask)
			systemTaskRoute.GET("/:task_id", controller.GetSystemTask)
		}
		systemInfoRoute := apiRouter.Group("/system-info")
		systemInfoRoute.Use(middleware.RootAuth())
		{
			systemInfoRoute.GET("/instances", controller.ListSystemInstances)
			systemInfoRoute.GET("/sync", controller.GetNodeSync)
			systemInfoRoute.DELETE("/stale-instances", controller.DeleteStaleSystemInstances)
			systemInfoRoute.DELETE("/instances/:node_name", controller.DeleteStaleSystemInstance)
		}

		dataRoute := apiRouter.Group("/data")
		dataRoute.GET("/perf-metrics/summary", middleware.DisableCache(), middleware.AdminAuth(), controller.GetDashboardPerfMetricsSummary)
		dataRoute.GET("/", middleware.AdminAuth(), controller.GetAllQuotaDates)
		dataRoute.GET("/users", middleware.AdminAuth(), controller.GetQuotaDatesByUser)
		dataRoute.GET("/self", middleware.UserAuth(), controller.GetUserQuotaDates)
		dataRoute.GET("/self/activity", middleware.DisableCache(), middleware.UserAuth(), controller.GetUserActivity)
		dataRoute.GET("/self/token-breakdown", middleware.DisableCache(), middleware.UserAuth(), controller.GetUserTokenBreakdown)
		dataRoute.GET("/flow", middleware.AdminAuth(), controller.GetAllFlowQuotaDates)
		dataRoute.GET("/flow/self", middleware.UserAuth(), controller.GetUserFlowQuotaDates)

		logRoute.Use(middleware.CORS(), middleware.CriticalRateLimit())
		{
			logRoute.GET("/token", middleware.TokenAuthReadOnly(), controller.GetLogByKey)
		}
		groupRoute := apiRouter.Group("/group")
		groupRoute.Use(middleware.AdminAuth())
		{
			groupRoute.GET("/", controller.GetGroups)
			groupRoute.GET("/selectable", controller.GetSelectableGroups)
			groupRoute.GET("/models", controller.GetDrawingGroupModels)
		}

		prefillGroupRoute := apiRouter.Group("/prefill_group")
		prefillGroupRoute.Use(middleware.AdminAuth())
		{
			apiRouter.GET("/prefill_group", middleware.AdminAuth(), controller.GetPrefillGroups)
			apiRouter.POST("/prefill_group", middleware.AdminAuth(), controller.CreatePrefillGroup)
			apiRouter.PUT("/prefill_group", middleware.AdminAuth(), controller.UpdatePrefillGroup)
			prefillGroupRoute.GET("/", controller.GetPrefillGroups)
			prefillGroupRoute.POST("/", controller.CreatePrefillGroup)
			prefillGroupRoute.PUT("/", controller.UpdatePrefillGroup)
			prefillGroupRoute.DELETE("/:id", controller.DeletePrefillGroup)
		}

		mjRoute := apiRouter.Group("/mj")
		mjRoute.GET("/self", middleware.UserAuth(), controller.GetUserMidjourney)
		mjRoute.GET("/", middleware.AdminAuth(), controller.GetAllMidjourney)

		taskRoute := apiRouter.Group("/task")
		{
			taskRoute.GET("/self", middleware.UserAuth(), controller.GetUserTask)
			taskRoute.GET("", middleware.AdminAuth(), controller.GetAllTask)
			taskRoute.GET("/:task_id/artifacts", middleware.UserAuth(), controller.GetDashboardTaskArtifacts)
		}

		vendorRoute := apiRouter.Group("/vendors")
		vendorRoute.Use(middleware.AdminAuth())
		{
			vendorRoute.POST("/operations/preview", controller.PreviewVendorOperation)
			vendorRoute.POST("/operations", controller.ApplyVendorOperation)
			vendorRoute.GET("/", controller.GetAllVendors)
			vendorRoute.GET("/search", controller.SearchVendors)
			vendorRoute.GET("/:id", controller.GetVendorMeta)
			vendorRoute.POST("/", controller.CreateVendorMeta)
			vendorRoute.PUT("/", controller.UpdateVendorMeta)
			vendorRoute.DELETE("/:id", controller.DeleteVendorMeta)
		}

		modelsRoute := apiRouter.Group("/models")
		modelsRoute.Use(middleware.AdminAuth())
		{
			modelsRoute.GET("/sync_upstream/preview", controller.SyncUpstreamPreview)
			modelsRoute.POST("/sync_upstream", controller.SyncUpstreamModels)
			modelsRoute.POST("/delete", controller.BatchDeleteModelMeta)
			modelsRoute.GET("/missing", controller.GetMissingModels)
			modelsRoute.GET("/square_usage", controller.GetModelSquareUsage)
			modelsRoute.GET("/", controller.GetAllModelsMeta)
			modelsRoute.GET("/search", controller.SearchModelsMeta)
			modelsRoute.POST("/ensure", controller.EnsureTestedModelMeta)
			modelsRoute.GET("/:id", controller.GetModelMeta)
			modelsRoute.POST("/", controller.CreateModelMeta)
			modelsRoute.PUT("/", controller.UpdateModelMeta)
			modelsRoute.DELETE("/:id", controller.DeleteModelMeta)
		}

		// Deployments (model deployment management)
		deploymentsRoute := apiRouter.Group("/deployments")
		deploymentsRoute.Use(middleware.AdminAuth())
		{
			deploymentsRoute.GET("/settings", controller.GetModelDeploymentSettings)
			deploymentsRoute.POST("/settings/test-connection", controller.TestIoNetConnection)
			deploymentsRoute.GET("/", controller.GetAllDeployments)
			deploymentsRoute.GET("/search", controller.SearchDeployments)
			deploymentsRoute.POST("/test-connection", controller.TestIoNetConnection)
			deploymentsRoute.GET("/hardware-types", controller.GetHardwareTypes)
			deploymentsRoute.GET("/locations", controller.GetLocations)
			deploymentsRoute.GET("/available-replicas", controller.GetAvailableReplicas)
			deploymentsRoute.POST("/price-estimation", controller.GetPriceEstimation)
			deploymentsRoute.GET("/check-name", controller.CheckClusterNameAvailability)
			deploymentsRoute.POST("/", controller.CreateDeployment)

			deploymentsRoute.GET("/:id", controller.GetDeployment)
			deploymentsRoute.GET("/:id/logs", controller.GetDeploymentLogs)
			deploymentsRoute.GET("/:id/containers", controller.ListDeploymentContainers)
			deploymentsRoute.GET("/:id/containers/:container_id", controller.GetContainerDetails)
			deploymentsRoute.PUT("/:id", controller.UpdateDeployment)
			deploymentsRoute.PUT("/:id/name", controller.UpdateDeploymentName)
			deploymentsRoute.POST("/:id/extend", controller.ExtendDeployment)
			deploymentsRoute.DELETE("/:id", controller.DeleteDeployment)
		}
	}
}
