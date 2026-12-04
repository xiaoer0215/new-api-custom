package controller

import (
	"errors"
	"net/http"
	"strconv"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

func GetChannelModelInventory(c *gin.Context) {
	inventory, err := model.GetChannelModelInventory(c.Request.Context())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	common.ApiSuccess(c, inventory)
}

func GetChannelModelReviewTargets(c *gin.Context) {
	items, skipped, err := model.GetChannelModelReviewTargets(c.Request.Context())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	common.ApiSuccess(c, gin.H{"targets": items, "skipped_channels": skipped})
}

func GetChannelModelPublishEligibleTargets(c *gin.Context) {
	ids, err := model.GetChannelModelPublishEligibleChannelIDs(c.Request.Context())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	common.ApiSuccess(c, ids)
}

func GetChannelModelReviews(c *gin.Context) {
	channelID, err := strconv.Atoi(c.Param("id"))
	if err != nil || channelID <= 0 {
		common.ApiErrorMsg(c, "Invalid channel id")
		return
	}
	items, err := model.GetChannelModelReviews(c.Request.Context(), channelID)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	common.ApiSuccess(c, items)
}

func ApplyChannelModelReview(c *gin.Context) {
	var request struct {
		Action string                         `json:"action"`
		Pairs  []model.ChannelModelReviewPair `json:"pairs"`
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 256<<10)
	if err := c.ShouldBindJSON(&request); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "message": "Invalid model review request."})
		return
	}
	if err := model.ApplyChannelModelReview(c.Request.Context(), request.Pairs, request.Action, c.GetInt("id")); err != nil {
		if errors.Is(err, model.ErrChannelModelSelectionInvalid) || errors.Is(err, model.ErrChannelModelInventoryChanged) {
			c.JSON(http.StatusConflict, gin.H{"success": false, "message": err.Error()})
			return
		}
		common.ApiError(c, err)
		return
	}
	model.InitChannelCache()
	WakeQualityWorker()
	recordManageAudit(c, "channel.models.review", map[string]any{"action": request.Action, "count": len(request.Pairs), "pairs": request.Pairs})
	common.ApiSuccess(c, gin.H{"updated": len(request.Pairs)})
}

func OfflineChannelModels(c *gin.Context) {
	var request struct {
		Models         []string `json:"models"`
		Revision       string   `json:"revision"`
		BlockSync      *bool    `json:"block_sync"`
		ImpactRevision string   `json:"impact_revision"`
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 2<<20)
	if err := c.ShouldBindJSON(&request); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "code": "CHANNEL_MODEL_SELECTION_INVALID", "message": "Select valid models to remove."})
		return
	}
	policy := model.ChannelModelOfflineOptions{BlockSync: true, ActorID: c.GetInt("id"), ImpactRevision: request.ImpactRevision}
	if request.BlockSync != nil {
		policy.BlockSync = *request.BlockSync
	}
	result, err := model.OfflineChannelModels(c.Request.Context(), request.Models, request.Revision, policy)
	if errors.Is(err, model.ErrChannelModelInventoryChanged) {
		c.JSON(http.StatusConflict, gin.H{"success": false, "code": "CHANNEL_MODEL_INVENTORY_CHANGED", "message": "Channels changed. Refresh the model list and review again."})
		return
	}
	if errors.Is(err, model.ErrChannelModelSelectionInvalid) {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "code": "CHANNEL_MODEL_SELECTION_INVALID", "message": "Select valid models to remove."})
		return
	}
	if err != nil {
		common.ApiError(c, err)
		return
	}
	model.InitChannelCache()
	recordManageAudit(c, "channel.models.offline", map[string]any{"models": request.Models, "model_count": result.RemovedCount, "channel_ids": result.ChannelIDs, "channel_count": len(result.ChannelIDs), "empty_channels": result.EmptyChannels})
	common.ApiSuccess(c, result)
}

func GetChannelModelBlocks(c *gin.Context) {
	items, err := model.GetChannelModelBlocks(c.Request.Context())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	common.ApiSuccess(c, items)
}

func GetChannelModelHistory(c *gin.Context) {
	page, _ := strconv.Atoi(c.DefaultQuery("page", "1"))
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "20"))
	if page < 1 || page > 1000000 || limit < 1 || limit > 50 {
		common.ApiErrorMsg(c, "Invalid parameters")
		return
	}
	items, err := model.GetChannelModelHistory(c.Request.Context(), page, limit)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	common.ApiSuccess(c, items)
}

func ReleaseChannelModelBlock(c *gin.Context) {
	var request struct {
		ID          string `json:"id"`
		OperationID int    `json:"operation_id"`
	}
	if err := c.ShouldBindJSON(&request); err != nil {
		common.ApiErrorMsg(c, "Invalid parameters")
		return
	}
	if err := model.ReleaseChannelModelBlock(c.Request.Context(), request.ID, request.OperationID); err != nil {
		if errors.Is(err, model.ErrChannelModelInventoryChanged) {
			c.JSON(http.StatusConflict, gin.H{"success": false, "code": "CHANNEL_MODEL_INVENTORY_CHANGED", "message": "Channels changed. Refresh the model list and review again."})
		} else if errors.Is(err, model.ErrChannelModelSelectionInvalid) {
			c.JSON(http.StatusBadRequest, gin.H{"success": false, "message": "Invalid parameters"})
		} else {
			common.ApiError(c, err)
		}
		return
	}
	recordManageAudit(c, "channel.models.unblock", map[string]any{"block_id": request.ID, "operation_id": request.OperationID})
	common.ApiSuccess(c, true)
}

func RestoreChannelModelOperation(c *gin.Context) {
	id, _ := strconv.Atoi(c.Param("id"))
	if id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "message": "Invalid parameters"})
		return
	}
	result, err := model.RestoreChannelModelOperation(c.Request.Context(), id, c.GetInt("id"))
	if errors.Is(err, gorm.ErrRecordNotFound) {
		c.JSON(http.StatusNotFound, gin.H{"success": false, "code": "CHANNEL_MODEL_OPERATION_NOT_FOUND", "message": "Offlining operation not found."})
		return
	}
	if errors.Is(err, model.ErrChannelModelOperationRestored) {
		c.JSON(http.StatusConflict, gin.H{"success": false, "code": "CHANNEL_MODEL_ALREADY_RESTORED", "message": "This operation has already been restored."})
		return
	}
	if errors.Is(err, model.ErrChannelModelRestoreBlocked) {
		c.JSON(http.StatusConflict, gin.H{"success": false, "code": "CHANNEL_MODEL_RESTORE_BLOCKED", "message": "A later offlining operation still blocks these models. Resolve its block first."})
		return
	}
	if err != nil {
		common.ApiError(c, err)
		return
	}
	model.InitChannelCache()
	recordManageAudit(c, "channel.models.restore", map[string]any{"operation_id": id, "models": result.RestoredModels, "channel_ids": result.ChannelIDs, "skipped_channel_ids": result.SkippedChannelIDs})
	common.ApiSuccess(c, result)
}

func PermanentlyBlockChannelModelHistory(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "message": "Invalid parameters"})
		return
	}
	if err := model.PermanentlyBlockChannelModelOperation(c.Request.Context(), id, c.GetInt("id")); err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			c.JSON(http.StatusNotFound, gin.H{"success": false, "code": "CHANNEL_MODEL_OPERATION_NOT_FOUND", "message": "Offlining operation not found."})
		} else if errors.Is(err, model.ErrChannelModelOperationRestored) {
			c.JSON(http.StatusConflict, gin.H{"success": false, "code": "CHANNEL_MODEL_ALREADY_RESTORED", "message": "Restored operations cannot be permanently blocked."})
		} else if errors.Is(err, model.ErrChannelModelSelectionInvalid) {
			c.JSON(http.StatusBadRequest, gin.H{"success": false, "message": "Invalid parameters"})
		} else {
			common.ApiError(c, err)
		}
		return
	}
	recordManageAudit(c, "channel.models.history.block", map[string]any{"operation_id": id})
	common.ApiSuccess(c, true)
}

func GetChannelModelOverview(c *gin.Context) {
	result, err := model.GetChannelModelOverview(c.Request.Context())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	common.ApiSuccess(c, result)
}
