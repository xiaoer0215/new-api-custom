package controller

import (
	"testing"
	"time"

	"github.com/QuantumNous/new-api/model"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestModelPricingHistoryEntriesOnlyIncludesConfiguredPrices(t *testing.T) {
	at := time.Date(2026, time.September, 30, 12, 0, 0, 0, time.UTC)
	before := &model.ModelPricingSnapshot{}
	after := &model.ModelPricingSnapshot{Entries: []model.ModelPricingEntry{{
		ModelName:  "priced-model",
		Configured: model.PricingValues{"ModelRatio": float64(0.5)},
		ModelPricingDescription: model.ModelPricingDescription{Effective: model.PricingValues{
			"ModelRatio": float64(0.5), "CompletionRatio": float64(1),
			"CacheRatio": float64(0.1), "CreateCacheRatio": float64(1.25), "ImageRatio": float64(1),
		}},
	}}}
	changes := []model.ModelPricingChange{{ModelName: "priced-model"}}

	entries := modelPricingHistoryEntries(before, after, changes, at)

	require.Len(t, entries, 2)
	assert.Equal(t, "Model", entries[0].Field)
	assert.Nil(t, entries[0].Previous)
	assert.Equal(t, true, entries[0].Current)
	assert.Equal(t, "Input", entries[1].Field)
	assert.Nil(t, entries[1].Previous)
	assert.Equal(t, float64(0.5), entries[1].Current)
}

func TestModelPricingHistoryEntriesRecordsConfiguredPriceRemoval(t *testing.T) {
	at := time.Date(2026, time.September, 30, 12, 0, 0, 0, time.UTC)
	before := &model.ModelPricingSnapshot{Entries: []model.ModelPricingEntry{{
		ModelName:  "priced-model",
		Configured: model.PricingValues{"ImageRatio": float64(2)},
		ModelPricingDescription: model.ModelPricingDescription{Effective: model.PricingValues{
			"ImageRatio": float64(2),
		}},
	}}}
	after := &model.ModelPricingSnapshot{Entries: []model.ModelPricingEntry{{
		ModelName:  "priced-model",
		Configured: model.PricingValues{},
		ModelPricingDescription: model.ModelPricingDescription{Effective: model.PricingValues{
			"ImageRatio": float64(1),
		}},
	}}}
	changes := []model.ModelPricingChange{{ModelName: "priced-model"}}

	entries := modelPricingHistoryEntries(before, after, changes, at)

	require.Len(t, entries, 1)
	assert.Equal(t, "Image", entries[0].Field)
	assert.Equal(t, float64(2), entries[0].Previous)
	assert.Equal(t, float64(1), entries[0].Current)
}

func TestRetainRecentPricingHistoryKeepsOnlyThirtyDays(t *testing.T) {
	now := time.Date(2026, time.October, 1, 12, 0, 0, 0, time.UTC)
	history := []PricingHistoryEntry{
		{At: now, Name: "today"},
		{At: now.Add(-29 * 24 * time.Hour), Name: "recent"},
		{At: now.Add(-30 * 24 * time.Hour), Name: "boundary"},
		{At: now.Add(-31 * 24 * time.Hour), Name: "old"},
		{Name: "invalid"},
	}

	filtered := retainRecentPricingHistory(history, now)

	require.Len(t, filtered, 3)
	assert.Equal(t, []string{"today", "recent", "boundary"}, []string{
		filtered[0].Name, filtered[1].Name, filtered[2].Name,
	})
}
