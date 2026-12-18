/*
Copyright (C) 2023-2026 QuantumNous
*/
package controller

import (
	"context"
	"errors"
	"fmt"
	"net/mail"
	"regexp"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
)

type mailBroadcastJob struct {
	OwnerID int                  `json:"owner_id"`
	Origin  string               `json:"origin"`
	Request MailBroadcastRequest `json:"request"`
}

type mailBroadcastResult struct {
	Matched         int      `json:"matched"`
	Processed       int      `json:"processed"`
	Sent            int      `json:"sent"`
	Failed          int      `json:"failed"`
	Skipped         int      `json:"skipped"`
	SiteMessageSent int      `json:"site_message_sent"`
	Failures        []string `json:"failures,omitempty"`
}

type mailBroadcastProgress struct {
	mailBroadcastResult
	RequestID string                 `json:"request_id"`
	Status    model.SystemTaskStatus `json:"status"`
	Message   string                 `json:"message,omitempty"`
}

var broadcastRequestID = regexp.MustCompile(`^[0-9a-f]{32}$`)

func mailBroadcastTaskID(ownerID int, requestID string) string {
	return fmt.Sprintf("mail_%d_%s", ownerID, requestID)
}

func (req MailBroadcastRequest) targets() ([]model.MailBroadcastTarget, error) {
	targets, err := model.GetMailBroadcastTargets(req.Mode, req.IdsText, req.IdFrom, req.IdTo, req.RecentDays, req.SkipZeroBalance && req.SendEmail)
	if err == nil && len(targets) == 0 {
		return nil, errors.New("no recipients matched")
	}
	return targets, err
}

func queueMailBroadcast(c *gin.Context, req MailBroadcastRequest) {
	owner := c.GetInt("id")
	if owner <= 0 || !broadcastRequestID.MatchString(req.RequestID) {
		common.ApiErrorMsg(c, "invalid request")
		return
	}
	taskID := mailBroadcastTaskID(owner, req.RequestID)
	previous, err := model.GetSystemTaskByTaskID(taskID)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if previous != nil {
		writeMailBroadcastProgress(c, previous, req.RequestID)
		return
	}
	job := mailBroadcastJob{OwnerID: owner, Origin: requestEmailOrigin(c), Request: req}
	// The shared system_tasks.payload column is TEXT on MySQL. Never let a
	// non-strict SQL mode silently truncate a template or a recipient filter.
	data, err := common.Marshal(job)
	if err != nil || len(data) > 65535 {
		common.ApiErrorMsg(c, "Broadcast content is too large")
		return
	}
	task, created, err := service.EnqueueSystemTaskWithID(taskID, model.SystemTaskTypeMailBroadcast, job)
	if !created {
		// Another node may have accepted and even completed the same request.
		if existing, readErr := model.GetSystemTaskByTaskID(taskID); readErr == nil && existing != nil {
			writeMailBroadcastProgress(c, existing, req.RequestID)
			return
		}
		if err != nil {
			common.ApiError(c, err)
			return
		}
		common.ApiErrorMsg(c, "Another broadcast is already in progress")
		return
	}
	writeMailBroadcastProgress(c, task, req.RequestID)
}

func AdminMailBroadcastProgress(c *gin.Context) {
	requestID := c.Param("request_id")
	owner := c.GetInt("id")
	if owner <= 0 || !broadcastRequestID.MatchString(requestID) {
		common.ApiErrorMsg(c, "invalid request")
		return
	}
	task, err := model.GetSystemTaskByTaskID(mailBroadcastTaskID(owner, requestID))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	writeMailBroadcastProgress(c, task, requestID)
}

// Only return aggregate progress and a bounded list of failed account IDs.
// The template, recipient addresses and provider errors stay off the wire.
func writeMailBroadcastProgress(c *gin.Context, task *model.SystemTask, requestID string) {
	if task == nil || task.Type != model.SystemTaskTypeMailBroadcast {
		common.ApiSuccess(c, nil)
		return
	}
	progress := mailBroadcastProgress{RequestID: requestID, Status: task.Status}
	var err error
	if task.Result != "" {
		err = common.UnmarshalJsonStr(task.Result, &progress.mailBroadcastResult)
	} else {
		err = task.DecodeState(&progress.mailBroadcastResult)
	}
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if task.Status == model.SystemTaskStatusFailed {
		progress.Message = "Broadcast interrupted. Check the results before sending again."
		if task.Error == "no recipients matched" {
			progress.Message = "No recipients matched"
		}
	}
	common.ApiSuccess(c, progress)
}

type mailBroadcastSender func(subject, receiver, content string) error

type mailBroadcastHandler struct {
	send mailBroadcastSender
}

func (mailBroadcastHandler) Type() string { return model.SystemTaskTypeMailBroadcast }

func (h mailBroadcastHandler) Run(ctx context.Context, task *model.SystemTask, runnerID string) {
	var result mailBroadcastResult
	status := model.SystemTaskStatusFailed
	var job mailBroadcastJob
	err := task.DecodePayload(&job)
	defer func() {
		if recover() != nil {
			common.SysError(fmt.Sprintf("mail broadcast %s interrupted by a worker panic", task.TaskID))
			err = errors.New("broadcast interrupted")
		}
		finishSystemTaskHandler(task, runnerID, status, result, err)
	}()
	if err != nil || job.OwnerID <= 0 || task.TaskID != mailBroadcastTaskID(job.OwnerID, job.Request.RequestID) {
		err = errors.New("invalid broadcast job")
		return
	}
	owner, err := model.GetUserById(job.OwnerID, false)
	if err != nil || owner.Status != common.UserStatusEnabled || owner.Role < common.RoleAdminUser {
		err = errors.New("broadcast permission unavailable")
		return
	}

	targets, err := job.Request.targets()
	if err != nil {
		return
	}
	lastUpdate := time.Time{}
	checkpoint := func(progress mailBroadcastResult) error {
		if err := ctx.Err(); err != nil {
			return err
		}
		if progress.Processed%50 != 0 && time.Since(lastUpdate) < 2*time.Second {
			return nil
		}
		lastUpdate = time.Now()
		return model.UpdateSystemTaskState(task.TaskID, runnerID, progress)
	}
	result, err = deliverMailBroadcast(job.Request, targets, job.Origin, task.TaskID, h.send, checkpoint)
	if err == nil {
		status = model.SystemTaskStatusSucceeded
	}
}

func deliverMailBroadcast(req MailBroadcastRequest, targets []model.MailBroadcastTarget, baseURL, batchID string, send mailBroadcastSender, checkpoint func(mailBroadcastResult) error) (mailBroadcastResult, error) {
	result := mailBroadcastResult{Matched: len(targets)}
	now := common.GetTimestamp()
	// Keep provider calls sequential. Never replay accepted recipients when
	// a connection ends ambiguously, or when a worker loses its lease.
	for _, target := range targets {
		if checkpoint != nil {
			if err := checkpoint(result); err != nil {
				return result, err
			}
		}
		if req.SendSiteMessage {
			if err := createBroadcastSiteMessage(req, target, now, batchID, baseURL); err != nil {
				result.recordFailure(target.Id, "inbox")
			} else {
				result.SiteMessageSent++
			}
		}
		if req.SendEmail {
			email := strings.TrimSpace(target.Email)
			if _, err := mail.ParseAddress(email); err != nil || email == "" {
				result.Skipped++
			} else if err := send(req.Subject, email, renderMailBroadcastContent(req, target, baseURL)); err != nil {
				result.recordFailure(target.Id, "email")
			} else {
				result.Sent++
			}
		}
		result.Processed++
	}
	return result, nil
}

func (result *mailBroadcastResult) recordFailure(userID int, channel string) {
	result.Failed++
	if len(result.Failures) < 20 {
		result.Failures = append(result.Failures, fmt.Sprintf("#%d · %s", userID, channel))
	}
}
