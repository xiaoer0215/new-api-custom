package controller

import (
	"errors"
	"net/http"
	"reflect"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/billingexpr"
	"github.com/gin-gonic/gin"
)

func GetModelPricingConfig(c *gin.Context) {
	snapshot, err := model.GetModelPricingSnapshot(c.QueryArray("model"))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, snapshot)
}

func GetModelPricingIssues(c *gin.Context) {
	issues, err := model.GetModelPricingIssues("")
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, issues)
}

func PreviewModelPricingConversion(c *gin.Context) {
	var request struct {
		ModelName string              `json:"model_name"`
		Pricing   model.PricingValues `json:"pricing"`
	}
	if err := common.DecodeJson(c.Request.Body, &request); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "message": err.Error()})
		return
	}
	preview, err := model.PreviewModelPricingConversion(request.ModelName, request.Pricing)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, preview)
}

func PreviewModelPricing(c *gin.Context) {
	var request struct {
		ModelName string              `json:"model_name"`
		Pricing   model.PricingValues `json:"pricing"`
	}
	if err := common.DecodeJson(c.Request.Body, &request); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "message": err.Error()})
		return
	}
	preview, err := model.PreviewModelPricing(request.ModelName, request.Pricing)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, model.ModelPricingDescription{
		Effective:      preview,
		CacheWriteMode: model.ResolveCacheWriteMode(request.ModelName, request.Pricing),
		BillingDetails: model.ResolveLegacyBillingDetails(request.ModelName, preview, request.Pricing),
	})
}

func UpdateModelPricingConfig(c *gin.Context) {
	var request struct {
		Changes []model.ModelPricingChange `json:"changes"`
		Source  string                     `json:"source"`
	}
	if err := common.DecodeJson(c.Request.Body, &request); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "message": err.Error()})
		return
	}
	names := make([]string, 0, len(request.Changes))
	for _, change := range request.Changes {
		names = append(names, change.ModelName)
	}
	before, after, err := model.UpdateModelPricingWithHistory(request.Changes)
	if err != nil {
		status := http.StatusBadRequest
		if errors.Is(err, model.ErrModelPricingConflict) {
			status = http.StatusConflict
		}
		c.JSON(status, gin.H{"success": false, "message": err.Error()})
		return
	}
	at := time.Now()
	appendPricingHistory(modelPricingHistoryEntries(before, after, request.Changes, at))
	recordPricingAudit(c, "model.pricing.update", request.Source, configuredPricingChanges(before, after, at))
	common.ApiSuccess(c, gin.H{"updated_models": names})
}

func modelPricingHistoryEntries(before, after *model.ModelPricingSnapshot, changes []model.ModelPricingChange, at time.Time) []PricingHistoryEntry {
	beforeByName := make(map[string]model.ModelPricingEntry, len(before.Entries))
	for _, entry := range before.Entries {
		beforeByName[entry.ModelName] = entry
	}
	afterByName := make(map[string]model.ModelPricingEntry, len(after.Entries))
	for _, entry := range after.Entries {
		afterByName[entry.ModelName] = entry
	}
	fields := []struct {
		key   string
		label string
	}{
		{key: "ModelPrice", label: "Per request"},
		{key: "ModelRatio", label: "Input"},
		{key: "CompletionRatio", label: "Output"},
		{key: "CacheRatio", label: "Cache"},
		{key: "CreateCacheRatio", label: "Cache write"},
		{key: "ImageRatio", label: "Image"},
		{key: "AudioRatio", label: "Audio input"},
		{key: "AudioCompletionRatio", label: "Audio output"},
	}
	entries := make([]PricingHistoryEntry, 0)
	for _, change := range changes {
		oldEntry := beforeByName[change.ModelName]
		newEntry := afterByName[change.ModelName]
		// A model that previously had no explicit pricing and receives its first
		// configured value is a model-creation event, even when the model already
		// existed in the pricing editor's model list.
		if len(oldEntry.Configured) == 0 && len(newEntry.Configured) > 0 {
			entries = append(entries, PricingHistoryEntry{
				At: at, Kind: "model", Name: change.ModelName, Field: "Model",
				Previous: nil, Current: true,
			})
			// Tiered expressions are the source of truth for newly configured
			// models. Record their literal token coefficients as normal history
			// fields so the activity table can show input/output/cache prices.
			if expression, ok := newEntry.Effective["billing_setting.billing_expr"].(string); ok {
				entries = append(entries, expressionPricingHistoryEntries(change.ModelName, at, expression)...)
			}
		}
		for _, field := range fields {
			_, oldConfigured := oldEntry.Configured[field.key]
			_, newConfigured := newEntry.Configured[field.key]
			if !oldConfigured && !newConfigured {
				continue
			}
			var previous any
			if oldConfigured {
				previous = oldEntry.Effective[field.key]
			}
			current := newEntry.Effective[field.key]
			if reflect.DeepEqual(previous, current) {
				continue
			}
			entries = append(entries, PricingHistoryEntry{
				At: at, Kind: "model", Name: change.ModelName, Field: field.label,
				Previous: previous, Current: current,
			})
		}
		oldExpression, _ := oldEntry.Effective["billing_setting.billing_expr"].(string)
		newExpression, _ := newEntry.Effective["billing_setting.billing_expr"].(string)
		_, oldExpressionConfigured := oldEntry.Configured["billing_setting.billing_expr"]
		_, newExpressionConfigured := newEntry.Configured["billing_setting.billing_expr"]
		if (oldExpressionConfigured || newExpressionConfigured) && oldExpression != newExpression && !(len(oldEntry.Configured) == 0 && len(newEntry.Configured) > 0) {
			entries = append(entries, expressionPricingHistoryDiffEntries(change.ModelName, at, oldExpression, newExpression)...)
		}
	}
	return entries
}

func expressionPricingHistoryDiffEntries(name string, at time.Time, before, after string) []PricingHistoryEntry {
	oldPrices := billingexpr.ExtractMinimumPricing(before)
	newPrices := billingexpr.ExtractMinimumPricing(after)
	fields := []struct {
		variable string
		label    string
	}{
		{variable: "request", label: "Per request"},
		{variable: "p", label: "Input"},
		{variable: "c", label: "Output"},
		{variable: "cr", label: "Cache"},
		{variable: "cc", label: "Cache write"},
		{variable: "cc1h", label: "Cache Write (1h)"},
		{variable: "img", label: "Image"},
		{variable: "ai", label: "Audio input"},
		{variable: "ao", label: "Audio output"},
	}
	result := make([]PricingHistoryEntry, 0, len(fields))
	for _, field := range fields {
		previous, oldOK := oldPrices[field.variable]
		current, newOK := newPrices[field.variable]
		if !oldOK && !newOK {
			continue
		}
		var previousValue any
		if oldOK {
			previousValue = previous
		}
		var currentValue any
		if newOK {
			currentValue = current
		}
		if reflect.DeepEqual(previousValue, currentValue) {
			continue
		}
		result = append(result, PricingHistoryEntry{
			At: at, Kind: "model", Name: name, Field: field.label,
			Previous: previousValue, Current: currentValue,
		})
	}
	return result
}

func expressionPricingHistoryEntries(name string, at time.Time, expression string) []PricingHistoryEntry {
	return literalPricingHistoryEntries(name, at, billingexpr.ExtractMinimumPricing(expression))
}

func literalPricingHistoryEntries(name string, at time.Time, tokenPricing map[string]float64) []PricingHistoryEntry {
	fields := []struct {
		variable string
		label    string
	}{
		{variable: "p", label: "Input"},
		{variable: "c", label: "Output"},
		{variable: "cr", label: "Cache"},
		{variable: "cc", label: "Cache write"},
		{variable: "cc1h", label: "Cache Write (1h)"},
		{variable: "img", label: "Image"},
		{variable: "ai", label: "Audio input"},
		{variable: "ao", label: "Audio output"},
		{variable: "request", label: "Per request"},
	}
	entries := make([]PricingHistoryEntry, 0, len(fields))
	for _, field := range fields {
		if coefficient, exists := tokenPricing[field.variable]; exists {
			entries = append(entries, PricingHistoryEntry{
				At: at, Kind: "model", Name: name, Field: field.label,
				Previous: nil, Current: coefficient,
			})
		}
	}
	return entries
}
