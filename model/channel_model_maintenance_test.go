package model

import (
	"context"
	"fmt"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestChannelModelMaintenanceBlocksSyncAndRejectsStaleWriter(t *testing.T) {
	setupChannelModelOfflineTest(t)
	ctx := context.Background()
	var stale Channel
	require.NoError(t, DB.First(&stale, 1).Error)
	inventory, err := GetChannelModelInventory(ctx)
	require.NoError(t, err)
	result, err := OfflineChannelModels(ctx, []string{"gpt-old"}, inventory.Revision, ChannelModelOfflineOptions{BlockSync: true, ActorID: 8})
	require.NoError(t, err)
	history, err := GetChannelModelHistory(ctx, 1, 20)
	require.NoError(t, err)
	require.Len(t, history.Items, 1)
	assert.Equal(t, result.OperationID, history.Items[0].ID)
	assert.Equal(t, 8, history.Items[0].ActorID)
	filtered, err := FilterSyncChannelModels(ctx, []string{"gpt-old", "gpt-old-plus"})
	require.NoError(t, err)
	assert.Equal(t, []string{"gpt-old-plus"}, filtered)
	expected := stale.Models
	stale.Models += ",new"
	_, err = PersistChannelModelSync(&stale, expected, nil)
	assert.ErrorIs(t, err, ErrChannelModelInventoryChanged)
	var fresh Channel
	require.NoError(t, DB.First(&fresh, 1).Error)
	expected = fresh.Models
	fresh.Models += ",gpt-old,new"
	changed, err := PersistChannelModelSync(&fresh, expected, nil)
	require.NoError(t, err)
	assert.True(t, changed)
	assert.Equal(t, "gpt-old-plus,gpt-alias,new", fresh.Models)
	var count int64
	require.NoError(t, DB.Model(&Ability{}).Where("model = ?", "gpt-old").Count(&count).Error)
	assert.Zero(t, count)
	require.NoError(t, DB.Model(&Ability{}).Where("model = ? AND enabled = ?", "gpt-old-plus", true).Count(&count).Error)
	assert.Zero(t, count)
	require.NoError(t, DB.Model(&Ability{}).Where("model = ?", "new").Count(&count).Error)
	assert.EqualValues(t, 2, count)
}

func TestChannelModelHistoryCanBePermanentlyBlockedWithoutRestoringIt(t *testing.T) {
	setupChannelModelOfflineTest(t)
	ctx := context.Background()
	inventory, err := GetChannelModelInventory(ctx)
	require.NoError(t, err)
	operation, err := OfflineChannelModels(ctx, []string{"gpt-old"}, inventory.Revision, ChannelModelOfflineOptions{BlockSync: false, ActorID: 5})
	require.NoError(t, err)

	err = PermanentlyBlockChannelModelOperation(ctx, operation.OperationID, 9)
	require.NoError(t, err)
	err = PermanentlyBlockChannelModelOperation(ctx, operation.OperationID, 9)
	require.NoError(t, err)
	allowed, err := FilterSyncChannelModels(ctx, []string{"gpt-old", "gpt-old-plus"})
	require.NoError(t, err)
	assert.Equal(t, []string{"gpt-old-plus"}, allowed)
	blocks, err := GetChannelModelBlocks(ctx)
	require.NoError(t, err)
	require.Len(t, blocks, 1)
	assert.Equal(t, operation.OperationID, blocks[0].OperationID)
	assert.Equal(t, 9, blocks[0].ActorID)
	var history ChannelModelOperation
	require.NoError(t, DB.First(&history, operation.OperationID).Error)
	assert.True(t, history.BlockSync)
	var channel Channel
	require.NoError(t, DB.First(&channel, 1).Error)
	assert.Equal(t, "gpt-old-plus,gpt-alias", channel.Models)
}

func TestChannelModelMaintenanceRestorePreservesLaterEditsAndDisabledRouting(t *testing.T) {
	setupChannelModelOfflineTest(t)
	ctx := context.Background()
	require.NoError(t, DB.Model(&Ability{}).Where("channel_id = ? AND model = ?", 1, "gpt-old").Update("enabled", false).Error)
	inventory, err := GetChannelModelInventory(ctx)
	require.NoError(t, err)
	operation, err := OfflineChannelModels(ctx, []string{"gpt-old"}, inventory.Revision)
	require.NoError(t, err)
	require.NoError(t, DB.Model(&Channel{}).Where("id = ?", 1).Updates(map[string]any{"models": "gpt-old-plus,gpt-alias,new", "group": "vip,team", "key": "changed-secret"}).Error)
	restored, err := RestoreChannelModelOperation(ctx, operation.OperationID, 9)
	require.NoError(t, err)
	assert.Equal(t, 2, restored.RestoredModels)
	var channel Channel
	require.NoError(t, DB.First(&channel, 1).Error)
	assert.Equal(t, "gpt-old-plus,gpt-alias,new,gpt-old", channel.Models)
	assert.Equal(t, "changed-secret", channel.Key)
	assert.Equal(t, "vip,team", channel.Group)
	assert.Empty(t, *channel.TestModel)
	var ability Ability
	require.NoError(t, DB.Where(Ability{ChannelId: 1, Model: "gpt-old", Group: "vip"}).First(&ability).Error)
	assert.False(t, ability.Enabled)
	ability = Ability{}
	require.NoError(t, DB.Where(Ability{ChannelId: 1, Model: "gpt-old", Group: "team"}).First(&ability).Error)
	assert.True(t, ability.Enabled)
	require.NoError(t, DB.Where("channel_id = ? AND model = ?", 2, "gpt-old").First(&Ability{}).Error)
	blocks, err := GetChannelModelBlocks(ctx)
	require.NoError(t, err)
	assert.Empty(t, blocks)
	_, err = RestoreChannelModelOperation(ctx, operation.OperationID, 9)
	assert.ErrorIs(t, err, ErrChannelModelOperationRestored)
}

func TestChannelModelMaintenanceReleaseDoesNotRestoreAndRejectsNewerOperation(t *testing.T) {
	setupChannelModelOfflineTest(t)
	ctx := context.Background()
	inventory, err := GetChannelModelInventory(ctx)
	require.NoError(t, err)
	first, err := OfflineChannelModels(ctx, []string{"gpt-old"}, inventory.Revision)
	require.NoError(t, err)
	require.NoError(t, DB.Model(&Channel{}).Where("id = ?", 1).Update("models", "gpt-old,new").Error)
	inventory, err = GetChannelModelInventory(ctx)
	require.NoError(t, err)
	second, err := OfflineChannelModels(ctx, []string{"gpt-old"}, inventory.Revision)
	require.NoError(t, err)
	_, err = RestoreChannelModelOperation(ctx, first.OperationID, 1)
	assert.ErrorIs(t, err, ErrChannelModelRestoreBlocked)
	blocks, err := GetChannelModelBlocks(ctx)
	require.NoError(t, err)
	require.Len(t, blocks, 1)
	assert.ErrorIs(t, ReleaseChannelModelBlock(ctx, blocks[0].ID, first.OperationID), ErrChannelModelInventoryChanged)
	require.NoError(t, ReleaseChannelModelBlock(ctx, blocks[0].ID, second.OperationID))
	var channel Channel
	require.NoError(t, DB.First(&channel, 1).Error)
	assert.Equal(t, "new", channel.Models)
	allowed, err := FilterSyncChannelModels(ctx, []string{"gpt-old"})
	require.NoError(t, err)
	assert.Equal(t, []string{"gpt-old"}, allowed)
}

func TestChannelModelMaintenanceUnblockedHistorySkipsDeletedOrReplacedChannels(t *testing.T) {
	setupChannelModelOfflineTest(t)
	ctx := context.Background()
	inventory, err := GetChannelModelInventory(ctx)
	require.NoError(t, err)
	operation, err := OfflineChannelModels(ctx, []string{"gpt-old"}, inventory.Revision, ChannelModelOfflineOptions{BlockSync: false})
	require.NoError(t, err)
	blocks, err := GetChannelModelBlocks(ctx)
	require.NoError(t, err)
	assert.Empty(t, blocks)
	require.NoError(t, DB.Delete(&Channel{}, 1).Error)
	require.NoError(t, DB.Model(&Channel{}).Where("id = ?", 2).Update("created_time", 123).Error)
	result, err := RestoreChannelModelOperation(ctx, operation.OperationID, 1)
	require.NoError(t, err)
	assert.Equal(t, []int{1, 2}, result.SkippedChannelIDs)
	assert.Zero(t, result.RestoredModels)
}

func TestChannelModelMaintenanceRollsBackHistoryAndBlocksOnWriteFailure(t *testing.T) {
	setupChannelModelOfflineTest(t)
	inventory, err := GetChannelModelInventory(context.Background())
	require.NoError(t, err)
	require.NoError(t, DB.Migrator().DropTable(&ChannelModelBlock{}))
	_, err = OfflineChannelModels(context.Background(), []string{"gpt-old"}, inventory.Revision)
	require.Error(t, err)
	after, err := GetChannelModelInventory(context.Background())
	require.NoError(t, err)
	assert.Equal(t, inventory.Revision, after.Revision)
	var count int64
	require.NoError(t, DB.Model(&ChannelModelOperation{}).Count(&count).Error)
	assert.Zero(t, count)
}

func TestChannelModelOverviewChecksRoutesMappingAndFreePricing(t *testing.T) {
	setupChannelModelOfflineTest(t)
	previousPrice := ratio_setting.ModelPrice2JSONString()
	t.Cleanup(func() { require.NoError(t, ratio_setting.UpdateModelPriceByJSONString(previousPrice)) })
	require.NoError(t, ratio_setting.UpdateModelPriceByJSONString(`{"gpt-old":0}`))
	mapping := `{"alias":"upstream-only","self":"self","a":"b","b":"a","empty":""}`
	require.NoError(t, DB.Model(&Channel{}).Where("id = ?", 1).Update("model_mapping", mapping).Error)
	require.NoError(t, DB.Model(&Channel{}).Where("id = ?", 2).Update("models", "").Error)
	require.NoError(t, DB.Model(&Channel{}).Where("id = ?", 3).Update("models", "claude,gpt-6-astra").Error)
	brokenMapping := "{broken"
	plugin := Channel{Name: "Plugin", Key: "plugin-private", Type: constant.ChannelTypeTaskPlugin, Models: "maintenance-plugin-check", Group: " ", ModelMapping: &brokenMapping}
	require.NoError(t, DB.Create(&plugin).Error)
	result, err := GetChannelModelOverview(context.Background())
	require.NoError(t, err)
	assert.Equal(t, 4, result.Channels)
	found := map[string]bool{}
	for _, issue := range result.Issues {
		found[issue.Kind+":"+issue.Model] = true
		if issue.Kind == "missing_pricing" {
			assert.NotEqual(t, "gpt-old", issue.Model)
			assert.NotEqual(t, "gpt-6-astra", issue.Model)
		}
		if issue.Kind == "mapping_cycle" {
			assert.NotEqual(t, "self", issue.Model)
			assert.NotEqual(t, "alias", issue.Model)
		}
	}
	assert.True(t, found["empty_channel:"])
	assert.True(t, found["no_route:gpt-old-plus"])
	assert.True(t, found["mapping_cycle:a"])
	assert.True(t, found["empty_mapping_target:empty"])
	assert.True(t, found["missing_group:"])
	assert.True(t, found["invalid_mapping:"])
	assert.True(t, found["plugin_pricing_review:maintenance-plugin-check"])
	raw, err := common.Marshal(result)
	require.NoError(t, err)
	assert.NotContains(t, string(raw), "private-api-key")
}

func TestChannelModelMaintenanceLargeSnapshotCanBeReadAndRestored(t *testing.T) {
	setupChannelModelOfflineTest(t)
	ctx := context.Background()
	names := make([]string, 200)
	for i := range names {
		names[i] = fmt.Sprintf("batch-%03d-%s", i, strings.Repeat("x", 100))
	}
	require.NoError(t, DB.Model(&Channel{}).Where("id = ?", 1).Update("models", strings.Join(names, ",")).Error)
	var channel Channel
	require.NoError(t, DB.First(&channel, 1).Error)
	require.NoError(t, channel.UpdateAbilities(DB))
	inventory, err := GetChannelModelInventory(ctx)
	require.NoError(t, err)
	operation, err := OfflineChannelModels(ctx, names, inventory.Revision)
	require.NoError(t, err)
	var saved ChannelModelOperation
	require.NoError(t, DB.First(&saved, operation.OperationID).Error)
	assert.Greater(t, len(saved.Payload), 65535)
	assert.NotContains(t, string(saved.Payload), "private-api-key")
	history, err := GetChannelModelHistory(ctx, 1, 20)
	require.NoError(t, err)
	require.Len(t, history.Items, 1)
	assert.Len(t, history.Items[0].Models, 200)
	restored, err := RestoreChannelModelOperation(ctx, operation.OperationID, 1)
	require.NoError(t, err)
	assert.Equal(t, 200, restored.RestoredModels)
}

func TestChannelModelMaintenanceSyncKeepsModelsExplicitlyAddedByAdministrator(t *testing.T) {
	setupChannelModelOfflineTest(t)
	ctx := context.Background()
	inventory, err := GetChannelModelInventory(ctx)
	require.NoError(t, err)
	_, err = OfflineChannelModels(ctx, []string{"gpt-old"}, inventory.Revision)
	require.NoError(t, err)
	require.NoError(t, DB.Model(&Channel{}).Where("id = ?", 1).Update("models", "gpt-old,manual").Error)
	var channel Channel
	require.NoError(t, DB.First(&channel, 1).Error)
	expected := channel.Models
	channel.Models += ",fresh"
	_, err = PersistChannelModelSync(&channel, expected, nil)
	require.NoError(t, err)
	assert.Equal(t, "gpt-old,manual,fresh", channel.Models)
}
