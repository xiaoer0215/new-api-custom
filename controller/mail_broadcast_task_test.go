/*
Copyright (C) 2023-2026 QuantumNous
*/
package controller

import (
	"bytes"
	"context"
	"errors"
	"math"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type broadcastResponse struct {
	Success bool
	Message string
	Data    *mailBroadcastProgress
}

func TestMailBroadcastPreviewMatchesDeliveryAudience(t *testing.T) {
	broadcastFixture(t)
	now := common.GetTimestamp()
	require.NoError(t, model.LOG_DB.Create(&[]model.Log{
		{UserId: 3, Type: model.LogTypeConsume, CreatedAt: now - 200},
		{UserId: 3, Type: model.LogTypeConsume, CreatedAt: now},
		{UserId: 2, Type: model.LogTypeConsume, CreatedAt: now - 100},
		{UserId: 4, Type: model.LogTypeConsume, CreatedAt: now - 32*86400},
		{UserId: 5, Type: model.LogTypeConsume, CreatedAt: now},
	}).Error)
	for _, tc := range []struct {
		audience model.MailBroadcastAudience
		want     []int
	}{
		{model.MailBroadcastAudience{Mode: "all", SkipZeroBalance: true}, []int{2, 3, 4}},
		{model.MailBroadcastAudience{Mode: "range", IDFrom: 5, IDTo: 3}, []int{3, 4}},
		{model.MailBroadcastAudience{Mode: "ids", IDsText: "4,2-550,3"}, []int{2, 3, 4}},
		{model.MailBroadcastAudience{Mode: "recent", RecentDays: 30}, []int{3, 2}},
	} {
		t.Run(tc.audience.Mode, func(t *testing.T) {
			all, count, err := tc.audience.Targets(1, 0)
			require.NoError(t, err)
			require.Len(t, all, len(tc.want))
			require.Equal(t, int64(len(tc.want)), count)
			for i, id := range tc.want {
				preview, total, err := tc.audience.Targets(i+1, 1)
				require.NoError(t, err)
				assert.Equal(t, count, total)
				assert.Equal(t, all[i:i+1], preview)
				assert.Equal(t, id, all[i].Id)
			}
			empty, total, err := tc.audience.Targets(math.MaxInt, 100)
			require.NoError(t, err)
			assert.Empty(t, empty)
			assert.Equal(t, count, total)
		})
	}
}

func broadcastFixture(t *testing.T) MailBroadcastRequest {
	t.Helper()
	db := consoleTestDB(t)
	require.NoError(t, db.AutoMigrate(&model.SystemTask{}, &model.SystemTaskLock{}, &model.SiteMessage{}))
	users := []model.User{
		{Id: 1, Username: "sender", Role: common.RoleAdminUser},
		{Id: 2, Username: "first", Email: "first@example.test", Quota: 100},
		{Id: 3, Username: "second", Email: "second@example.test", Quota: 100},
		{Id: 4, Username: "no-mail", Quota: 100},
		{Id: 5, Username: "disabled", Email: "disabled@example.test", Status: common.UserStatusDisabled},
	}
	for i := range users {
		users[i].AffCode = users[i].Username
	}
	require.NoError(t, db.Create(&users).Error)
	return MailBroadcastRequest{RequestID: strings.Repeat("a", 32), Mode: "ids", IdsText: "2-5,3", Subject: "Private template",
		Content: "Hello {{name}}", SendEmail: true, SendSiteMessage: true}
}

func submitBroadcast(t *testing.T, req MailBroadcastRequest) broadcastResponse {
	t.Helper()
	body, err := common.Marshal(req)
	require.NoError(t, err)
	response := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(response)
	c.Set("id", 1)
	c.Request = httptest.NewRequest(http.MethodPost, "/api/user/mail_broadcast/send", bytes.NewReader(body))
	AdminSendMailBroadcast(c)
	var res broadcastResponse
	require.NoError(t, common.Unmarshal(response.Body.Bytes(), &res))
	return res
}

func broadcastStatus(t *testing.T, owner int, reqID string) *mailBroadcastProgress {
	t.Helper()
	response := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(response)
	c.Set("id", owner)
	c.Params = gin.Params{{Key: "request_id", Value: reqID}}
	c.Request = httptest.NewRequest(http.MethodGet, "/api/user/mail_broadcast/progress/"+reqID, nil)
	AdminMailBroadcastProgress(c)
	var res broadcastResponse
	require.NoError(t, common.Unmarshal(response.Body.Bytes(), &res))
	require.True(t, res.Success, res.Message)
	assert.NotContains(t, response.Body.String(), "@example.test")
	assert.NotContains(t, response.Body.String(), "Private template")
	return res.Data
}

func claimBroadcast(t *testing.T, req MailBroadcastRequest) *model.SystemTask {
	t.Helper()
	id := mailBroadcastTaskID(1, req.RequestID)
	task, err := model.GetSystemTaskByTaskID(id)
	require.NoError(t, err)
	require.NotNil(t, task)
	assert.Nil(t, task.ToResponse().Payload)
	job, ok, err := model.ClaimSystemTask(task.ID, model.SystemTaskTypeMailBroadcast, "worker", common.GetTimestamp()+60)
	require.NoError(t, err)
	require.True(t, ok)
	stored, err := model.GetSystemTaskByTaskID(id)
	require.NoError(t, err)
	require.NotNil(t, stored)
	assert.Empty(t, stored.Payload)
	return job
}

func TestMailBroadcastDeliveryIsAsynchronousScopedAndIdempotent(t *testing.T) {
	req := broadcastFixture(t)
	res := submitBroadcast(t, req)
	require.True(t, res.Success, res.Message)
	require.NotNil(t, res.Data)
	assert.Equal(t, model.SystemTaskStatusPending, res.Data.Status)
	assert.Equal(t, req.RequestID, res.Data.RequestID)
	assert.Equal(t, res, submitBroadcast(t, req))
	assert.Nil(t, broadcastStatus(t, 2, req.RequestID))
	conflict := req
	conflict.RequestID = strings.Repeat("b", 32)
	assert.False(t, submitBroadcast(t, conflict).Success)

	sub := common.SubscribeConsoleEvents(2, false)
	t.Cleanup(sub.Close)
	job := claimBroadcast(t, req)
	var sent []string
	handler := mailBroadcastHandler{send: func(subject, receiver, content string) error {
		assert.Equal(t, req.Subject, subject)
		sent = append(sent, receiver)
		if receiver == "second@example.test" {
			return errors.New("private provider error for second@example.test")
		}
		assert.Equal(t, "Hello first", content)
		current := broadcastStatus(t, 1, req.RequestID)
		require.NotNil(t, current)
		assert.Equal(t, model.SystemTaskStatusRunning, current.Status)
		assert.Equal(t, 3, current.Matched)
		return nil
	}}
	handler.Run(context.Background(), job, "worker")
	assert.Equal(t, []string{"first@example.test", "second@example.test"}, sent)
	final := broadcastStatus(t, 1, req.RequestID)
	require.NotNil(t, final)
	assert.Equal(t, model.SystemTaskStatusSucceeded, final.Status)
	assert.Equal(t, mailBroadcastResult{Matched: 3, Processed: 3, Sent: 1, Failed: 1, Skipped: 1, SiteMessageSent: 3, Failures: []string{"#3 · email"}}, final.mailBroadcastResult)
	assert.Equal(t, final, submitBroadcast(t, req).Data)
	var inbox []model.SiteMessage
	require.NoError(t, model.DB.Order("user_id asc").Find(&inbox).Error)
	require.Len(t, inbox, 3)
	assert.Equal(t, "Hello first", inbox[0].ContentZh)
	assert.Equal(t, "Hello no-mail", inbox[2].ContentEn)
	assert.Contains(t, sub.Take(), common.ConsoleMessages)
	var count int64
	require.NoError(t, model.DB.Model(&model.SystemTask{}).Count(&count).Error)
	assert.Equal(t, int64(1), count)
}

func TestMailBroadcastStopsBeforeTheNextRecipient(t *testing.T) {
	for _, scenario := range []string{"permission revoked", "cancelled", "no recipients"} {
		t.Run(scenario, func(t *testing.T) {
			req := broadcastFixture(t)
			if scenario == "no recipients" {
				req.IdsText = "5"
			}
			require.True(t, submitBroadcast(t, req).Success)
			job := claimBroadcast(t, req)
			if scenario == "permission revoked" {
				require.NoError(t, model.DB.Model(&model.User{}).Where("id = ?", 1).Update("role", common.RoleCommonUser).Error)
			}
			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()
			var calls int
			handler := mailBroadcastHandler{send: func(_, _, _ string) error {
				calls++
				cancel()
				return nil
			}}
			handler.Run(ctx, job, "worker")
			res := broadcastStatus(t, 1, req.RequestID)
			require.NotNil(t, res)
			assert.Equal(t, model.SystemTaskStatusFailed, res.Status)
			expected := 0
			if scenario == "cancelled" {
				expected = 1
			}
			assert.Equal(t, expected, calls)
			assert.Equal(t, expected, res.Processed)
			assert.Equal(t, expected, res.SiteMessageSent)
			if scenario == "no recipients" {
				assert.Equal(t, "No recipients matched", res.Message)
			}
		})
	}
}

func TestMailBroadcastValidationAndDryRunDoNotEnqueue(t *testing.T) {
	req := broadcastFixture(t)
	req.DryRun = true
	preview := submitBroadcast(t, req)
	require.True(t, preview.Success)
	require.NotNil(t, preview.Data)
	assert.Equal(t, 3, preview.Data.Matched)
	assert.Zero(t, preview.Data.Sent)
	req.DryRun = false
	for _, mutate := range []func(*MailBroadcastRequest){
		func(r *MailBroadcastRequest) { r.RequestID = "bad-id" },
		func(r *MailBroadcastRequest) { r.Mode = "unexpected" },
		func(r *MailBroadcastRequest) { r.Content = strings.Repeat("界", 22000) },
		func(r *MailBroadcastRequest) { r.SendEmail = false; r.SendSiteMessage = false },
	} {
		bad := req
		mutate(&bad)
		assert.False(t, submitBroadcast(t, bad).Success)
	}
	var count int64
	require.NoError(t, model.DB.Model(&model.SystemTask{}).Count(&count).Error)
	assert.Zero(t, count)
	require.NoError(t, model.DB.Model(&model.SiteMessage{}).Count(&count).Error)
	assert.Zero(t, count)
}
