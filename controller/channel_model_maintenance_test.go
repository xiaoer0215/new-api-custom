package controller

import (
	"context"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func setupChannelMaintenanceController(t *testing.T) *model.Channel {
	t.Helper()
	previous := model.DB
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "maintenance.db")), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(&model.Channel{}, &model.Ability{}, &model.ChannelModelMaintenanceLock{}, &model.ChannelModelBlock{}, &model.ChannelModelOperation{}, &model.ChannelModelIssueReview{}))
	model.DB = db
	t.Cleanup(func() {
		model.DB = previous
		sqlDB, err := db.DB()
		require.NoError(t, err)
		require.NoError(t, sqlDB.Close())
	})
	channel := &model.Channel{Name: "Primary", Type: 1, Key: "private-key", Status: 1, Models: "retired,current", Group: "vip"}
	require.NoError(t, db.Create(channel).Error)
	require.NoError(t, channel.UpdateAbilities(db))
	inventory, err := model.GetChannelModelInventory(context.Background())
	require.NoError(t, err)
	_, err = model.OfflineChannelModels(context.Background(), []string{"retired"}, inventory.Revision, model.ChannelModelOfflineOptions{BlockSync: true, ActorID: 5})
	require.NoError(t, err)
	require.NoError(t, db.First(channel, channel.Id).Error)
	return channel
}

func TestChannelModelMaintenanceApplyFiltersPreviouslyDetectedBlockedModels(t *testing.T) {
	channel := setupChannelMaintenanceController(t)
	settings := dto.ChannelOtherSettings{UpstreamModelUpdateLastDetectedModels: []string{"retired", "fresh"}}
	channel.SetOtherSettings(settings)
	require.NoError(t, model.DB.Model(channel).Update("settings", channel.OtherSettings).Error)
	added, removed, remaining, _, changed, err := applyChannelUpstreamModelUpdates(channel, []string{"retired", "fresh"}, nil, nil)
	require.NoError(t, err)
	assert.True(t, changed)
	assert.Equal(t, []string{"fresh"}, added)
	assert.Empty(t, removed)
	assert.Empty(t, remaining)
	assert.Equal(t, "current,fresh", channel.Models)
	var count int64
	require.NoError(t, model.DB.Model(&model.Ability{}).Where("model = ?", "retired").Count(&count).Error)
	assert.Zero(t, count)
}

func TestChannelModelMaintenanceAutoSyncFiltersUpstreamAndPreservesCurrentSettings(t *testing.T) {
	channel := setupChannelMaintenanceController(t)
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, "/v1/models", r.URL.Path)
		w.Header().Set("Content-Type", "application/json")
		_, err := w.Write([]byte(`{"data":[{"id":"current"},{"id":"retired"},{"id":"fresh"}]}`))
		assert.NoError(t, err)
	}))
	defer upstream.Close()
	channel.BaseURL = &upstream.URL
	settings := dto.ChannelOtherSettings{UpstreamModelUpdateAutoSyncEnabled: true, UpstreamModelUpdateCheckEnabled: true}
	channel.SetOtherSettings(settings)
	require.NoError(t, model.DB.Model(channel).Update("settings", channel.OtherSettings).Error)
	changed, added, err := checkAndPersistChannelUpstreamModelUpdates(channel, &settings, true, true)
	require.NoError(t, err)
	assert.True(t, changed)
	assert.Equal(t, 1, added)
	assert.Equal(t, "current,fresh", channel.Models)
	assert.Empty(t, settings.UpstreamModelUpdateLastDetectedModels)
	assert.True(t, settings.UpstreamModelUpdateAutoSyncEnabled)
}

func TestChannelModelMaintenanceAPIListsMetadataAndRejectsStaleRelease(t *testing.T) {
	setupChannelMaintenanceController(t)
	engine := gin.New()
	engine.GET("/blocks", GetChannelModelBlocks)
	engine.GET("/history", GetChannelModelHistory)
	engine.GET("/overview", GetChannelModelOverview)
	engine.POST("/release", ReleaseChannelModelBlock)
	engine.POST("/restore/:id", RestoreChannelModelOperation)
	for _, path := range []string{"/blocks", "/history", "/overview"} {
		w := httptest.NewRecorder()
		engine.ServeHTTP(w, httptest.NewRequest(http.MethodGet, path, nil))
		assert.Equal(t, http.StatusOK, w.Code)
		assert.Equal(t, "no-store", w.Header().Get("Cache-Control"))
		assert.NotContains(t, w.Body.String(), "private-key")
	}
	blocks, err := model.GetChannelModelBlocks(context.Background())
	require.NoError(t, err)
	require.Len(t, blocks, 1)
	body, err := common.Marshal(map[string]any{"id": blocks[0].ID, "operation_id": blocks[0].OperationID + 1})
	require.NoError(t, err)
	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodPost, "/release", strings.NewReader(string(body)))
	r.Header.Set("Content-Type", "application/json")
	engine.ServeHTTP(w, r)
	assert.Equal(t, http.StatusConflict, w.Code)
	assert.Contains(t, w.Body.String(), "CHANNEL_MODEL_INVENTORY_CHANGED")
	w = httptest.NewRecorder()
	engine.ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/restore/999", nil))
	assert.Equal(t, http.StatusNotFound, w.Code)
	w = httptest.NewRecorder()
	engine.ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/restore/invalid", nil))
	assert.Equal(t, http.StatusBadRequest, w.Code)
}
