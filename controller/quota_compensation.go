/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.
*/
package controller

import (
	"errors"
	"math"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/gin-gonic/gin"
	"github.com/shopspring/decimal"
	"gorm.io/gorm/clause"
)

const quotaCompensationCandidateLimit = 500

var compensationRoutePattern = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$`)

type quotaCompensationRequest struct {
	Mode               string   `json:"mode"`
	TargetGroup        string   `json:"target_group"`
	SystemGroup        string   `json:"system_group"`
	Reason             string   `json:"reason"`
	ExpiresAt          int64    `json:"expires_at"`
	RPM                int      `json:"rpm"`
	RequestConcurrency int      `json:"request_concurrency"`
	BatchID            string   `json:"batch_id"`
	Start              int64    `json:"start"`
	End                int64    `json:"end"`
	Groups             []string `json:"groups"`
	Multiplier         float64  `json:"multiplier"`
	RatePerSec         int      `json:"rate_per_sec"`
	Concurrency        int      `json:"concurrency"`
}

type quotaCompensationResult struct {
	UserID   int    `json:"user_id"`
	Username string `json:"username"`
	Group    string `json:"group"`
	Used     int64  `json:"used"`
	Grant    int    `json:"grant"`
	Error    string `json:"error,omitempty"`
}

func normalizeQuotaCompensationRequest(c *gin.Context) (quotaCompensationRequest, error) {
	var req quotaCompensationRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		return req, err
	}
	if req.Mode == "" {
		req.Mode = "credits"
	}
	if req.Mode != "credits" && req.Mode != "group" {
		return req, errors.New("Invalid parameters")
	}
	if req.Mode == "group" {
		if !compensationRoutePattern.MatchString(req.TargetGroup) || req.TargetGroup == "auto" || ratio_setting.ContainsGroupRatio(req.TargetGroup) || !ratio_setting.ContainsGroupRatio(req.SystemGroup) || req.SystemGroup == "auto" || len(req.Reason) > 500 || req.ExpiresAt <= common.GetTimestamp() || req.ExpiresAt > common.GetTimestamp()+365*86400 || req.RPM < 0 || req.RPM > 100000 || req.RequestConcurrency < 0 || req.RequestConcurrency > 1000 {
			return req, errors.New("Invalid parameters")
		}
	}
	// Issuance pacing is internal. The configurable limits apply to API requests only.
	req.RatePerSec, req.Concurrency = 20, 2
	if req.Start <= 0 || req.End <= req.Start || req.End-req.Start > int64((90*24*time.Hour).Seconds()) {
		return req, errors.New("invalid time range")
	}
	if math.IsNaN(req.Multiplier) || math.IsInf(req.Multiplier, 0) || req.Multiplier <= 0 || req.Multiplier > 10 {
		return req, errors.New("multiplier must be greater than 0 and at most 10")
	}
	if req.RatePerSec < 1 || req.RatePerSec > 50 || req.Concurrency < 1 || req.Concurrency > 20 {
		return req, errors.New("rate or concurrency is out of range")
	}
	if len(req.Groups) > 50 {
		return req, errors.New("too many groups")
	}
	seen := make(map[string]struct{}, len(req.Groups))
	for i := range req.Groups {
		req.Groups[i] = strings.TrimSpace(req.Groups[i])
		if req.Groups[i] == "" || len(req.Groups[i]) > 64 {
			return req, errors.New("invalid group")
		}
		if _, exists := seen[req.Groups[i]]; exists {
			return req, errors.New("duplicate group")
		}
		seen[req.Groups[i]] = struct{}{}
	}
	return req, nil
}

func quotaCompensationCandidates(req quotaCompensationRequest, operatorRole int) ([]model.QuotaCompensationCandidate, error) {
	rows, err := model.GetQuotaCompensationCandidates(req.Start, req.End, req.Groups, quotaCompensationCandidateLimit, operatorRole)
	if err != nil || req.Mode != "group" {
		return rows, err
	}
	eligible := make([]model.QuotaCompensationCandidate, 0, len(rows))
	for _, row := range rows {
		if service.GroupInUserUsableGroups(row.Group, req.SystemGroup) {
			eligible = append(eligible, row)
		}
	}
	return eligible, nil
}

func quotaCompensationGrant(used int64, multiplier float64) (int, error) {
	quota, err := common.WalletQuotaFromDecimalStrict(decimal.NewFromInt(used).Mul(decimal.NewFromFloat(multiplier)))
	if err != nil || quota <= 0 {
		return 0, errors.New("calculated quota is outside the allowed range")
	}
	return quota, nil
}

func PreviewQuotaCompensation(c *gin.Context) {
	req, err := normalizeQuotaCompensationRequest(c)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	candidates, err := quotaCompensationCandidates(req, c.GetInt("role"))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	results := make([]quotaCompensationResult, 0, len(candidates))
	total := int64(0)
	for _, candidate := range candidates {
		grant, grantErr := 0, error(nil)
		if req.Mode == "credits" {
			grant, grantErr = quotaCompensationGrant(candidate.Used, req.Multiplier)
		}
		if grantErr != nil {
			common.ApiError(c, grantErr)
			return
		}
		total += int64(grant)
		results = append(results, quotaCompensationResult{
			UserID: candidate.UserID, Username: candidate.Username, Group: candidate.Group,
			Used: candidate.Used, Grant: grant,
		})
	}
	common.ApiSuccess(c, gin.H{"users": results, "count": len(results), "total_quota": total})
}

func ExecuteQuotaCompensation(c *gin.Context) {
	req, err := normalizeQuotaCompensationRequest(c)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if len(req.BatchID) < 16 || len(req.BatchID) > 64 {
		common.ApiError(c, errors.New("invalid batch id"))
		return
	}
	candidates, err := quotaCompensationCandidates(req, c.GetInt("role"))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if len(candidates) == 0 {
		common.ApiError(c, errors.New("no eligible users found"))
		return
	}
	run := model.QuotaCompensationRun{
		BatchID: req.BatchID, OperatorID: c.GetInt("id"), CreatedAt: common.GetTimestamp(), Status: "processing",
	}
	reserve := model.DB.Clauses(clause.OnConflict{DoNothing: true}).Create(&run)
	if reserve.Error != nil {
		common.ApiError(c, reserve.Error)
		return
	}
	if reserve.RowsAffected != 1 {
		common.ApiError(c, errors.New("this compensation batch has already been submitted"))
		return
	}
	results := make([]quotaCompensationResult, len(candidates))
	operatorRole := c.GetInt("role")
	callerIP := c.ClientIP()
	jobs := make(chan int)
	var workers sync.WaitGroup
	for i := 0; i < req.Concurrency; i++ {
		workers.Add(1)
		go func() {
			defer workers.Done()
			for index := range jobs {
				candidate := candidates[index]
				grant, grantErr := 0, error(nil)
				if req.Mode == "credits" {
					grant, grantErr = quotaCompensationGrant(candidate.Used, req.Multiplier)
				}
				result := quotaCompensationResult{
					UserID: candidate.UserID, Username: candidate.Username, Group: candidate.Group,
					Used: candidate.Used, Grant: grant,
				}
				if grantErr == nil {
					if req.Mode == "group" {
						grantErr = model.GrantGroupCompensation(&model.GroupCompensation{UserID: candidate.UserID, TargetGroup: req.TargetGroup, SystemGroup: req.SystemGroup, Reason: req.Reason, Ratio: req.Multiplier, ExpiresAt: req.ExpiresAt, RPM: req.RPM, Concurrency: req.RequestConcurrency, BatchID: req.BatchID}, operatorRole)
					} else {
						grantErr = model.GrantCompensationCredits(candidate.UserID, operatorRole, grant, req.BatchID)
					}
				}
				if grantErr != nil {
					result.Error = grantErr.Error()
				} else if req.Mode == "group" {
					model.RecordTopupOperationLog(candidate.UserID, "Temporary group compensation granted", callerIP, "admin", "admin", "group.compensation", map[string]any{"batch_id": req.BatchID, "group": req.TargetGroup, "system_group": req.SystemGroup, "ratio": req.Multiplier, "expires_at": req.ExpiresAt, "reason": req.Reason})
				} else {
					model.RecordTopupOperationLog(candidate.UserID,
						"Service outage compensation", callerIP, "admin", "admin",
						"quota.compensation", map[string]any{"batch_id": req.BatchID, "quota": grant, "multiplier": req.Multiplier})
				}
				results[index] = result
			}
		}()
	}
	interval := time.Second / time.Duration(req.RatePerSec)
	if interval < time.Millisecond {
		interval = time.Millisecond
	}
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for index := range candidates {
		<-ticker.C
		jobs <- index
	}
	close(jobs)
	workers.Wait()
	var granted, failed int
	failedUserIDs := make([]int, 0)
	for _, result := range results {
		if result.Error != "" {
			failed++
			failedUserIDs = append(failedUserIDs, result.UserID)
		} else {
			granted++
		}
	}
	completedAt := common.GetTimestamp()
	if err := model.DB.Model(&run).Updates(map[string]any{
		"completed_at": completedAt, "status": "completed", "granted": granted, "failed": failed,
	}).Error; err != nil {
		common.SysError("failed to finalize quota compensation batch " + req.BatchID + ": " + err.Error())
	}
	model.RecordOperationAuditLog(c.GetInt("id"), c.GetInt("role"), "Executed bulk quota compensation",
		callerIP, "user.quota_compensation", map[string]any{
			"batch_id": req.BatchID, "groups": req.Groups, "start": req.Start, "end": req.End,
			"multiplier": req.Multiplier, "rate_per_sec": req.RatePerSec,
			"concurrency": req.Concurrency, "granted_users": granted, "failed_users": failed,
			"failed_user_ids": failedUserIDs,
			"mode":            req.Mode, "target_group": req.TargetGroup, "system_group": req.SystemGroup, "expires_at": req.ExpiresAt, "rpm": req.RPM, "request_concurrency": req.RequestConcurrency, "reason": req.Reason,
		}, &model.AuditAdminInfo{AdminID: c.GetInt("id"), AdminUsername: c.GetString("username"), AdminRole: operatorRole},
		&model.AuditRequestInfo{Method: c.Request.Method, Route: c.FullPath(), Status: http.StatusOK, Success: failed == 0}, c)
	common.ApiSuccess(c, gin.H{"batch_id": req.BatchID, "granted": granted, "failed": failed, "results": results})
}

func GetSelfCompensation(c *gin.Context) {
	groups, err := model.ActiveGroupCompensations(c.GetInt("id"))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	receipts, err := model.RecentCompensationReceipts(c.GetInt("id"))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"groups": groups, "receipts": receipts})
}

func ClaimCompensationToken(c *gin.Context) {
	var request struct {
		Name string `json:"name"`
	}
	if err := c.ShouldBindJSON(&request); err != nil {
		common.ApiError(c, err)
		return
	}
	compensationID, err := strconv.Atoi(c.Param("compensation_id"))
	if err != nil || compensationID <= 0 || len(strings.TrimSpace(request.Name)) == 0 || len(request.Name) > 50 {
		common.ApiErrorT(c, "Token name is too long")
		return
	}
	count, err := model.CountUserTokens(c.GetInt("id"))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if count >= int64(operation_setting.GetMaxUserTokens()) {
		common.ApiErrorT(c, "Maximum number of tokens reached ({{max}})", map[string]any{"max": operation_setting.GetMaxUserTokens()})
		return
	}
	key, err := common.GenerateKey()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	token := &model.Token{Name: strings.TrimSpace(request.Name), Key: key, Status: common.TokenStatusEnabled, AllowUserQuotaQuery: false}
	if err = model.ClaimGroupCompensationToken(c.GetInt("id"), compensationID, token); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"id": token.Id, "name": token.Name, "key": token.Key, "group": token.Group, "expired_time": token.ExpiredTime})
}

func ListGroupCompensationGrants(c *gin.Context) {
	grants, err := model.ListGroupCompensations(c.Query("batch_id"), 1000)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"items": grants})
}

func EndGroupCompensationByID(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil || id <= 0 {
		common.ApiError(c, errors.New("invalid compensation id"))
		return
	}
	grant, err := model.GetGroupCompensation(id)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if err = model.EndGroupCompensation(id, common.GetTimestamp()); err != nil {
		common.ApiError(c, err)
		return
	}
	model.RecordTopupOperationLog(grant.UserID, "Temporary group compensation ended", c.ClientIP(), "admin", "admin", "group.compensation.end", map[string]any{"batch_id": grant.BatchID, "group": grant.TargetGroup})
	common.ApiSuccess(c, gin.H{"ended": 1})
}

func EndGroupCompensationBatch(c *gin.Context) {
	batchID := c.Param("batch_id")
	if batchID == "" {
		common.ApiError(c, errors.New("invalid compensation batch"))
		return
	}
	grants, err := model.EndGroupCompensationsByBatch(batchID, common.GetTimestamp())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	for _, grant := range grants {
		model.RecordTopupOperationLog(grant.UserID, "Temporary group compensation ended", c.ClientIP(), "admin", "admin", "group.compensation.end", map[string]any{"batch_id": grant.BatchID, "group": grant.TargetGroup})
	}
	common.ApiSuccess(c, gin.H{"ended": len(grants)})
}
