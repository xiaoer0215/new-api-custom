package model

import (
	"context"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestChannelModelBatchRejectsCaseInsensitiveRoutingCollisionWithoutRemovingSource(t *testing.T) {
	setupChannelModelOfflineTest(t)
	var existing []Ability
	require.NoError(t, DB.Find(&existing).Error)
	require.NoError(t, DB.Migrator().DropTable(&Ability{}))
	require.NoError(t, DB.Exec("CREATE TABLE abilities (\"group\" TEXT, model TEXT COLLATE NOCASE, channel_id INTEGER, enabled BOOLEAN, priority INTEGER, weight INTEGER, tag TEXT, PRIMARY KEY (\"group\",model,channel_id))").Error)
	require.NoError(t, DB.Create(&existing).Error)
	require.NoError(t, DB.Create(&Ability{ChannelId: 3, Group: "vip", Model: "GPT-ALIAS", Enabled: true}).Error)
	request := ChannelModelBatchRequest{Mode: "move", Models: []string{"gpt-alias"}, SourceChannelIDs: []int{1}, TargetChannelIDs: []int{3}, AllowRouteLoss: true}
	preview, err := PreviewChannelModelBatch(context.Background(), request)
	require.NoError(t, err)
	request.Revision = preview.Revision
	_, err = ApplyChannelModelBatch(context.Background(), request)
	require.ErrorIs(t, err, ErrChannelModelRoutingConflict)
	var source Channel
	require.NoError(t, DB.First(&source, 1).Error)
	assert.Contains(t, source.Models, "gpt-alias")
}

func TestChannelModelOfflineKeepsDifferentCaseRoutesWithCaseInsensitiveCollation(t *testing.T) {
	setupChannelModelOfflineTest(t)
	var existing []Ability
	require.NoError(t, DB.Find(&existing).Error)
	require.NoError(t, DB.Migrator().DropTable(&Ability{}))
	require.NoError(t, DB.Exec("CREATE TABLE abilities (\"group\" TEXT, model TEXT COLLATE NOCASE, channel_id INTEGER, enabled BOOLEAN, priority INTEGER, weight INTEGER, tag TEXT, PRIMARY KEY (\"group\",model,channel_id))").Error)
	require.NoError(t, DB.Create(&existing).Error)
	channel := Channel{Id: 4, Name: "Case-sensitive published model", Models: "GPT-OLD", Status: 1, Group: "vip"}
	require.NoError(t, DB.Create(&channel).Error)
	require.NoError(t, channel.UpdateAbilities(DB))
	inventory, err := GetChannelModelInventory(context.Background())
	require.NoError(t, err)
	_, err = OfflineChannelModels(context.Background(), []string{"gpt-old"}, inventory.Revision)
	require.NoError(t, err)
	var remaining []Ability
	require.NoError(t, DB.Where("channel_id = ?", 4).Find(&remaining).Error)
	require.Len(t, remaining, 1)
	assert.Equal(t, "GPT-OLD", remaining[0].Model)
}

func TestChannelModelImpactPreviewIncludesRoutesTestModelsAndRetainedAliases(t *testing.T) {
	setupChannelModelOfflineTest(t)
	before, err := GetChannelModelInventory(context.Background())
	require.NoError(t, err)
	preview, err := PreviewChannelModelOffline(context.Background(), []string{"gpt-old"})
	require.NoError(t, err)
	assert.Len(t, preview.Changes, 2)
	assert.Equal(t, 1, preview.EnabledChannels)
	assert.Equal(t, 1, preview.DisabledChannels)
	assert.Equal(t, 1, preview.EmptyChannels)
	assert.Equal(t, 1, preview.ClearedTestModels)
	assert.Equal(t, 1, preview.StaleRoutingRows)
	require.Len(t, preview.RetainedAliases, 1)
	assert.Equal(t, "gpt-alias", preview.RetainedAliases[0].Alias)
	assert.Equal(t, []ChannelModelRouteImpact{{Model: "gpt-old", Group: "default", Before: 1}, {Model: "gpt-old", Group: "vip", Before: 2}}, preview.Routes)
	after, err := GetChannelModelInventory(context.Background())
	require.NoError(t, err)
	assert.Equal(t, before.Revision, after.Revision)
	raw, err := common.Marshal(preview)
	require.NoError(t, err)
	assert.NotContains(t, string(raw), "private-api-key")
}

func TestChannelModelImpactRejectsRoutingChangesSincePreview(t *testing.T) {
	setupChannelModelOfflineTest(t)
	ctx := context.Background()
	inventory, err := GetChannelModelInventory(ctx)
	require.NoError(t, err)
	preview, err := PreviewChannelModelOffline(ctx, []string{"gpt-old"})
	require.NoError(t, err)
	require.NoError(t, DB.Model(&Ability{}).Where("channel_id = ? AND model = ?", 1, "gpt-old").Update("enabled", false).Error)
	_, err = OfflineChannelModels(ctx, []string{"gpt-old"}, inventory.Revision, ChannelModelOfflineOptions{BlockSync: true, ImpactRevision: preview.Revision})
	assert.ErrorIs(t, err, ErrChannelModelInventoryChanged)
	var channel Channel
	require.NoError(t, DB.First(&channel, 1).Error)
	assert.Contains(t, channel.Models, "gpt-old,")
}

func TestChannelModelBatchAddRestoresToSelectedTargetAndKeepsSyncBlock(t *testing.T) {
	setupChannelModelOfflineTest(t)
	ctx := context.Background()
	inventory, err := GetChannelModelInventory(ctx)
	require.NoError(t, err)
	_, err = OfflineChannelModels(ctx, []string{"gpt-old"}, inventory.Revision)
	require.NoError(t, err)
	request := ChannelModelBatchRequest{Mode: "add", Models: []string{"gpt-old"}, TargetChannelIDs: []int{3}}
	preview, err := PreviewChannelModelBatch(ctx, request)
	require.NoError(t, err)
	assert.Equal(t, []string{"gpt-old"}, preview.BlockedModels)
	request.Revision = preview.Revision
	result, err := ApplyChannelModelBatch(ctx, request)
	require.NoError(t, err)
	assert.Equal(t, 1, result.AddedEntries)
	var target Channel
	require.NoError(t, DB.First(&target, 3).Error)
	assert.Equal(t, "claude,gpt-old", target.Models)
	assert.Equal(t, "other-key", target.Key)
	blocks, err := GetChannelModelBlocks(ctx)
	require.NoError(t, err)
	assert.Len(t, blocks, 1)
	request.ReleaseBlocks = true
	preview, err = PreviewChannelModelBatch(ctx, request)
	require.NoError(t, err)
	request.Revision = preview.Revision
	_, err = ApplyChannelModelBatch(ctx, request)
	require.NoError(t, err)
	blocks, err = GetChannelModelBlocks(ctx)
	require.NoError(t, err)
	assert.Empty(t, blocks)
}

func TestChannelModelBatchMoveCopiesMappingRequiresRouteLossConsentAndPreservesOtherModels(t *testing.T) {
	setupChannelModelOfflineTest(t)
	ctx := context.Background()
	request := ChannelModelBatchRequest{Mode: "move", Models: []string{"gpt-alias"}, SourceChannelIDs: []int{1}, TargetChannelIDs: []int{3}}
	preview, err := PreviewChannelModelBatch(ctx, request)
	require.NoError(t, err)
	assert.Empty(t, preview.Conflicts)
	require.Len(t, preview.Changes, 2)
	assert.Equal(t, "gpt-old", preview.Changes[1].MappingAdds["gpt-alias"])
	request.Revision = preview.Revision
	_, err = ApplyChannelModelBatch(ctx, request)
	assert.ErrorIs(t, err, ErrChannelModelRouteLoss)
	var target Channel
	require.NoError(t, DB.First(&target, 3).Error)
	assert.Equal(t, "claude", target.Models)
	request.AllowRouteLoss = true
	result, err := ApplyChannelModelBatch(ctx, request)
	require.NoError(t, err)
	assert.Equal(t, 1, result.AddedEntries)
	assert.Equal(t, 1, result.RemovedEntries)
	var source Channel
	require.NoError(t, DB.First(&source, 1).Error)
	assert.Equal(t, "gpt-old,gpt-old-plus", source.Models)
	assert.Equal(t, "private-api-key", source.Key)
	target = Channel{}
	require.NoError(t, DB.First(&target, 3).Error)
	require.NotNil(t, target.ModelMapping)
	assert.Contains(t, *target.ModelMapping, `"gpt-alias":"gpt-old"`)
	var count int64
	require.NoError(t, DB.Model(&Ability{}).Where("model = ? AND enabled = ?", "gpt-old-plus", true).Count(&count).Error)
	assert.Zero(t, count)
}

func TestChannelModelBatchBlocksConflictingMappingsAndStaleTargets(t *testing.T) {
	setupChannelModelOfflineTest(t)
	ctx := context.Background()
	require.NoError(t, DB.Model(&Channel{}).Where("id = ?", 3).Update("model_mapping", `{"gpt-alias":"other-upstream"}`).Error)
	request := ChannelModelBatchRequest{Mode: "move", Models: []string{"gpt-alias"}, SourceChannelIDs: []int{1}, TargetChannelIDs: []int{3}, AllowRouteLoss: true}
	preview, err := PreviewChannelModelBatch(ctx, request)
	require.NoError(t, err)
	require.NotEmpty(t, preview.Conflicts)
	request.Revision = preview.Revision
	_, err = ApplyChannelModelBatch(ctx, request)
	assert.ErrorIs(t, err, ErrChannelModelBatchConflict)
	request = ChannelModelBatchRequest{Mode: "add", Models: []string{"fresh"}, TargetChannelIDs: []int{3}}
	preview, err = PreviewChannelModelBatch(ctx, request)
	require.NoError(t, err)
	request.Revision = preview.Revision
	require.NoError(t, DB.Model(&Channel{}).Where("id = ?", 3).Update("status", 2).Error)
	_, err = ApplyChannelModelBatch(ctx, request)
	assert.ErrorIs(t, err, ErrChannelModelInventoryChanged)
}

func TestChannelModelBatchMoveAcceptsNullTargetMapping(t *testing.T) {
	setupChannelModelOfflineTest(t)
	require.NoError(t, DB.Model(&Channel{}).Where("id = ?", 3).Update("model_mapping", "null").Error)
	request := ChannelModelBatchRequest{Mode: "move", Models: []string{"gpt-alias"}, SourceChannelIDs: []int{1}, TargetChannelIDs: []int{3}, AllowRouteLoss: true}
	preview, err := PreviewChannelModelBatch(context.Background(), request)
	require.NoError(t, err)
	assert.Empty(t, preview.Conflicts)
	request.Revision = preview.Revision
	_, err = ApplyChannelModelBatch(context.Background(), request)
	require.NoError(t, err)
	var target Channel
	require.NoError(t, DB.First(&target, 3).Error)
	require.NotNil(t, target.ModelMapping)
	assert.Contains(t, *target.ModelMapping, `"gpt-alias":"gpt-old"`)
}

func TestChannelModelBatchMoveRejectsDifferentTerminalMapping(t *testing.T) {
	for _, targetMapping := range []string{`{"gpt-old":"different-upstream"}`, `{"gpt-alias":"gpt-old","gpt-old":"different-upstream"}`} {
		t.Run(targetMapping, func(t *testing.T) {
			setupChannelModelOfflineTest(t)
			require.NoError(t, DB.Model(&Channel{}).Where("id = ?", 3).Update("model_mapping", targetMapping).Error)
			request := ChannelModelBatchRequest{Mode: "move", Models: []string{"gpt-alias"}, SourceChannelIDs: []int{1}, TargetChannelIDs: []int{3}, AllowRouteLoss: true}
			preview, err := PreviewChannelModelBatch(context.Background(), request)
			require.NoError(t, err)
			require.NotEmpty(t, preview.Conflicts)
			request.Revision = preview.Revision
			_, err = ApplyChannelModelBatch(context.Background(), request)
			assert.ErrorIs(t, err, ErrChannelModelBatchConflict)
		})
	}
}

func TestChannelModelBatchMoveDoesNotChangeUnselectedTargetAliases(t *testing.T) {
	setupChannelModelOfflineTest(t)
	require.NoError(t, DB.Model(&Channel{}).Where("id = ?", 3).Update("model_mapping", `{"claude":"gpt-alias"}`).Error)
	request := ChannelModelBatchRequest{Mode: "move", Models: []string{"gpt-alias"}, SourceChannelIDs: []int{1}, TargetChannelIDs: []int{3}, AllowRouteLoss: true}
	preview, err := PreviewChannelModelBatch(context.Background(), request)
	require.NoError(t, err)
	require.NotEmpty(t, preview.Conflicts)
	request.Revision = preview.Revision
	_, err = ApplyChannelModelBatch(context.Background(), request)
	assert.ErrorIs(t, err, ErrChannelModelBatchConflict)
}

func TestChannelModelBatchRollsBackTargetsIfRoutingInsertFails(t *testing.T) {
	setupChannelModelOfflineTest(t)
	ctx := context.Background()
	request := ChannelModelBatchRequest{Mode: "move", Models: []string{"gpt-alias"}, SourceChannelIDs: []int{1}, TargetChannelIDs: []int{3}, AllowRouteLoss: true}
	preview, err := PreviewChannelModelBatch(ctx, request)
	require.NoError(t, err)
	request.Revision = preview.Revision
	require.NoError(t, DB.Exec("CREATE TRIGGER reject_target_abilities BEFORE INSERT ON abilities WHEN NEW.channel_id=3 BEGIN SELECT RAISE(ABORT,'routing rejected'); END").Error)
	_, err = ApplyChannelModelBatch(ctx, request)
	require.Error(t, err)
	var channels []Channel
	require.NoError(t, DB.Order("id").Find(&channels).Error)
	assert.Equal(t, "gpt-old,gpt-old-plus,gpt-alias", channels[0].Models)
	assert.Equal(t, "claude", channels[2].Models)
	assert.Nil(t, channels[2].ModelMapping)
}

func TestChannelModelBatchRepairsMissingRoutingWithoutEnablingDisabledAbilities(t *testing.T) {
	setupChannelModelOfflineTest(t)
	ctx := context.Background()
	require.NoError(t, DB.Where("channel_id = ? AND model = ?", 3, "claude").Delete(&Ability{}).Error)
	request := ChannelModelBatchRequest{Mode: "add", Models: []string{"claude"}, TargetChannelIDs: []int{3}}
	preview, err := PreviewChannelModelBatch(ctx, request)
	require.NoError(t, err)
	assert.Zero(t, preview.AddedEntries)
	assert.Equal(t, 1, preview.RoutingAdded)
	request.Revision = preview.Revision
	_, err = ApplyChannelModelBatch(ctx, request)
	require.NoError(t, err)
	request = ChannelModelBatchRequest{Mode: "add", Models: []string{"gpt-old-plus"}, TargetChannelIDs: []int{1}}
	preview, err = PreviewChannelModelBatch(ctx, request)
	require.NoError(t, err)
	assert.Zero(t, preview.RoutingAdded)
	request.Revision = preview.Revision
	_, err = ApplyChannelModelBatch(ctx, request)
	assert.ErrorIs(t, err, ErrChannelModelBatchNoChange)
}

func TestChannelModelBatchCanTargetOnlyExplicitGroupsForMultiGroupChannels(t *testing.T) {
	setupChannelModelOfflineTest(t)
	request := ChannelModelBatchRequest{Mode: "add", Models: []string{"new-model"}, TargetChannelIDs: []int{1}, TargetGroups: map[int][]string{1: {"vip"}}}
	preview, err := PreviewChannelModelBatch(context.Background(), request)
	require.NoError(t, err)
	require.Len(t, preview.Changes, 1)
	assert.Equal(t, []string{"vip"}, preview.Changes[0].Groups)
	request.Revision = preview.Revision
	_, err = ApplyChannelModelBatch(context.Background(), request)
	require.NoError(t, err)
	var count int64
	require.NoError(t, DB.Model(&Ability{}).Where("channel_id = ? AND model = ?", 1, "new-model").Count(&count).Error)
	assert.EqualValues(t, 1, count)
	require.NoError(t, DB.Model(&Ability{}).Where("channel_id = ? AND model = ? AND \"group\" = ?", 1, "new-model", "default").Count(&count).Error)
	assert.Zero(t, count)
}

func TestChannelModelQueueSupportsIgnoreReopenAndAutomaticResolution(t *testing.T) {
	setupChannelModelOfflineTest(t)
	ctx := context.Background()
	require.NoError(t, DB.AutoMigrate(&ChannelModelIssueReview{}))
	queue, err := GetChannelModelQueue(ctx)
	require.NoError(t, err)
	id := ""
	for _, item := range queue.Items {
		if item.Kind == "no_route" && item.Model == "gpt-old-plus" && item.Group == "vip" {
			id = item.ID
		}
	}
	require.NotEmpty(t, id)
	count, err := ReviewChannelModelIssues(ctx, []string{id}, "ignored", "intentionally disabled", 9)
	require.NoError(t, err)
	assert.Equal(t, 1, count)
	queue, err = GetChannelModelQueue(ctx)
	require.NoError(t, err)
	assert.Equal(t, 1, queue.Ignored)
	_, err = ReviewChannelModelIssues(ctx, []string{id}, "pending", "review again", 9)
	require.NoError(t, err)
	queue, err = GetChannelModelQueue(ctx)
	require.NoError(t, err)
	assert.Zero(t, queue.Ignored)
	require.NoError(t, DB.Model(&Ability{}).Where("channel_id = ? AND model = ?", 1, "gpt-old-plus").Update("enabled", true).Error)
	queue, err = GetChannelModelQueue(ctx)
	require.NoError(t, err)
	for _, item := range queue.Items {
		assert.NotEqual(t, id, item.ID)
	}
	_, err = ReviewChannelModelIssues(ctx, []string{id}, "ignored", "", 9)
	assert.ErrorIs(t, err, ErrChannelModelInventoryChanged)
}
