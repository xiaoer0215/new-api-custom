package model

import (
	"context"
	"path/filepath"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func setupChannelModelOfflineTest(t *testing.T) {
	t.Helper()
	previousDB := DB
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "channels.db")), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(&Channel{}, &Ability{}, &ChannelModelMaintenanceLock{}, &ChannelModelBlock{}, &ChannelModelOperation{}))
	DB = db
	t.Cleanup(func() {
		DB = previousDB
		connection, err := db.DB()
		require.NoError(t, err)
		require.NoError(t, connection.Close())
	})
	testModel, mapping := "gpt-old", `{"gpt-alias":"gpt-old"}`
	channels := []Channel{
		{Id: 1, Name: "Primary", Key: "private-api-key", Status: 1, Models: "gpt-old,gpt-old-plus,gpt-alias", Group: "default,vip", TestModel: &testModel, ModelMapping: &mapping},
		{Id: 2, Name: "Disabled", Key: "private-backup-key", Status: 2, Models: "gpt-old", Group: "default"},
		{Id: 3, Name: "Unrelated", Key: "other-key", Status: 1, Models: "claude", Group: "vip"},
	}
	for i := range channels {
		require.NoError(t, db.Create(&channels[i]).Error)
		require.NoError(t, channels[i].UpdateAbilities(db))
	}
	// A manually disabled remaining model must not be re-enabled by a rebuild.
	require.NoError(t, db.Model(&Ability{}).Where("model = ?", "gpt-old-plus").Update("enabled", false).Error)
	require.NoError(t, db.Create(&Ability{ChannelId: 3, Group: "vip", Model: "gpt-old", Enabled: true}).Error)
}

func TestChannelModelOfflineRemovesExactNamesAcrossDisabledChannelsAndGroups(t *testing.T) {
	setupChannelModelOfflineTest(t)
	inventory, err := GetChannelModelInventory(context.Background())
	require.NoError(t, err)
	require.Len(t, inventory.Channels, 3)
	raw, err := common.Marshal(inventory)
	require.NoError(t, err)
	assert.NotContains(t, string(raw), "private-api-key")
	assert.NotContains(t, string(raw), "model_mapping")
	result, err := OfflineChannelModels(context.Background(), []string{"gpt-old", "gpt-old"}, inventory.Revision)
	require.NoError(t, err)
	assert.Equal(t, []int{1, 2}, result.ChannelIDs)
	assert.Equal(t, 1, result.RemovedCount)
	assert.Equal(t, 1, result.EmptyChannels)
	var channels []Channel
	require.NoError(t, DB.Order("id").Find(&channels).Error)
	assert.Equal(t, "gpt-old-plus,gpt-alias", channels[0].Models)
	assert.Equal(t, "", *channels[0].TestModel)
	assert.Equal(t, `{"gpt-alias":"gpt-old"}`, *channels[0].ModelMapping)
	assert.Equal(t, "private-api-key", channels[0].Key)
	assert.Empty(t, channels[1].Models)
	assert.Equal(t, 2, channels[1].Status)
	assert.Equal(t, "claude", channels[2].Models)
	var count int64
	require.NoError(t, DB.Model(&Ability{}).Where("model = ?", "gpt-old").Count(&count).Error)
	assert.Zero(t, count)
	require.NoError(t, DB.Model(&Ability{}).Where("model = ? AND enabled = ?", "gpt-old-plus", true).Count(&count).Error)
	assert.Zero(t, count)
	require.NoError(t, DB.Model(&Ability{}).Where("model = ?", "gpt-alias").Count(&count).Error)
	assert.EqualValues(t, 2, count)
}

func TestChannelModelInventoryIncludesRoutingPriorityForPublishEligibility(t *testing.T) {
	setupChannelModelOfflineTest(t)
	require.NoError(t, DB.Model(&Channel{}).Where("id = ?", 1).Update("priority", -1).Error)

	inventory, err := GetChannelModelInventory(context.Background())
	require.NoError(t, err)
	require.Len(t, inventory.Channels, 3)
	assert.Equal(t, -1, inventory.Channels[0].Priority)
}

func TestChannelModelOfflineRejectsStalePreviewWithoutChangingAnyChannels(t *testing.T) {
	setupChannelModelOfflineTest(t)
	inventory, err := GetChannelModelInventory(context.Background())
	require.NoError(t, err)
	require.NoError(t, DB.Model(&Channel{}).Where("id = ?", 3).Update("models", "claude,gpt-old").Error)
	_, err = OfflineChannelModels(context.Background(), []string{"gpt-old"}, inventory.Revision)
	assert.ErrorIs(t, err, ErrChannelModelInventoryChanged)
	var channel Channel
	require.NoError(t, DB.First(&channel, 1).Error)
	assert.Contains(t, channel.Models, "gpt-old,")
}

func TestChannelModelOfflineRollsBackWhenSelectionContainsUnknownModel(t *testing.T) {
	setupChannelModelOfflineTest(t)
	inventory, err := GetChannelModelInventory(context.Background())
	require.NoError(t, err)
	_, err = OfflineChannelModels(context.Background(), []string{"gpt-old", "not-listed"}, inventory.Revision)
	assert.ErrorIs(t, err, ErrChannelModelSelectionInvalid)
	after, err := GetChannelModelInventory(context.Background())
	require.NoError(t, err)
	assert.Equal(t, inventory.Revision, after.Revision)
	var count int64
	require.NoError(t, DB.Model(&Ability{}).Where("model = ?", "gpt-old").Count(&count).Error)
	assert.EqualValues(t, 4, count)
}

func TestChannelModelOfflineRollsBackWhenRoutingUpdateFails(t *testing.T) {
	setupChannelModelOfflineTest(t)
	inventory, err := GetChannelModelInventory(context.Background())
	require.NoError(t, err)
	require.NoError(t, DB.Migrator().DropTable(&Ability{}))
	_, err = OfflineChannelModels(context.Background(), []string{"gpt-old"}, inventory.Revision)
	require.Error(t, err)
	after, err := GetChannelModelInventory(context.Background())
	require.NoError(t, err)
	assert.Equal(t, inventory.Revision, after.Revision)
}
