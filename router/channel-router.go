package router

import (
	"net/http"
	"path"

	"github.com/QuantumNous/new-api/controller"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/service/authz"
	"github.com/gin-gonic/gin"
)

type permissionRoute struct {
	method     string
	path       string
	permission authz.Permission
	handler    gin.HandlerFunc
}

// handlePermissionRoute registers a Casbin-guarded route and declares the same
// permission as the access token scope that route requires.
func handlePermissionRoute(group *gin.RouterGroup, method, relativePath string, permission authz.Permission, handlers ...gin.HandlerFunc) {
	middleware.DeclareAccessTokenPermissionRoute(method, joinPaths(group.BasePath(), relativePath), permission)
	group.Handle(method, relativePath, append([]gin.HandlerFunc{middleware.RequirePermission(permission)}, handlers...)...)
}

// joinPaths matches gin's route path joining, which keeps a trailing slash
// from the relative path, so declared keys equal c.FullPath().
func joinPaths(absolutePath, relativePath string) string {
	if relativePath == "" {
		return absolutePath
	}
	finalPath := path.Join(absolutePath, relativePath)
	if relativePath[len(relativePath)-1] == '/' && finalPath[len(finalPath)-1] != '/' {
		return finalPath + "/"
	}
	return finalPath
}

func registerChannelRoutes(apiRouter *gin.RouterGroup) {
	channelRoute := apiRouter.Group("/channel")
	channelRoute.Use(middleware.AdminAuth())

	handlePermissionRoute(channelRoute, http.MethodGet, "", authz.ChannelRead, controller.GetAllChannels)
	handlePermissionRoute(channelRoute, http.MethodGet, "/upstream-monitor/:id/rate", authz.ChannelRead, middleware.DisableCache(), controller.GetUpstreamKeyRate)
	handlePermissionRoute(channelRoute, http.MethodGet, "/upstream-monitor/:id/groups", authz.ChannelRead, middleware.DisableCache(), controller.GetUpstreamKeyRate)
	handlePermissionRoute(channelRoute, http.MethodPost, "", authz.ChannelSensitiveWrite, controller.AddChannel)
	handlePermissionRoute(channelRoute, http.MethodPut, "", authz.ChannelWrite, controller.UpdateChannel)
	handlePermissionRoute(channelRoute, http.MethodPost, "/upstream-monitor/:id/:operation", authz.ChannelSensitiveWrite, middleware.CriticalRateLimit(), middleware.DisableCache(), controller.ManageUpstreamSite)
	handlePermissionRoute(channelRoute, http.MethodGet, "/upstream-sites", authz.ChannelSensitiveWrite, middleware.DisableCache(), controller.ListUpstreamSites)
	handlePermissionRoute(channelRoute, http.MethodGet, "/upstream-site-preferences", authz.ChannelSensitiveWrite, middleware.DisableCache(), controller.ListUpstreamSitePreferences)
	handlePermissionRoute(channelRoute, http.MethodPost, "/upstream-sites", authz.ChannelSensitiveWrite, middleware.CriticalRateLimit(), middleware.DisableCache(), controller.CreateUpstreamSite)
	handlePermissionRoute(channelRoute, http.MethodPost, "/quality/chanshui/:id", authz.ChannelSensitiveWrite, middleware.CriticalRateLimit(), controller.StartChanshuiAudit)
	handlePermissionRoute(channelRoute, http.MethodGet, "/quality/capabilities/:id", authz.ChannelRead, middleware.DisableCache(), controller.GetChannelCapabilities)
	handlePermissionRoute(channelRoute, http.MethodPost, "/quality/capabilities/:id", authz.ChannelSensitiveWrite, middleware.CriticalRateLimit(), controller.TestChannelCapability)
	handlePermissionRoute(channelRoute, http.MethodGet, "/quality/chanshui-history", authz.ChannelRead, middleware.DisableCache(), controller.ChanshuiHistory)
	handlePermissionRoute(channelRoute, http.MethodGet, "/quality/chanshui-plans", authz.ChannelRead, middleware.DisableCache(), controller.ChanshuiPlans)
	handlePermissionRoute(channelRoute, http.MethodPut, "/quality/chanshui-plans/schedule", authz.ChannelSensitiveWrite, middleware.DisableCache(), controller.SetChanshuiSchedule)
	handlePermissionRoute(channelRoute, http.MethodGet, "/quality/chanshui/:id/config", authz.ChannelRead, middleware.DisableCache(), controller.ChanshuiConfiguration)
	handlePermissionRoute(channelRoute, http.MethodPut, "/quality/chanshui/:id/config", authz.ChannelSensitiveWrite, middleware.DisableCache(), controller.ChanshuiConfiguration)

	channelRoute.POST("/:id/key",
		middleware.RootAuth(),
		middleware.CriticalRateLimit(),
		middleware.DisableCache(),
		middleware.SecureVerificationRequired(),
		controller.GetChannelKey,
	)

	for _, route := range channelPermissionRoutes {
		handlePermissionRoute(channelRoute, route.method, route.path, route.permission, route.handler)
	}
}

var channelPermissionRoutes = []permissionRoute{
	{method: http.MethodGet, path: "/account-ops", permission: authz.ChannelRead, handler: controller.GetAccountNotifications},
	{method: http.MethodPut, path: "/account-ops", permission: authz.ChannelSensitiveWrite, handler: controller.SaveAccountNotifications},
	{method: http.MethodGet, path: "/account-ops/alerts", permission: authz.ChannelRead, handler: controller.GetOpsAlerts},
	{method: http.MethodPut, path: "/account-ops/alerts", permission: authz.ChannelSensitiveWrite, handler: controller.SaveOpsAlerts},
	{method: http.MethodPost, path: "/account-ops/alerts/:id/ack", permission: authz.ChannelSensitiveWrite, handler: controller.AcknowledgeOpsAlert},
	{method: http.MethodGet, path: "/account-ops/automation", permission: authz.ChannelRead, handler: controller.GetOperationsAutomation},
	{method: http.MethodPut, path: "/account-ops/automation", permission: authz.ChannelSensitiveWrite, handler: controller.SaveOperationsAutomation},
	{method: http.MethodPost, path: "/account-ops/automation/:id/release", permission: authz.ChannelSensitiveWrite, handler: controller.ReleaseOperationsAutomation},
	{method: http.MethodGet, path: "/upstream-monitor", permission: authz.ChannelRead, handler: controller.GetUpstreamMonitor},
	{method: http.MethodPost, path: "/upstream-monitor/sample", permission: authz.ChannelOperate, handler: controller.SampleUpstreamMonitor},
	{method: http.MethodPut, path: "/upstream-monitor/alerts/:action", permission: authz.ChannelOperate, handler: controller.UpdateUpstreamAlert},
	{method: http.MethodGet, path: "/quality/chanshui", permission: authz.ChannelRead, handler: controller.ChanshuiAuditResults},
	{method: http.MethodGet, path: "/quality/settings", permission: authz.ChannelSensitiveWrite, handler: controller.ChannelQualitySettings},
	{method: http.MethodPut, path: "/quality/settings", permission: authz.ChannelSensitiveWrite, handler: controller.SaveChannelQualitySettings},
	{method: http.MethodPut, path: "/quality/visibility", permission: authz.ChannelSensitiveWrite, handler: controller.SetGroupQualityVisibility},
	{method: http.MethodGet, path: "/quality/display-groups", permission: authz.ChannelSensitiveWrite, handler: controller.GetQualityDisplayGroups},
	{method: http.MethodPut, path: "/quality/display-groups", permission: authz.ChannelSensitiveWrite, handler: controller.SetQualityDisplayGroups},
	{method: http.MethodGet, path: "/quality/status", permission: authz.ChannelRead, handler: controller.ChannelQualityStatus},
	{method: http.MethodGet, path: "/quality/runs/:id", permission: authz.ChannelRead, handler: controller.ChannelQualityDetail},
	{method: http.MethodPost, path: "/quality/test/:id", permission: authz.ChannelSensitiveWrite, handler: controller.TestChannelQuality},
	{method: http.MethodGet, path: "/priority/order", permission: authz.ChannelRead, handler: controller.GetChannelPriorityOrder},
	{method: http.MethodPost, path: "/priority/reorder", permission: authz.ChannelWrite, handler: controller.ReorderChannelPriority},
	{method: http.MethodGet, path: "/", permission: authz.ChannelRead, handler: controller.GetAllChannels},
	{method: http.MethodGet, path: "/groups", permission: authz.ChannelRead, handler: controller.GetChannelGroups},
	{method: http.MethodGet, path: "/search", permission: authz.ChannelRead, handler: controller.SearchChannels},
	{method: http.MethodGet, path: "/models", permission: authz.ChannelRead, handler: controller.ChannelListModels},
	{method: http.MethodGet, path: "/model_inventory", permission: authz.ChannelRead, handler: controller.GetChannelModelInventory},
	{method: http.MethodGet, path: "/models/review/targets", permission: authz.ChannelRead, handler: controller.GetChannelModelReviewTargets},
	{method: http.MethodGet, path: "/models/publish/targets", permission: authz.ChannelRead, handler: controller.GetChannelModelPublishEligibleTargets},
	{method: http.MethodGet, path: "/:id/models/review", permission: authz.ChannelRead, handler: controller.GetChannelModelReviews},
	{method: http.MethodPost, path: "/models/review", permission: authz.ChannelWrite, handler: controller.ApplyChannelModelReview},
	{method: http.MethodPost, path: "/models/offline", permission: authz.ChannelWrite, handler: controller.OfflineChannelModels},
	{method: http.MethodPost, path: "/models/offline/preview", permission: authz.ChannelRead, handler: controller.PreviewChannelModelsOffline},
	{method: http.MethodPost, path: "/models/batch/preview", permission: authz.ChannelRead, handler: controller.PreviewChannelModelsBatch},
	{method: http.MethodPost, path: "/models/batch/apply", permission: authz.ChannelWrite, handler: controller.ApplyChannelModelsBatch},
	{method: http.MethodGet, path: "/models/queue", permission: authz.ChannelRead, handler: controller.GetChannelModelQueue},
	{method: http.MethodPost, path: "/models/queue/review", permission: authz.ChannelWrite, handler: controller.ReviewChannelModelIssues},
	{method: http.MethodPost, path: "/models/probe", permission: authz.ChannelSensitiveWrite, handler: controller.ProbeChannelModels},
	{method: http.MethodGet, path: "/models/blocks", permission: authz.ChannelRead, handler: controller.GetChannelModelBlocks},
	{method: http.MethodGet, path: "/models/overview", permission: authz.ChannelRead, handler: controller.GetChannelModelOverview},
	{method: http.MethodPost, path: "/models/blocks/release", permission: authz.ChannelWrite, handler: controller.ReleaseChannelModelBlock},
	{method: http.MethodGet, path: "/models/history", permission: authz.ChannelRead, handler: controller.GetChannelModelHistory},
	{method: http.MethodPost, path: "/models/history/:id/block", permission: authz.ChannelWrite, handler: controller.PermanentlyBlockChannelModelHistory},
	{method: http.MethodPost, path: "/models/history/:id/restore", permission: authz.ChannelWrite, handler: controller.RestoreChannelModelOperation},
	{method: http.MethodGet, path: "/default_base_urls", permission: authz.ChannelRead, handler: controller.GetChannelDefaultBaseURLs},
	{method: http.MethodGet, path: "/models_enabled", permission: authz.ChannelRead, handler: controller.EnabledListModels},
	{method: http.MethodGet, path: "/ops", permission: authz.ChannelRead, handler: controller.GetChannelOps},
	{method: http.MethodGet, path: "/cost-margin", permission: authz.ChannelRead, handler: controller.GetCostMargin},
	{method: http.MethodGet, path: "/:id", permission: authz.ChannelRead, handler: controller.GetChannel},
	{method: http.MethodGet, path: "/test", permission: authz.ChannelOperate, handler: controller.TestAllChannels},
	{method: http.MethodGet, path: "/test/:id", permission: authz.ChannelOperate, handler: controller.TestChannel},
	{method: http.MethodPost, path: "/:id/models/probe", permission: authz.ChannelOperate, handler: controller.ProbeChannelModels},
	{method: http.MethodGet, path: "/update_balance", permission: authz.ChannelOperate, handler: controller.UpdateAllChannelsBalance},
	{method: http.MethodPost, path: "/balance/detect", permission: authz.ChannelSensitiveWrite, handler: controller.DetectChannelBalanceMethods},
	{method: http.MethodGet, path: "/balance/detect/task/:task_id", permission: authz.ChannelSensitiveWrite, handler: controller.GetBalanceDetectionTask},
	{method: http.MethodGet, path: "/update_balance/:id", permission: authz.ChannelOperate, handler: controller.UpdateChannelBalance},
	{method: http.MethodGet, path: "/update_balance/task/:task_id", permission: authz.ChannelOperate, handler: controller.GetChannelBalanceTask},
	{method: http.MethodPost, path: "/", permission: authz.ChannelSensitiveWrite, handler: controller.AddChannel},
	{method: http.MethodPut, path: "/", permission: authz.ChannelWrite, handler: controller.UpdateChannel},
	{method: http.MethodPost, path: "/status/batch", permission: authz.ChannelOperate, handler: controller.BatchUpdateChannelStatus},
	{method: http.MethodPost, path: "/:id/status", permission: authz.ChannelOperate, handler: controller.UpdateChannelStatus},
	{method: http.MethodDelete, path: "/disabled", permission: authz.ChannelSensitiveWrite, handler: controller.DeleteDisabledChannel},
	{method: http.MethodPost, path: "/tag/disabled", permission: authz.ChannelOperate, handler: controller.DisableTagChannels},
	{method: http.MethodPost, path: "/tag/enabled", permission: authz.ChannelOperate, handler: controller.EnableTagChannels},
	{method: http.MethodPut, path: "/tag", permission: authz.ChannelWrite, handler: controller.EditTagChannels},
	{method: http.MethodDelete, path: "/:id", permission: authz.ChannelSensitiveWrite, handler: controller.DeleteChannel},
	{method: http.MethodPost, path: "/batch", permission: authz.ChannelSensitiveWrite, handler: controller.DeleteChannelBatch},
	{method: http.MethodPost, path: "/fix", permission: authz.ChannelOperate, handler: controller.FixChannelsAbilities},
	{method: http.MethodGet, path: "/fetch_models/:id", permission: authz.ChannelOperate, handler: controller.FetchUpstreamModels},
	{method: http.MethodGet, path: "/:id/vllm/status", permission: authz.ChannelRead, handler: controller.GetVLLMChannelStatus},
	{method: http.MethodGet, path: "/:id/sglang/status", permission: authz.ChannelRead, handler: controller.GetSGLangChannelStatus},
	{method: http.MethodPost, path: "/fetch_models", permission: authz.ChannelSensitiveWrite, handler: controller.FetchModels},
	{method: http.MethodPost, path: "/:id/codex/refresh", permission: authz.ChannelSensitiveWrite, handler: controller.RefreshCodexChannelCredential},
	{method: http.MethodPost, path: "/:id/plugin_login", permission: authz.ChannelSensitiveWrite, handler: controller.StartPluginLogin},
	{method: http.MethodPost, path: "/:id/plugin_login/continue", permission: authz.ChannelSensitiveWrite, handler: controller.ContinuePluginLogin},
	{method: http.MethodPost, path: "/plugin_login/callback", permission: authz.ChannelSensitiveWrite, handler: controller.CompletePluginLoginCallback},
	{method: http.MethodGet, path: "/:id/plugin_credentials", permission: authz.ChannelRead, handler: controller.GetPluginCredentials},
	{method: http.MethodGet, path: "/:id/codex/usage", permission: authz.ChannelRead, handler: controller.GetCodexChannelUsage},
	{method: http.MethodGet, path: "/:id/codex/usage/reset-credits", permission: authz.ChannelRead, handler: controller.GetCodexChannelRateLimitResetCredits},
	{method: http.MethodPost, path: "/:id/codex/usage/reset", permission: authz.ChannelOperate, handler: controller.ResetCodexChannelUsage},
	{method: http.MethodPost, path: "/ollama/pull", permission: authz.ChannelSensitiveWrite, handler: controller.OllamaPullModel},
	{method: http.MethodPost, path: "/ollama/pull/stream", permission: authz.ChannelSensitiveWrite, handler: controller.OllamaPullModelStream},
	{method: http.MethodDelete, path: "/ollama/delete", permission: authz.ChannelSensitiveWrite, handler: controller.OllamaDeleteModel},
	{method: http.MethodGet, path: "/ollama/version/:id", permission: authz.ChannelSensitiveWrite, handler: controller.OllamaVersion},
	{method: http.MethodPost, path: "/batch/tag", permission: authz.ChannelWrite, handler: controller.BatchSetChannelTag},
	{method: http.MethodGet, path: "/tag/models", permission: authz.ChannelRead, handler: controller.GetTagModels},
	{method: http.MethodPost, path: "/copy/:id", permission: authz.ChannelSensitiveWrite, handler: controller.CopyChannel},
	{method: http.MethodPost, path: "/multi_key/manage", permission: authz.ChannelOperate, handler: controller.ManageMultiKeys},
	{method: http.MethodPost, path: "/upstream_updates/apply", permission: authz.ChannelWrite, handler: controller.ApplyChannelUpstreamModelUpdates},
	{method: http.MethodPost, path: "/upstream_updates/apply_all", permission: authz.ChannelWrite, handler: controller.ApplyAllChannelUpstreamModelUpdates},
	{method: http.MethodPost, path: "/upstream_updates/detect", permission: authz.ChannelOperate, handler: controller.DetectChannelUpstreamModelUpdates},
	{method: http.MethodPost, path: "/upstream_updates/detect_all", permission: authz.ChannelOperate, handler: controller.DetectAllChannelUpstreamModelUpdates},
	{method: http.MethodGet, path: "/unified_model_sync", permission: authz.ChannelRead, handler: controller.GetUnifiedModelSync},
	{method: http.MethodPut, path: "/unified_model_sync", permission: authz.ChannelWrite, handler: controller.UpdateUnifiedModelSync},
	{method: http.MethodDelete, path: "/unified_model_sync/logs", permission: authz.ChannelWrite, handler: controller.ClearUnifiedModelSyncLogs},
	{method: http.MethodPost, path: "/unified_model_sync/run", permission: authz.ChannelOperate, handler: controller.RunUnifiedModelSync},
}
