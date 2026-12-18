package controller

import (
	"net/http"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/billingexpr"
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
	if err := model.DB.Save(&option).Error; err != nil {
		common.SysError("failed to save pricing history: " + err.Error())
		return
	}
	model.RecordPricingOption(option.Key, option.Value)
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
	return resolvePricingHistoryTiers(history, byName)
}

func resolvePricingHistoryTiers(history []PricingHistoryEntry, expressions map[string]string) []PricingHistoryEntry {
	type event struct {
		name string
		at   time.Time
	}
	existing := make(map[event][]int)
	latest := make(map[string]time.Time)
	for i, item := range history {
		if item.Kind == "model" && item.Field != "Model" {
			key := event{item.Name, item.At.UTC()}
			existing[key] = append(existing[key], i)
			if item.At.After(latest[item.Name]) {
				latest[item.Name] = item.At
			}
		}
	}
	// Older releases stored only the last tier. Correct a creation event
	// only when its recorded prices still match the entire legacy snapshot.
	for _, marker := range history {
		if marker.Kind != "model" || marker.Field != "Model" || !marker.At.Equal(latest[marker.Name]) {
			continue
		}
		rows := existing[event{marker.Name, marker.At.UTC()}]
		expression := expressions[marker.Name]
		legacy := literalPricingHistoryEntries(marker.Name, marker.At, billingexpr.ExtractPricing(expression))
		if len(rows) == 0 || len(rows) != len(legacy) {
			continue
		}
		minimum := expressionPricingHistoryEntries(marker.Name, marker.At, expression)
		if len(minimum) != len(legacy) {
			continue
		}
		matches := true
		for i, index := range rows {
			row := history[index]
			if row.Previous != nil || row.Field != legacy[i].Field || row.Current != legacy[i].Current {
				matches = false
				break
			}
		}
		if matches {
			for i, price := range minimum {
				history[rows[i]].Current = price.Current
			}
		}
	}
	result := make([]PricingHistoryEntry, 0, len(history)+len(expressions)*4)
	for _, item := range history {
		result = append(result, item)
		if item.Kind != "model" || item.Field != "Model" {
			continue
		}
		if len(existing[event{item.Name, item.At.UTC()}]) > 0 {
			continue
		}
		for _, derived := range expressionPricingHistoryEntries(item.Name, item.At, expressions[item.Name]) {
			result = append(result, derived)
		}
	}
	return result
}
