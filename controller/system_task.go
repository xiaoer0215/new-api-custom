package controller

import (
	"crypto/hmac"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"

	"github.com/gin-gonic/gin"
)

type logCleanupConfirmation struct {
	ExpectedRows   int64  `json:"expected_rows"`
	EstimatedBytes int64  `json:"estimated_bytes"`
	ExpiresAt      int64  `json:"expires_at"`
	Confirmation   string `json:"confirmation"`
}

func (v logCleanupConfirmation) signature(actor int, cutoff int64) string {
	message := fmt.Sprintf("log-cleanup:%d:%d:%d:%d:%d", actor, cutoff, v.ExpectedRows, v.EstimatedBytes, v.ExpiresAt)
	return common.HmacSha256(message, common.SessionSecret)
}

func PreviewLogCleanup(c *gin.Context) {
	target, _ := strconv.ParseInt(c.Query("target_timestamp"), 10, 64)
	if err := model.ValidateLogCleanupTarget(target); err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, err)
		return
	}
	rows, size, err := model.PreviewOldLogs(c.Request.Context(), target)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	preview := logCleanupConfirmation{ExpectedRows: rows, EstimatedBytes: size, ExpiresAt: time.Now().Add(10 * time.Minute).Unix()}
	preview.Confirmation = preview.signature(c.GetInt("id"), target)
	common.ApiSuccess(c, preview)
}

func CreateLogCleanupSystemTask(c *gin.Context) {
	targetTimestamp, parseErr := strconv.ParseInt(c.Query("target_timestamp"), 10, 64)
	if parseErr != nil {
		targetTimestamp = 0
	}
	if err := model.ValidateLogCleanupTarget(targetTimestamp); err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, err)
		return
	}

	var preview logCleanupConfirmation
	actor := c.GetInt("id")
	if err := common.DecodeJson(c.Request.Body, &preview); err != nil || preview.ExpiresAt <= common.GetTimestamp() ||
		preview.ExpectedRows <= 0 || !hmac.Equal([]byte(preview.Confirmation), []byte(preview.signature(actor, targetTimestamp))) {
		common.ApiErrorT(c, "Refresh the log cleanup preview before confirming.")
		return
	}
	count, err := model.CountOldLog(c.Request.Context(), targetTimestamp)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if count != preview.ExpectedRows {
		common.ApiErrorT(c, "Refresh the log cleanup preview before confirming.")
		return
	}
	task, err := service.StartLogCleanupTask(service.LogCleanupPayload{
		TargetTimestamp: targetTimestamp, ExpectedRows: count, EstimatedBytes: preview.EstimatedBytes, OperatorID: actor,
	})
	if err != nil {
		common.ApiError(c, err)
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    task.ToResponse(),
	})
}

func GetCurrentSystemTask(c *gin.Context) {
	taskType := c.Query("type")
	if taskType == "" {
		c.JSON(http.StatusOK, gin.H{
			"success": false,
			"message": "type is required",
		})
		return
	}

	task, err := model.GetActiveSystemTask(taskType)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if task == nil {
		c.JSON(http.StatusOK, gin.H{
			"success": true,
			"message": "",
			"data":    nil,
		})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    task.ToResponse(),
	})
}

func ListSystemTasks(c *gin.Context) {
	var query struct {
		model.SystemTaskFilter
		Offset int `form:"offset" binding:"gte=0"`
		Limit  int `form:"limit"`
	}
	if err := c.ShouldBindQuery(&query); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "message": "invalid system task filters"})
		return
	}

	tasks, total, err := model.ListSystemTasks(query.SystemTaskFilter, query.Offset, query.Limit)
	if err != nil {
		common.ApiError(c, err)
		return
	}

	responses := make([]model.SystemTaskResponse, 0, len(tasks))
	for _, task := range tasks {
		responses = append(responses, task.ToResponse())
	}

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    responses,
		"total":   total,
	})
}

func DeleteSystemTaskHistory(c *gin.Context) {
	var filter model.SystemTaskFilter
	if err := c.ShouldBindQuery(&filter); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "message": "invalid system task filters"})
		return
	}
	deleted, err := model.DeleteSystemTaskHistory(filter)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    gin.H{"deleted_count": deleted},
	})
}

func GetSystemTask(c *gin.Context) {
	taskID := c.Param("task_id")
	if taskID == "" {
		c.JSON(http.StatusOK, gin.H{
			"success": false,
			"message": "task id is required",
		})
		return
	}

	task, err := model.GetSystemTaskByTaskID(taskID)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if task == nil {
		c.JSON(http.StatusNotFound, gin.H{
			"success": false,
			"message": "task not found",
		})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    task.ToResponse(),
	})
}
