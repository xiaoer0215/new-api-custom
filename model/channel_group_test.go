package model

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestMoveDeletedGroupsToDefaultRebuildsChannelAbilities(t *testing.T) {
	truncateTables(t)

	priority := int64(7)
	weight := uint(3)
	channel := Channel{
		Type:     1,
		Key:      "sk-test",
		Status:   common.ChannelStatusEnabled,
		Name:     "deleted-group-channel",
		Models:   "gpt-test",
		Group:    "removed",
		Priority: &priority,
		Weight:   &weight,
	}
	require.NoError(t, DB.Create(&channel).Error)
	require.NoError(t, channel.AddAbilities(nil))

	moved, err := MoveDeletedGroupsToDefault([]string{"removed"})
	require.NoError(t, err)
	assert.EqualValues(t, 1, moved)

	var updated Channel
	require.NoError(t, DB.First(&updated, channel.Id).Error)
	assert.Equal(t, "default", updated.Group)

	var abilities []Ability
	require.NoError(t, DB.Where("channel_id = ?", channel.Id).Find(&abilities).Error)
	require.Len(t, abilities, 1)
	assert.Equal(t, "default", abilities[0].Group)
	assert.Equal(t, "gpt-test", abilities[0].Model)
}
