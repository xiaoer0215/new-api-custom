package controller

import (
	"reflect"
	"slices"
	"strconv"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
)

func GetPricingIntegrity(c *gin.Context) {
	review, err := model.GetPricingReview(c.Request.Context())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, review)
}

// The public price feed intentionally shows a summary. Keep all actual
// configuration changes (including non-minimum tiers) in the root audit only.
func configuredPricingChanges(before, after *model.ModelPricingSnapshot, at time.Time) []PricingHistoryEntry {
	old := make(map[string]model.PricingValues)
	for _, row := range before.Entries {
		old[row.ModelName] = row.Configured
	}
	var result []PricingHistoryEntry
	for _, row := range after.Entries {
		previous := old[row.ModelName]
		keys := make([]string, 0, len(previous)+len(row.Configured))
		for key := range previous {
			keys = append(keys, key)
		}
		for key := range row.Configured {
			keys = append(keys, key)
		}
		slices.Sort(keys)
		for _, key := range slices.Compact(keys) {
			if !reflect.DeepEqual(previous[key], row.Configured[key]) {
				result = append(result, PricingHistoryEntry{
					At: at, Kind: "model", Name: row.ModelName, Field: key,
					Previous: previous[key], Current: row.Configured[key],
				})
			}
		}
	}
	return result
}

type pricingBatch struct {
	Source string                `json:"source"`
	Models []string              `json:"models"`
	Groups []string              `json:"groups"`
	Rows   []PricingHistoryEntry `json:"changes"`
}

func recordPricingAudit(c *gin.Context, action, source string, rows []PricingHistoryEntry) {
	if len(rows) == 0 {
		markAuditLogged(c)
		return
	}
	batch := pricingBatch{Source: "manual", Models: []string{}, Groups: []string{}, Rows: rows}
	if c.GetBool("use_access_token") {
		batch.Source = "api"
	} else if source == "upstream_sync" {
		batch.Source = "upstream_sync"
	}
	models, groups := map[string]bool{}, map[string]bool{}
	for _, row := range rows {
		if row.Kind == "group" {
			groups[row.Name] = true
		} else {
			models[row.Name] = true
		}
	}
	abilities, err := model.GetAllEnableAbilityWithChannels()
	if err != nil {
		common.SysError(common.LogText("unable to read pricing audit scope: %v", err))
	} else {
		for _, a := range abilities {
			if action == "model.pricing.update" && models[a.Model] {
				groups[a.Group] = true
			}
			if action == "group.pricing.update" && groups[a.Group] {
				models[a.Model] = true
			}
		}
	}
	for name := range models {
		batch.Models = append(batch.Models, name)
	}
	for name := range groups {
		batch.Groups = append(batch.Groups, name)
	}
	slices.Sort(batch.Models)
	slices.Sort(batch.Groups)
	params := model.AuditFields{"models": batch.Models, "groups": batch.Groups}
	model.RecordAuditLog(c, model.AuditLog{
		UserId: c.GetInt("id"), Username: c.GetString("username"), ActorRole: c.GetInt("role"),
		Category: model.AuditCategoryOperation, Action: action, Content: auditContentEN(action, params),
		Status: 200, Success: true, Other: model.AuditOther{
			Op: &model.AuditOperation{Action: action, Params: params}, AdminInfo: auditOperatorInfo(c),
			RootInfo: model.AuditFields{"pricing_batch": batch},
		},
	})
	markAuditLogged(c)
}

func GetPricingAudit(c *gin.Context) {
	start, e1 := strconv.ParseInt(c.DefaultQuery("start", "0"), 10, 64)
	end, e2 := strconv.ParseInt(c.DefaultQuery("end", "0"), 10, 64)
	offset, e3 := strconv.Atoi(c.DefaultQuery("offset", "0"))
	if e1 != nil || e2 != nil || e3 != nil || start < 0 || end < 0 || (end > 0 && end < start) || offset < 0 {
		common.ApiErrorMsg(c, "invalid audit interval")
		return
	}
	const limit = 50
	logs, total, err := model.GetAuditLogs(model.AuditLogFilter{
		Category: model.AuditCategoryOperation, Actions: []string{"model.pricing.update", "group.pricing.update"},
		StartTimestamp: start, EndTimestamp: end,
	}, offset, limit, c.GetInt("role"))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	items := make([]gin.H, 0, len(logs))
	for _, log := range logs {
		if batch := log.Other.RootInfo["pricing_batch"]; batch != nil {
			items = append(items, gin.H{"id": log.EventId, "actor_id": log.UserId, "actor": log.Username, "at": log.CreatedAt, "batch": batch})
		}
	}
	common.ApiSuccess(c, gin.H{"items": items, "next": offset + len(logs), "has_more": int64(offset+len(logs)) < total})
}
