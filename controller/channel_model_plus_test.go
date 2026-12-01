package controller

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestChannelModelPlusPreviewIsReadOnlyAndDoesNotLeakCredentials(t *testing.T) {
	channel := setupChannelMaintenanceController(t)
	before, err := model.GetChannelModelInventory(context.Background())
	require.NoError(t, err)
	engine := gin.New()
	engine.POST("/offline", PreviewChannelModelsOffline)
	engine.POST("/batch", PreviewChannelModelsBatch)
	engine.GET("/queue", GetChannelModelQueue)
	batch, err := common.Marshal(model.ChannelModelBatchRequest{Mode: "add", Models: []string{"fresh"}, TargetChannelIDs: []int{channel.Id}})
	require.NoError(t, err)
	for _, item := range []struct{ method, path, body string }{
		{"POST", "/offline", `{"models":["current"]}`},
		{"POST", "/batch", string(batch)},
		{"GET", "/queue", ""},
	} {
		t.Run(item.path, func(t *testing.T) {
			w := httptest.NewRecorder()
			request := httptest.NewRequest(item.method, item.path, strings.NewReader(item.body))
			request.Header.Set("Content-Type", "application/json")
			engine.ServeHTTP(w, request)
			assert.Equal(t, http.StatusOK, w.Code, w.Body.String())
			assert.Equal(t, "no-store", w.Header().Get("Cache-Control"))
			assert.NotContains(t, w.Body.String(), "private-key")
			assert.Contains(t, w.Body.String(), `"success":true`)
		})
	}
	after, err := model.GetChannelModelInventory(context.Background())
	require.NoError(t, err)
	assert.Equal(t, before, after)
}

func TestChannelModelPlusAPIErrorsRejectInvalidStaleAndRouteLossRequests(t *testing.T) {
	channel := setupChannelMaintenanceController(t)
	request := model.ChannelModelBatchRequest{Mode: "add", Models: []string{"fresh"}, TargetChannelIDs: []int{channel.Id}}
	preview, err := model.PreviewChannelModelBatch(context.Background(), request)
	require.NoError(t, err)
	request.Revision = preview.Revision
	require.NoError(t, model.DB.Model(channel).Update("status", 2).Error)
	stale, err := common.Marshal(request)
	require.NoError(t, err)
	engine := gin.New()
	engine.POST("/apply", ApplyChannelModelsBatch)
	engine.POST("/review", ReviewChannelModelIssues)
	for _, item := range []struct {
		path, body, code string
		status           int
	}{
		{"/apply", `{"mode":"unknown"}`, "CHANNEL_MODEL_BATCH_INVALID", 400},
		{"/apply", string(stale), "CHANNEL_MODEL_INVENTORY_CHANGED", 409},
		{"/review", `{"ids":[],"status":"ignored"}`, "CHANNEL_MODEL_BATCH_INVALID", 400},
		{"/review", `{"ids":["` + strings.Repeat("f", 64) + `"],"status":"ignored"}`, "CHANNEL_MODEL_INVENTORY_CHANGED", 409},
	} {
		t.Run(item.code+item.path, func(t *testing.T) {
			w := httptest.NewRecorder()
			r := httptest.NewRequest(http.MethodPost, item.path, strings.NewReader(item.body))
			r.Header.Set("Content-Type", "application/json")
			engine.ServeHTTP(w, r)
			assert.Equal(t, item.status, w.Code, w.Body.String())
			assert.Contains(t, w.Body.String(), item.code)
		})
	}
	for _, item := range []struct {
		err  error
		code string
	}{
		{model.ErrChannelModelBatchConflict, "CHANNEL_MODEL_MAPPING_CONFLICT"},
		{model.ErrChannelModelRouteLoss, "CHANNEL_MODEL_ROUTE_LOSS"},
		{model.ErrChannelModelRoutingConflict, "CHANNEL_MODEL_ROUTING_CONFLICT"},
		{model.ErrChannelModelBatchNoChange, "CHANNEL_MODEL_NO_CHANGE"},
	} {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		channelModelMaintenanceError(c, item.err)
		assert.Equal(t, http.StatusConflict, w.Code)
		assert.Contains(t, w.Body.String(), item.code)
	}
}
