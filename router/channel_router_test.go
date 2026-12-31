package router

import (
	"net/http"
	"net/http/httptest"
	"reflect"
	"testing"

	"github.com/QuantumNous/new-api/controller"
	"github.com/QuantumNous/new-api/service/authz"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestDispatchRoutesRequireAuthentication(t *testing.T) {
	setupRelayRouterTestDB(t)
	engine := gin.New()
	SetApiRouter(engine)
	for _, entry := range []struct{ method, path string }{{"GET", "settings"}, {"PUT", "settings"}, {"GET", "status"}} {
		rec := httptest.NewRecorder()
		engine.ServeHTTP(rec, httptest.NewRequest(entry.method, "/api/channel_monitor/dispatch/"+entry.path, nil))
		assert.Equal(t, http.StatusUnauthorized, rec.Code, entry)
	}
}

func TestChannelCapabilitiesRequireAuthentication(t *testing.T) {
	setupRelayRouterTestDB(t)
	engine := gin.New()
	SetApiRouter(engine)
	for _, method := range []string{http.MethodGet, http.MethodPost} {
		rec := httptest.NewRecorder()
		engine.ServeHTTP(rec, httptest.NewRequest(method, "/api/channel/quality/capabilities/1", nil))
		assert.Equal(t, http.StatusUnauthorized, rec.Code, method)
	}
}

func TestChannelDefaultBaseURLsRequireReadPermission(t *testing.T) {
	assertChannelRoutePermission(t, http.MethodGet, "/default_base_urls", authz.ChannelRead, controller.GetChannelDefaultBaseURLs)
	assertChannelRoutePermission(t, http.MethodGet, "/cost-margin", authz.ChannelRead, controller.GetCostMargin)

	gin.SetMode(gin.TestMode)
	engine := gin.New()
	registerChannelRoutes(engine.Group("/api"))
	recorder := httptest.NewRecorder()
	engine.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/channel/default_base_urls", nil))
	assert.Equal(t, http.StatusUnauthorized, recorder.Code)
}

func TestChannelStatusRoutesUseExpectedPermissions(t *testing.T) {
	assertChannelRoutePermission(t, http.MethodPut, "/quality/visibility", authz.ChannelSensitiveWrite, controller.SetGroupQualityVisibility)
	assertChannelRoutePermission(t, http.MethodGet, "/quality/display-groups", authz.ChannelSensitiveWrite, controller.GetQualityDisplayGroups)
	assertChannelRoutePermission(t, http.MethodPut, "/quality/display-groups", authz.ChannelSensitiveWrite, controller.SetQualityDisplayGroups)
	assertChannelRoutePermission(t, http.MethodGet, "/priority/order", authz.ChannelRead, controller.GetChannelPriorityOrder)
	assertChannelRoutePermission(t, http.MethodPost, "/priority/reorder", authz.ChannelWrite, controller.ReorderChannelPriority)
	assertChannelRoutePermission(t, http.MethodGet, "/:id/vllm/status", authz.ChannelRead, controller.GetVLLMChannelStatus)
	assertChannelRoutePermission(t, http.MethodGet, "/:id/sglang/status", authz.ChannelRead, controller.GetSGLangChannelStatus)
	assertChannelRoutePermission(t, http.MethodPost, "/:id/status", authz.ChannelOperate, controller.UpdateChannelStatus)
	assertChannelRoutePermission(t, http.MethodPost, "/status/batch", authz.ChannelOperate, controller.BatchUpdateChannelStatus)
	assertChannelRoutePermission(t, http.MethodPut, "/", authz.ChannelWrite, controller.UpdateChannel)
}

func TestChannelModelOfflineRoutesRequireAdministrativePermissions(t *testing.T) {
	assertChannelRoutePermission(t, http.MethodGet, "/model_inventory", authz.ChannelRead, controller.GetChannelModelInventory)
	assertChannelRoutePermission(t, http.MethodGet, "/models/review/targets", authz.ChannelRead, controller.GetChannelModelReviewTargets)
	assertChannelRoutePermission(t, http.MethodGet, "/models/publish/targets", authz.ChannelRead, controller.GetChannelModelPublishEligibleTargets)
	assertChannelRoutePermission(t, http.MethodPost, "/models/offline/preview", authz.ChannelRead, controller.PreviewChannelModelsOffline)
	assertChannelRoutePermission(t, http.MethodPost, "/models/batch/preview", authz.ChannelRead, controller.PreviewChannelModelsBatch)
	assertChannelRoutePermission(t, http.MethodPost, "/models/batch/apply", authz.ChannelWrite, controller.ApplyChannelModelsBatch)
	assertChannelRoutePermission(t, http.MethodGet, "/models/queue", authz.ChannelRead, controller.GetChannelModelQueue)
	assertChannelRoutePermission(t, http.MethodPost, "/models/queue/review", authz.ChannelWrite, controller.ReviewChannelModelIssues)
	assertChannelRoutePermission(t, http.MethodPost, "/:id/models/probe", authz.ChannelOperate, controller.ProbeChannelModels)
	assertChannelRoutePermission(t, http.MethodPost, "/models/offline", authz.ChannelWrite, controller.OfflineChannelModels)
	assertChannelRoutePermission(t, http.MethodGet, "/models/overview", authz.ChannelRead, controller.GetChannelModelOverview)
	assertChannelRoutePermission(t, http.MethodGet, "/models/blocks", authz.ChannelRead, controller.GetChannelModelBlocks)
	assertChannelRoutePermission(t, http.MethodGet, "/models/history", authz.ChannelRead, controller.GetChannelModelHistory)
	assertChannelRoutePermission(t, http.MethodPost, "/models/blocks/release", authz.ChannelWrite, controller.ReleaseChannelModelBlock)
	assertChannelRoutePermission(t, http.MethodPost, "/models/history/:id/block", authz.ChannelWrite, controller.PermanentlyBlockChannelModelHistory)
	assertChannelRoutePermission(t, http.MethodPost, "/models/history/:id/restore", authz.ChannelWrite, controller.RestoreChannelModelOperation)
	engine := gin.New()
	registerChannelRoutes(engine.Group("/api"))
	for _, route := range []struct{ method, path string }{
		{http.MethodGet, "/api/channel/cost-margin"},
		{http.MethodGet, "/api/channel/model_inventory"},
		{http.MethodGet, "/api/channel/models/review/targets"},
		{http.MethodGet, "/api/channel/models/publish/targets"},
		{http.MethodPost, "/api/channel/models/offline/preview"},
		{http.MethodPost, "/api/channel/models/batch/preview"},
		{http.MethodPost, "/api/channel/models/batch/apply"},
		{http.MethodGet, "/api/channel/models/queue"},
		{http.MethodPost, "/api/channel/models/queue/review"},
		{http.MethodPost, "/api/channel/1/models/probe"},
		{http.MethodPost, "/api/channel/models/offline"},
		{http.MethodGet, "/api/channel/models/overview"},
		{http.MethodGet, "/api/channel/models/blocks"},
		{http.MethodGet, "/api/channel/models/history"},
		{http.MethodPost, "/api/channel/models/blocks/release"},
		{http.MethodPost, "/api/channel/models/history/1/block"},
		{http.MethodPost, "/api/channel/models/history/1/restore"},
	} {
		response := httptest.NewRecorder()
		engine.ServeHTTP(response, httptest.NewRequest(route.method, route.path, nil))
		assert.Equal(t, http.StatusUnauthorized, response.Code)
	}
}

func TestChannelDeleteRoutesUseSensitiveWritePermission(t *testing.T) {
	assertChannelRoutePermission(t, http.MethodDelete, "/:id", authz.ChannelSensitiveWrite, controller.DeleteChannel)
	assertChannelRoutePermission(t, http.MethodPost, "/batch", authz.ChannelSensitiveWrite, controller.DeleteChannelBatch)
	assertChannelRoutePermission(t, http.MethodDelete, "/disabled", authz.ChannelSensitiveWrite, controller.DeleteDisabledChannel)
	assertChannelRoutePermission(t, http.MethodPut, "/", authz.ChannelWrite, controller.UpdateChannel)
	assertChannelRoutePermission(t, http.MethodPut, "/tag", authz.ChannelWrite, controller.EditTagChannels)
	assertChannelRoutePermission(t, http.MethodPost, "/batch/tag", authz.ChannelWrite, controller.BatchSetChannelTag)
}

func TestPluginLoginRoutesUseExpectedPermissions(t *testing.T) {
	assertChannelRoutePermission(t, http.MethodPost, "/:id/plugin_login", authz.ChannelSensitiveWrite, controller.StartPluginLogin)
	assertChannelRoutePermission(t, http.MethodPost, "/:id/plugin_login/continue", authz.ChannelSensitiveWrite, controller.ContinuePluginLogin)
	assertChannelRoutePermission(t, http.MethodPost, "/plugin_login/callback", authz.ChannelSensitiveWrite, controller.CompletePluginLoginCallback)
	assertChannelRoutePermission(t, http.MethodGet, "/:id/plugin_credentials", authz.ChannelRead, controller.GetPluginCredentials)
}

func TestChannelStatusRoutesRegisterWithoutConflict(t *testing.T) {
	gin.SetMode(gin.TestMode)
	engine := gin.New()
	api := engine.Group("/api")

	require.NotPanics(t, func() {
		registerChannelRoutes(api)
	})
}

func assertChannelRoutePermission(t *testing.T, method string, path string, permission authz.Permission, handler any) {
	t.Helper()
	for _, route := range channelPermissionRoutes {
		if route.method == method && route.path == path {
			assert.Equal(t, permission, route.permission)
			assert.Equal(t, reflect.ValueOf(handler).Pointer(), reflect.ValueOf(route.handler).Pointer())
			return
		}
	}
	t.Fatalf("route %s %s not found", method, path)
}
