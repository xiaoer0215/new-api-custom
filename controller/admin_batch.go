package controller

import (
	"encoding/hex"
	"net/http"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
)

func AdminBatchUserLimits(c *gin.Context) {
	adminBatchChanges(c, false)
}

func AdminBatchSubscriptions(c *gin.Context) {
	adminBatchChanges(c, true)
}

func adminBatchChanges(c *gin.Context, subscription bool) {
	var req struct {
		model.AdminBatchChange
		Preview bool           `json:"preview"`
		BatchID string         `json:"batch_id"`
		IDs     []int          `json:"ids"`
		Checks  map[int]string `json:"checks"`
	}
	if err := common.DecodeJson(http.MaxBytesReader(c.Writer, c.Request.Body, 32<<10), &req); err != nil ||
		!req.Valid(subscription) || len(req.IDs) < 1 || len(req.IDs) > 100 {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	if (req.Action == "grant" || req.Action == "extend") && !requirePaymentCompliance(c) {
		return
	}
	if req.Preview {
		req.BatchID = common.GetUUID()
	} else if b, err := hex.DecodeString(req.BatchID); err != nil || len(b) != 16 {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	seen := make(map[int]bool)
	for _, id := range req.IDs {
		if id <= 0 || seen[id] || (!req.Preview && len(req.Checks[id]) != 64) {
			common.ApiErrorT(c, "Invalid parameters")
			return
		}
		seen[id] = true
	}
	results := make([]model.AdminBatchItem, 0, len(req.IDs))
	for _, id := range req.IDs {
		if c.Request.Context().Err() != nil {
			return
		}
		item := req.Apply(c.Request.Context(), c.GetInt("id"), c.GetInt("role"), id, req.BatchID, req.Checks[id], req.Preview)
		results = append(results, item)
		if !req.Preview && !item.Replay {
			recordManageAuditFor(c, item.UserID, "admin.batch_"+req.Action, map[string]any{
				"batch_id": req.BatchID, "target_id": id, "change": req.AdminBatchChange,
				"old_end": item.OldEnd, "new_end": item.NewEnd, "error": item.Error,
			})
		}
	}
	common.ApiSuccess(c, gin.H{"batch_id": req.BatchID, "items": results})
}
