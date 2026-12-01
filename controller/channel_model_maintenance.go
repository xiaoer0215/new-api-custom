package controller

import (
	"errors"
	"net/http"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
)

func channelModelMaintenanceError(c *gin.Context, err error) {
	code, message, status := "CHANNEL_MODEL_BATCH_INVALID", "Invalid model maintenance request.", http.StatusBadRequest
	switch {
	case errors.Is(err, model.ErrChannelModelSelectionInvalid):
	case errors.Is(err, model.ErrChannelModelInventoryChanged):
		code, message, status = "CHANNEL_MODEL_INVENTORY_CHANGED", "Channels changed. Refresh the model list and review again.", http.StatusConflict
	case errors.Is(err, model.ErrChannelModelBatchConflict):
		code, message, status = "CHANNEL_MODEL_MAPPING_CONFLICT", "Resolve the model mapping conflicts before applying.", http.StatusConflict
	case errors.Is(err, model.ErrChannelModelRouteLoss):
		code, message, status = "CHANNEL_MODEL_ROUTE_LOSS", "Confirm the routing gaps before moving models.", http.StatusConflict
	case errors.Is(err, model.ErrChannelModelRoutingConflict):
		code, message, status = "CHANNEL_MODEL_ROUTING_CONFLICT", "Target routing names conflict under the database collation. Resolve differently-cased model or group names first.", http.StatusConflict
	case errors.Is(err, model.ErrChannelModelBatchNoChange):
		code, message, status = "CHANNEL_MODEL_NO_CHANGE", "The selected operation would not change any model configuration.", http.StatusConflict
	default:
		common.ApiError(c, err)
		return
	}
	c.JSON(status, gin.H{"success": false, "code": code, "message": message})
}

func PreviewChannelModelsOffline(c *gin.Context) {
	var request struct {
		Models []string `json:"models"`
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 2<<20)
	if c.ShouldBindJSON(&request) != nil {
		channelModelMaintenanceError(c, model.ErrChannelModelSelectionInvalid)
		return
	}
	result, err := model.PreviewChannelModelOffline(c.Request.Context(), request.Models)
	if err != nil {
		channelModelMaintenanceError(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	common.ApiSuccess(c, result)
}

func PreviewChannelModelsBatch(c *gin.Context) {
	var request model.ChannelModelBatchRequest
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 2<<20)
	if c.ShouldBindJSON(&request) != nil {
		channelModelMaintenanceError(c, model.ErrChannelModelSelectionInvalid)
		return
	}
	result, err := model.PreviewChannelModelBatch(c.Request.Context(), request)
	if err != nil {
		channelModelMaintenanceError(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	common.ApiSuccess(c, result)
}

func ApplyChannelModelsBatch(c *gin.Context) {
	var request model.ChannelModelBatchRequest
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 2<<20)
	if c.ShouldBindJSON(&request) != nil {
		channelModelMaintenanceError(c, model.ErrChannelModelSelectionInvalid)
		return
	}
	result, err := model.ApplyChannelModelBatch(c.Request.Context(), request)
	if err != nil {
		channelModelMaintenanceError(c, err)
		return
	}
	model.InitChannelCache()
	recordManageAudit(c, "channel.models.batch", map[string]any{"mode": result.Mode, "models": result.Models, "source_channel_ids": result.SourceChannelIDs, "target_channel_ids": result.TargetChannelIDs, "added": result.AddedEntries, "removed": result.RemovedEntries, "routing_added": result.RoutingAdded, "released_blocks": result.ReleaseBlocks})
	common.ApiSuccess(c, result)
}

func GetChannelModelQueue(c *gin.Context) {
	result, err := model.GetChannelModelQueue(c.Request.Context())
	if err != nil {
		channelModelMaintenanceError(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	common.ApiSuccess(c, result)
}

func ReviewChannelModelIssues(c *gin.Context) {
	var request struct {
		IDs    []string `json:"ids"`
		Status string   `json:"status"`
		Note   string   `json:"note"`
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 128<<10)
	if c.ShouldBindJSON(&request) != nil {
		channelModelMaintenanceError(c, model.ErrChannelModelSelectionInvalid)
		return
	}
	count, err := model.ReviewChannelModelIssues(c.Request.Context(), request.IDs, request.Status, request.Note, c.GetInt("id"))
	if err != nil {
		channelModelMaintenanceError(c, err)
		return
	}
	recordManageAudit(c, "channel.models.review", map[string]any{"count": count, "status": request.Status, "issue_ids": request.IDs, "note": request.Note})
	common.ApiSuccess(c, gin.H{"count": count})
}
