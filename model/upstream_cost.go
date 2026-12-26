package model

import (
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
)

// ResolveMarginUpstreamCost reads an upstream provider's recorded bill from
// admin-only log metadata. Providers that do not return a bill deliberately
// remain unknown so the margin report never treats an unavailable cost as
// zero. Values are USD.
func ResolveMarginUpstreamCost(log *Log, _ *Channel) (*float64, string) {
	if log == nil || strings.TrimSpace(log.Other) == "" {
		return nil, "unknown"
	}
	var root map[string]any
	if err := common.UnmarshalJsonStr(log.Other, &root); err != nil {
		return nil, "unknown"
	}
	admin, _ := root["admin_info"].(map[string]any)
	source := "bill"
	if recordedSource, ok := admin["upstream_cost_source"].(string); ok {
		switch recordedSource {
		case "bill", "delta", "estimate":
			source = recordedSource
		}
	}
	for _, key := range []string{"upstream_cost_usd", "upstream_cost", "upstream_bill", "actual_cost_usd"} {
		if value, ok := finiteCost(admin[key]); ok {
			return &value, source
		}
	}
	// A few relay integrations store the bill as an object. Only inspect the
	// admin scope and only accept an explicit USD/cost field.
	for _, key := range []string{"upstream_bill", "upstream_usage"} {
		if object, ok := admin[key].(map[string]any); ok {
			for _, nested := range []string{"usd", "cost", "cost_usd", "amount"} {
				if value, ok := finiteCost(object[nested]); ok {
					return &value, source
				}
			}
		}
	}
	return nil, "unknown"
}

func finiteCost(value any) (float64, bool) {
	var result float64
	switch typed := value.(type) {
	case float64:
		result = typed
	case float32:
		result = float64(typed)
	case int:
		result = float64(typed)
	case int64:
		result = float64(typed)
	case string:
		parsed, err := strconv.ParseFloat(strings.TrimSpace(typed), 64)
		if err != nil {
			return 0, false
		}
		result = parsed
	default:
		return 0, false
	}
	return result, result >= 0 && result < 1e12
}
