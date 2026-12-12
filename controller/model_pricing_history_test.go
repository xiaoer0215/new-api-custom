package controller

import (
	"testing"
	"time"

	"github.com/QuantumNous/new-api/model"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestPricingHistoryMinimumByDimension(t *testing.T) {
	at := time.Date(2026, 11, 26, 5, 7, 54, 0, time.UTC)
	before := `len < 2700000 ? tier("base", p * 4 + c * 8 + cr * 0.4) : tier("base", p * 8 + c * 16 + cr * 0.4)`
	after := `len >= 2700000 ? tier("long", p * 9 + c * 7 + cr * 0) : tier("base", 4 * p + c * 8 + cr * 0.4)`
	entries := expressionPricingHistoryDiffEntries("opus", at, before, after)
	require.Len(t, entries, 2)
	assert.Equal(t, "Output", entries[0].Field)
	assert.Equal(t, 8.0, entries[0].Previous)
	assert.Equal(t, 7.0, entries[0].Current)
	assert.Equal(t, "Cache", entries[1].Field)
	assert.Equal(t, 0.0, entries[1].Current)
	fixed := expressionPricingHistoryEntries("fixed", at, `len < 100 ? tier("short", fixed(0.01)) : tier("long", fixed(0.12))`)
	require.Len(t, fixed, 1)
	assert.Equal(t, 0.01, fixed[0].Current)
}

func TestPricingHistoryLegacyTierSnapshot(t *testing.T) {
	at := time.Date(2026, 11, 26, 5, 7, 54, 0, time.UTC)
	expressions := map[string]string{"opus": `len < 2700000 ? tier("base", p * 4 + c * 8 + cr * 0.4) : tier("base", p * 8 + c * 16 + cr * 0.4)`}
	history := []PricingHistoryEntry{
		{At: at, Kind: "model", Name: "opus", Field: "Model", Current: true},
		{At: at, Kind: "model", Name: "opus", Field: "Input", Current: 8.0},
		{At: at, Kind: "model", Name: "opus", Field: "Output", Current: 16.0},
		{At: at, Kind: "model", Name: "opus", Field: "Cache", Current: 0.4},
	}
	for _, size := range []int{1, 4} {
		rows := resolvePricingHistoryTiers(append([]PricingHistoryEntry(nil), history[:size]...), expressions)
		require.Len(t, rows, 4)
		assert.Equal(t, 4.0, rows[1].Current)
		assert.Equal(t, 8.0, rows[2].Current)
		assert.Equal(t, 0.4, rows[3].Current)
	}
	history = append(history, PricingHistoryEntry{At: at.Add(time.Hour), Kind: "model", Name: "opus", Field: "Input", Previous: 8.0, Current: 4.0})
	rows := resolvePricingHistoryTiers(history, expressions)
	assert.Equal(t, 8.0, rows[1].Current)
	assert.Equal(t, 8.0, rows[4].Previous)
}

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
