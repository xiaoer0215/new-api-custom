package controller

import (
	"net/http"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
)

const pricingHistoryOption = "pricing_history"
const pricingHistoryRetention = 30 * 24 * time.Hour

type PricingHistoryEntry struct {
	At       time.Time `json:"at"`
	Kind     string    `json:"kind"`
	Name     string    `json:"name"`
	Field    string    `json:"field"`
	Previous any       `json:"previous"`
	Current  any       `json:"current"`
}

func retainRecentPricingHistory(history []PricingHistoryEntry, now time.Time) []PricingHistoryEntry {
	cutoff := now.Add(-pricingHistoryRetention)
	filtered := make([]PricingHistoryEntry, 0, len(history))
	for _, item := range history {
		if item.At.IsZero() || item.At.Before(cutoff) {
			continue
		}
		filtered = append(filtered, item)
	}
	return filtered
}

func appendPricingHistory(entries []PricingHistoryEntry) {
	if len(entries) == 0 {
		return
	}
	var option model.Option
	// Use a structured condition so GORM quotes the reserved `key` column on
	// MySQL as well as the other supported dialects.
	_ = model.DB.Where(&model.Option{Key: pricingHistoryOption}).First(&option).Error
	var history []PricingHistoryEntry
	if option.Value != "" {
		_ = common.UnmarshalJsonStr(option.Value, &history)
	}
	history = append(entries, history...)
	history = retainRecentPricingHistory(history, time.Now())
	if len(history) > 500 {
		history = history[:500]
	}
	data, err := common.Marshal(history)
	if err != nil {
		return
	}
	option.Key = pricingHistoryOption
	option.Value = string(data)
	model.DB.Save(&option)
}

func GetPricingHistory(c *gin.Context) {
	c.Header("Cache-Control", "no-store, no-cache, must-revalidate, private, max-age=0")
	c.Header("Pragma", "no-cache")
	var option model.Option
	var history []PricingHistoryEntry
	if err := model.DB.Where(&model.Option{Key: pricingHistoryOption}).First(&option).Error; err == nil && option.Value != "" {
		_ = common.UnmarshalJsonStr(option.Value, &history)
	}
	filtered := retainRecentPricingHistory(history, time.Now())
	filtered = enrichModelPricingHistory(filtered)
	c.JSON(http.StatusOK, gin.H{"success": true, "data": filtered})
}

// enrichModelPricingHistory upgrades marker-only events written by older
// versions. Those events predate expression coefficient rows, so derive the
// visible dimensions from the model's current expression at read time.
func enrichModelPricingHistory(history []PricingHistoryEntry) []PricingHistoryEntry {
	if len(history) == 0 {
		return history
	}
	names := make([]string, 0)
	seenNames := make(map[string]bool)
	for _, item := range history {
		if item.Kind == "model" && item.Field == "Model" && !seenNames[item.Name] {
			names = append(names, item.Name)
			seenNames[item.Name] = true
		}
	}
	if len(names) == 0 {
		return history
	}
	snapshot, err := model.GetModelPricingSnapshot(names)
	if err != nil {
		return history
	}
	byName := make(map[string]string, len(snapshot.Entries))
	for _, entry := range snapshot.Entries {
		if expression, ok := entry.Effective["billing_setting.billing_expr"].(string); ok {
			byName[entry.ModelName] = expression
		}
	}
	existing := make(map[string]bool)
	for _, item := range history {
		if item.Kind == "model" && item.Field != "Model" {
			existing[item.Name+"\x00"+item.At.Format(time.RFC3339Nano)] = true
		}
	}
	result := make([]PricingHistoryEntry, 0, len(history)+len(names)*4)
	for _, item := range history {
		result = append(result, item)
		if item.Kind != "model" || item.Field != "Model" {
			continue
		}
		if existing[item.Name+"\x00"+item.At.Format(time.RFC3339Nano)] {
			continue
		}
		for _, derived := range expressionPricingHistoryEntries(item.Name, item.At, byName[item.Name]) {
			result = append(result, derived)
		}
	}
	return result
}
