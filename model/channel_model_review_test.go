package model

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func setupChannelModelReviewTest(t *testing.T) {
	setupChannelModelOfflineTest(t)
	require.NoError(t, DB.AutoMigrate(&ChannelModelReview{}))
}

func TestChannelModelReviewOfflineSurvivesRebuildAndChannelEnable(t *testing.T) {
	setupChannelModelReviewTest(t)
	ctx := context.Background()
	pairs := []ChannelModelReviewPair{{ChannelID: 1, Model: "gpt-old"}}
	require.NoError(t, ApplyChannelModelReview(ctx, pairs, "offline", 1))
	var channel Channel
	require.NoError(t, DB.First(&channel, 1).Error)
	assert.Contains(t, channel.Models, "gpt-old")
	require.NoError(t, channel.UpdateAbilities(nil))
	require.NoError(t, UpdateAbilityStatus(1, true))
	var count int64
	require.NoError(t, DB.Model(&Ability{}).Where("channel_id = ? AND model = ? AND enabled = ?", 1, "gpt-old", true).Count(&count).Error)
	assert.Zero(t, count)
	require.NoError(t, ApplyChannelModelReview(ctx, pairs, "restore", 1))
	require.NoError(t, DB.Model(&Ability{}).Where("channel_id = ? AND model = ? AND enabled = ?", 1, "gpt-old", true).Count(&count).Error)
	assert.EqualValues(t, 2, count)
	var other Ability
	require.NoError(t, DB.Where("channel_id = ? AND model = ?", 2, "gpt-old").First(&other).Error)
	assert.False(t, other.Enabled)
}

func TestChannelModelReviewDeleteBlocksSyncAndRequiresFreshUpstreamVerification(t *testing.T) {
	setupChannelModelReviewTest(t)
	ctx := context.Background()
	require.NoError(t, ApplyChannelModelReview(ctx, []ChannelModelReviewPair{{ChannelID: 1, Model: "gpt-old"}}, "delete", 1))
	var channel Channel
	require.NoError(t, DB.First(&channel, 1).Error)
	expected := channel.Models
	channel.Models += ",gpt-old,new"
	_, err := PersistChannelModelSync(&channel, expected, nil)
	require.NoError(t, err)
	assert.Equal(t, "gpt-old-plus,gpt-alias,new", channel.Models)
	channel.Models += ",gpt-old"
	err = channel.Update()
	require.ErrorContains(t, err, "must be fetched from upstream")
	var actual Channel
	require.NoError(t, DB.First(&actual, 1).Error)
	assert.Equal(t, "gpt-old-plus,gpt-alias,new", actual.Models)
	started := time.Now().Add(time.Minute).UnixMilli()
	require.NoError(t, RecordChannelModelReviewFetch(ctx, &actual, []string{"gpt-old"}, started))
	err = channel.Update()
	require.Error(t, err, "fetch alone must not unlock deletion")
	// Explicit timestamps avoid timing-dependent sleeps in the receipt boundary test.
	require.NoError(t, DB.Model(&ChannelModelReview{}).Where("channel_id = ?", 1).Update("fetched_at", time.Now().UnixMilli()-100).Error)
	require.NoError(t, RecordChannelModelReviewProbe(ctx, &actual, "gpt-old", started, true))
	require.NoError(t, channel.Update())
	var count int64
	require.NoError(t, DB.Model(&Ability{}).Where("channel_id = ? AND model = ? AND enabled = ?", 1, "gpt-old", true).Count(&count).Error)
	assert.EqualValues(t, 2, count)
}

func TestChannelModelReviewRejectsStaleBatchAtomically(t *testing.T) {
	setupChannelModelReviewTest(t)
	err := ApplyChannelModelReview(context.Background(), []ChannelModelReviewPair{{ChannelID: 1, Model: "gpt-old"}, {ChannelID: 3, Model: "missing"}}, "delete", 1)
	assert.ErrorIs(t, err, ErrChannelModelInventoryChanged)
	var channel Channel
	require.NoError(t, DB.First(&channel, 1).Error)
	assert.Contains(t, channel.Models, "gpt-old")
}

func TestChannelModelReviewAcrossChannelsAffectsOnlySelectedPairs(t *testing.T) {
	for _, action := range []string{"offline", "delete"} {
		t.Run(action, func(t *testing.T) {
			setupChannelModelReviewTest(t)
			pairs := []ChannelModelReviewPair{{ChannelID: 3, Model: "claude"}, {ChannelID: 1, Model: "gpt-old"}}
			require.NoError(t, ApplyChannelModelReview(context.Background(), pairs, action, 1))
			for _, pair := range pairs {
				var enabled int64
				require.NoError(t, DB.Model(&Ability{}).Where("channel_id = ? AND model = ? AND enabled = ?", pair.ChannelID, pair.Model, true).Count(&enabled).Error)
				assert.Zero(t, enabled)
				var channel Channel
				require.NoError(t, DB.First(&channel, pair.ChannelID).Error)
				if action == "offline" {
					assert.Contains(t, channel.GetModels(), pair.Model)
				} else {
					assert.NotContains(t, channel.GetModels(), pair.Model)
				}
			}
			var untouched Channel
			require.NoError(t, DB.First(&untouched, 2).Error)
			assert.Contains(t, untouched.GetModels(), "gpt-old")
		})
	}
}

func TestChannelModelReviewEligibilityExcludesDisabledAndMonitorBans(t *testing.T) {
	channel := &Channel{Id: 90001, Status: 1}
	for _, mode := range []string{"manual_fuse", "excluded", "balance_insufficient", "matched_block", "rate_limit_429"} {
		t.Run(mode, func(t *testing.T) { assert.False(t, canJoinMainFlowScope(channel.Status, 0, 0, mode)) })
	}
	assert.False(t, canJoinMainFlowScope(2, 0, 0, "normal"))
	assert.False(t, canJoinMainFlowScope(1, -1, 0, "normal"))
	assert.False(t, canJoinMainFlowScope(1, 0, -1, "normal"))
	assert.True(t, canJoinMainFlowScope(1, 0, 0, "normal"))
}
