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
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestChannelModelOfflineAPIRejectsInvalidAndStaleRequestsWithoutExposingKeys(t *testing.T) {
	previous := model.DB
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "channels.db")), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(&model.Channel{}, &model.Ability{}, &model.ChannelModelMaintenanceLock{}, &model.ChannelModelBlock{}, &model.ChannelModelOperation{}))
	model.DB = db
	t.Cleanup(func() {
		model.DB = previous
		connection, err := db.DB()
		require.NoError(t, err)
		require.NoError(t, connection.Close())
	})
	channel := model.Channel{Name: "Example", Key: "must-not-expose", Models: "gpt-old", Group: "default"}
	require.NoError(t, db.Create(&channel).Error)
	router := gin.New()
	router.GET("/inventory", GetChannelModelInventory)
	router.POST("/offline", OfflineChannelModels)
	response := httptest.NewRecorder()
	router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/inventory", nil))
	assert.Equal(t, http.StatusOK, response.Code)
	assert.Contains(t, response.Body.String(), "gpt-old")
	assert.NotContains(t, response.Body.String(), "must-not-expose")
	assert.NotContains(t, response.Body.String(), "\"key\"")
	assert.Equal(t, "no-store", response.Header().Get("Cache-Control"))
	inventory, err := model.GetChannelModelInventory(context.Background())
	require.NoError(t, err)
	stale, err := common.Marshal(map[string]any{"models": []string{"gpt-old"}, "revision": strings.Repeat("0", 64)})
	require.NoError(t, err)
	for _, test := range []struct {
		body   string
		status int
		code   string
	}{
		{`{"models":[]}`, http.StatusBadRequest, "CHANNEL_MODEL_SELECTION_INVALID"},
		{`{"models":`, http.StatusBadRequest, "CHANNEL_MODEL_SELECTION_INVALID"},
		{string(stale), http.StatusConflict, "CHANNEL_MODEL_INVENTORY_CHANGED"},
	} {
		response = httptest.NewRecorder()
		request := httptest.NewRequest(http.MethodPost, "/offline", strings.NewReader(test.body))
		request.Header.Set("Content-Type", "application/json")
		router.ServeHTTP(response, request)
		assert.Equal(t, test.status, response.Code)
		assert.Contains(t, response.Body.String(), test.code)
	}
	after, err := model.GetChannelModelInventory(context.Background())
	require.NoError(t, err)
	assert.Equal(t, inventory.Revision, after.Revision)
}
