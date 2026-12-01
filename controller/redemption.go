package controller

import (
	"bytes"
	"encoding/csv"
	"io"
	"net/http"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

func GetAllRedemptions(c *gin.Context) {
	pageInfo := common.GetPageQuery(c)
	redemptions, total, err := model.GetAllRedemptions(pageInfo.GetStartIdx(), pageInfo.GetPageSize())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	pageInfo.SetTotal(int(total))
	pageInfo.SetItems(redemptions)
	common.ApiSuccess(c, pageInfo)
	return
}

func SearchRedemptions(c *gin.Context) {
	keyword := c.Query("keyword")
	status := c.Query("status")
	batchID := strings.TrimSpace(c.Query("batch_id"))
	pageInfo := common.GetPageQuery(c)
	redemptions, total, err := model.SearchRedemptions(keyword, status, batchID, pageInfo.GetStartIdx(), pageInfo.GetPageSize())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	pageInfo.SetTotal(int(total))
	pageInfo.SetItems(redemptions)
	common.ApiSuccess(c, pageInfo)
	return
}

func GetRedemptionBatches(c *gin.Context) {
	batches, err := model.GetRedemptionBatches()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, batches)
}

func ExportRedemptionBatch(c *gin.Context) {
	batchID := strings.TrimSpace(c.Param("batch_id"))
	content, err := model.ExportRedemptionBatch(batchID)
	if err != nil {
		common.ApiErrorT(c, "Unable to export redemption batch")
		return
	}
	c.Header("Content-Disposition", "attachment; filename=redemption-batch-"+batchID+".csv")
	c.Data(http.StatusOK, "text/csv; charset=utf-8", append([]byte{0xEF, 0xBB, 0xBF}, content...))
}

func PreviewRedemption(c *gin.Context) {
	var request struct {
		Key string `json:"key" binding:"required"`
	}
	if err := c.ShouldBindJSON(&request); err != nil {
		common.ApiErrorT(c, "Redemption code is required")
		return
	}
	browserID, ipHash, deviceHash := middleware.GetRedemptionIdentity(c, c.GetHeader("X-Device-Fingerprint"))
	preview, err := model.PreviewRedemption(request.Key, c.GetInt("id"), model.RedemptionIdentity{BrowserID: browserID, IP: ipHash, DeviceFingerprint: deviceHash})
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, preview)
}

func UpdateRedemptionBatchStatus(c *gin.Context) {
	var request struct {
		BatchID string `json:"batch_id" binding:"required"`
		Status  int    `json:"status" binding:"required"`
		Reason  string `json:"reason"`
	}
	if err := c.ShouldBindJSON(&request); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	count, err := model.SetRedemptionBatchStatus(strings.TrimSpace(request.BatchID), request.Status, c.GetInt("id"), request.Reason)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAudit(c, "redemption.batch_status", map[string]any{"batch_id": request.BatchID, "status": request.Status, "count": count, "reason": request.Reason})
	common.ApiSuccess(c, count)
}

func DeleteRedemptionBatchByID(c *gin.Context) {
	batchID := strings.TrimSpace(c.Param("batch_id"))
	count, err := model.DeleteRedemptionBatchByID(batchID)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAudit(c, "redemption.batch_delete", map[string]any{"batch_id": batchID, "count": count})
	common.ApiSuccess(c, count)
}

func ListRedemptionRiskEvents(c *gin.Context) {
	page := common.GetPageQuery(c)
	rows, total, err := model.GetRedemptionRiskEvents(c.Query("keyword"), c.Query("batch_id"), page.GetStartIdx(), page.GetPageSize())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	page.SetTotal(int(total))
	page.SetItems(rows)
	common.ApiSuccess(c, page)
}

func ListRedemptionAuditLogs(c *gin.Context) {
	page := common.GetPageQuery(c)
	userID, _ := strconv.Atoi(c.Query("user_id"))
	rows, total, err := model.GetRedemptionAuditLogs(userID, c.Query("keyword"), page.GetStartIdx(), page.GetPageSize())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	page.SetTotal(int(total))
	page.SetItems(rows)
	common.ApiSuccess(c, page)
}

func ReviewRedemptionRiskEvent(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil || id <= 0 {
		common.ApiErrorT(c, "Invalid risk event ID")
		return
	}
	var request struct {
		Allow  bool   `json:"allow"`
		Reason string `json:"reason"`
	}
	if err := c.ShouldBindJSON(&request); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	if err := model.ReviewRedemptionRiskEvent(id, c.GetInt("id"), request.Allow, request.Reason); err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAudit(c, "redemption.risk_review", map[string]any{"event_id": id, "allow": request.Allow, "reason": request.Reason})
	common.ApiSuccess(c, true)
}

func ImportRedemptionCSV(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 5<<20)
	file, headerInfo, err := c.Request.FormFile("file")
	if err != nil {
		common.ApiErrorT(c, "CSV file is required")
		return
	}
	defer file.Close()
	var input io.Reader = io.LimitReader(file, 5<<20)
	if strings.HasSuffix(strings.ToLower(headerInfo.Filename), ".xlsx") {
		data, err := io.ReadAll(input)
		if err != nil {
			common.ApiError(c, err)
			return
		}
		converted, err := redemptionSpreadsheetCSV(data)
		if err != nil {
			common.ApiError(c, err)
			return
		}
		input = bytes.NewReader(converted)
	}
	reader := csv.NewReader(input)
	reader.FieldsPerRecord = -1
	header, err := reader.Read()
	if err != nil {
		common.ApiErrorT(c, "Invalid CSV header")
		return
	}
	columns := map[string]int{}
	for i, name := range header {
		columns[strings.ToLower(strings.TrimSpace(strings.TrimPrefix(name, "\uFEFF")))] = i
	}
	if _, ok := columns["code"]; !ok {
		if _, ok = columns["key"]; !ok {
			common.ApiErrorT(c, "CSV must include a code or key column")
			return
		}
	}
	batchID := strings.ReplaceAll(common.GetUUID(), "-", "")
	rows := make([]model.Redemption, 0, 256)
	for len(rows) < 1000 {
		record, readErr := reader.Read()
		if readErr == io.EOF {
			break
		}
		if readErr != nil {
			common.ApiErrorT(c, "Malformed CSV row")
			return
		}
		get := func(name string) string {
			i, exists := columns[name]
			if !exists || i >= len(record) {
				return ""
			}
			return strings.TrimSpace(record[i])
		}
		key := get("code")
		if key == "" {
			key = get("key")
		}
		if len(key) < 16 || len(key) > 32 {
			common.ApiErrorT(c, "CSV contains an invalid code")
			return
		}
		quota, parseErr := strconv.Atoi(get("quota"))
		if parseErr != nil || quota <= 0 || int64(quota) > 2147483647 {
			common.ApiErrorT(c, "CSV contains an invalid quota")
			return
		}
		name := get("name")
		if name == "" {
			name = "Imported"
		}
		if utf8.RuneCountInString(name) > 20 {
			common.ApiErrorT(c, "CSV name exceeds 20 characters")
			return
		}
		row := model.Redemption{UserId: c.GetInt("id"), Key: key, Name: name, Quota: quota, Status: common.RedemptionCodeStatusEnabled, CreatedTime: common.GetTimestamp(), BatchId: batchID, BatchNote: get("batch_note"), AllowedGroups: get("allowed_groups"), Campaign: get("campaign")}
		for field, target := range map[string]*int64{"expired_time": &row.ExpiredTime, "starts_time": &row.StartsTime, "min_created_time": &row.MinCreatedTime} {
			if value := get(field); value != "" {
				parsed, err := strconv.ParseInt(value, 10, 64)
				if err != nil || parsed < 0 {
					common.ApiErrorT(c, "Invalid parameters")
					return
				}
				*target = parsed
			}
		}
		for field, target := range map[string]*int{"restriction_type": &row.RestrictionType, "limit_days": &row.LimitDays, "min_balance": &row.MinBalance, "min_consumption": &row.MinConsumption, "account_limit": &row.AccountLimit, "ip_limit": &row.IPLimit, "device_limit": &row.DeviceLimit} {
			if value := get(field); value != "" {
				parsed, err := strconv.Atoi(value)
				if err != nil || parsed < 0 {
					common.ApiErrorT(c, "Invalid parameters")
					return
				}
				*target = parsed
			}
		}
		if err := model.ValidateRedemptionSettings(&row); err != nil {
			common.ApiErrorT(c, err.Error())
			return
		}
		if row.RestrictionType != 0 && (row.RestrictionType != 1 || row.Campaign == "" || len([]rune(row.Campaign)) > 80 || row.LimitDays < 1 || row.LimitDays > 365) {
			common.ApiErrorT(c, "Invalid redemption restriction type")
			return
		}
		rows = append(rows, row)
	}
	if len(rows) == 0 {
		common.ApiErrorT(c, "CSV contains no redemption codes")
		return
	}
	if _, err := reader.Read(); err != io.EOF {
		common.ApiErrorT(c, "CSV exceeds 1000 codes")
		return
	}
	if err := model.DB.Transaction(func(tx *gorm.DB) error { return tx.Create(&rows).Error }); err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAudit(c, "redemption.import", map[string]any{"batch_id": batchID, "count": len(rows)})
	common.ApiSuccess(c, gin.H{"batch_id": batchID, "count": len(rows)})
}

func BulkUpdateRedemptions(c *gin.Context) {
	var request struct {
		IDs      []int  `json:"ids" binding:"required,min=1,max=1000,dive,gt=0"`
		Action   string `json:"action" binding:"required"`
		Value    int64  `json:"value"`
		Campaign string `json:"campaign"`
		Days     int    `json:"days"`
		Reason   string `json:"reason"`
	}
	if err := c.ShouldBindJSON(&request); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	count, err := model.BulkUpdateRedemptions(request.IDs, request.Action, request.Value, request.Campaign, request.Days, request.Reason, c.GetInt("id"))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAudit(c, "redemption.bulk_update", map[string]any{"action": request.Action, "count": count, "requested": len(request.IDs), "value": request.Value, "campaign": request.Campaign, "days": request.Days, "reason": request.Reason})
	common.ApiSuccess(c, count)
}

func GetRedemption(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	redemption, err := model.GetRedemptionById(id)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    redemption,
	})
	return
}

func AddRedemption(c *gin.Context) {
	if !operation_setting.IsPaymentComplianceConfirmed() {
		common.ApiErrorI18n(c, i18n.MsgPaymentComplianceRequired)
		return
	}

	redemption := model.Redemption{}
	err := c.ShouldBindJSON(&redemption)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if utf8.RuneCountInString(redemption.Name) == 0 || utf8.RuneCountInString(redemption.Name) > 20 {
		common.ApiErrorI18n(c, i18n.MsgRedemptionNameLength)
		return
	}
	if redemption.Count <= 0 {
		common.ApiErrorI18n(c, i18n.MsgRedemptionCountPositive)
		return
	}
	if err := model.ValidateRedemptionSettings(&redemption); err != nil {
		common.ApiErrorT(c, err.Error())
		return
	}
	if redemption.Count > 100 {
		common.ApiErrorI18n(c, i18n.MsgRedemptionCountMax)
		return
	}
	if redemption.RestrictionType == 0 {
		redemption.Campaign = ""
		redemption.LimitDays = 0
	} else if redemption.RestrictionType == 1 {
		redemption.Campaign = strings.TrimSpace(redemption.Campaign)
		if utf8.RuneCountInString(redemption.Campaign) == 0 || utf8.RuneCountInString(redemption.Campaign) > 80 {
			common.ApiErrorT(c, "Campaign name must be between 1 and 80 characters")
			return
		}
		if redemption.LimitDays < 1 || redemption.LimitDays > 365 {
			common.ApiErrorT(c, "Restriction period must be between 1 and 365 days")
			return
		}
	} else {
		common.ApiErrorT(c, "Invalid redemption restriction type")
		return
	}
	if valid, msg := validateExpiredTime(c, redemption.ExpiredTime); !valid {
		c.JSON(http.StatusOK, gin.H{"success": false, "message": msg})
		return
	}
	var keys []string
	rows := make([]model.Redemption, 0, redemption.Count)
	batchID := strings.ReplaceAll(common.GetUUID(), "-", "")
	for i := 0; i < redemption.Count; i++ {
		key := common.GetUUID()
		cleanRedemption := model.Redemption{
			UserId:          c.GetInt("id"),
			Name:            redemption.Name,
			Key:             key,
			CreatedTime:     common.GetTimestamp(),
			Quota:           redemption.Quota,
			ExpiredTime:     redemption.ExpiredTime,
			StartsTime:      redemption.StartsTime,
			BatchNote:       redemption.BatchNote,
			AllowedGroups:   redemption.AllowedGroups,
			MinCreatedTime:  redemption.MinCreatedTime,
			MinBalance:      redemption.MinBalance,
			MinConsumption:  redemption.MinConsumption,
			AccountLimit:    redemption.AccountLimit,
			IPLimit:         redemption.IPLimit,
			DeviceLimit:     redemption.DeviceLimit,
			RestrictionType: redemption.RestrictionType,
			Campaign:        redemption.Campaign,
			LimitDays:       redemption.LimitDays,
			BatchId:         batchID,
		}
		rows = append(rows, cleanRedemption)
		keys = append(keys, key)
	}
	if err := model.DB.Transaction(func(tx *gorm.DB) error { return tx.Create(&rows).Error }); err != nil {
		common.ApiErrorI18n(c, i18n.MsgRedemptionCreateFailed)
		return
	}
	recordManageAudit(c, "redemption.create", map[string]any{
		"name":             redemption.Name,
		"count":            redemption.Count,
		"quota":            logger.LogQuota(redemption.Quota),
		"restriction_type": redemption.RestrictionType,
		"campaign":         redemption.Campaign,
		"limit_days":       redemption.LimitDays,
		"batch_id":         batchID,
	})
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    keys,
	})
	return
}

func DeleteRedemption(c *gin.Context) {
	id, _ := strconv.Atoi(c.Param("id"))
	err := model.DeleteRedemptionById(id)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAudit(c, "redemption.delete", map[string]any{"redemption_id": id})
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
	})
	return
}

func UpdateRedemption(c *gin.Context) {
	statusOnly := c.Query("status_only")
	redemption := model.Redemption{}
	err := c.ShouldBindJSON(&redemption)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	cleanRedemption, err := model.GetRedemptionById(redemption.Id)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if statusOnly == "" {
		if err := model.ValidateRedemptionSettings(&redemption); err != nil {
			common.ApiErrorT(c, err.Error())
			return
		}
		if valid, msg := validateExpiredTime(c, redemption.ExpiredTime); !valid {
			c.JSON(http.StatusOK, gin.H{"success": false, "message": msg})
			return
		}
		// If you add more fields, please also update redemption.Update()
		cleanRedemption.Name = redemption.Name
		cleanRedemption.Quota = redemption.Quota
		cleanRedemption.ExpiredTime = redemption.ExpiredTime
		cleanRedemption.StartsTime = redemption.StartsTime
		cleanRedemption.BatchNote = redemption.BatchNote
		cleanRedemption.AllowedGroups = redemption.AllowedGroups
		cleanRedemption.MinCreatedTime = redemption.MinCreatedTime
		cleanRedemption.MinBalance = redemption.MinBalance
		cleanRedemption.MinConsumption = redemption.MinConsumption
		cleanRedemption.AccountLimit = redemption.AccountLimit
		cleanRedemption.IPLimit = redemption.IPLimit
		cleanRedemption.DeviceLimit = redemption.DeviceLimit
	}
	if statusOnly != "" {
		if redemption.Status != common.RedemptionCodeStatusEnabled && redemption.Status != common.RedemptionCodeStatusDisabled && redemption.Status != common.RedemptionCodeStatusRiskBlocked {
			common.ApiErrorT(c, "Invalid redemption status")
			return
		}
		cleanRedemption.Status = redemption.Status
		if redemption.Status == common.RedemptionCodeStatusRiskBlocked {
			cleanRedemption.RiskReason = strings.TrimSpace(redemption.RiskReason)
			cleanRedemption.RevokedAt = common.GetTimestamp()
			cleanRedemption.RevokedBy = c.GetInt("id")
		}
	}
	err = cleanRedemption.Update()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAudit(c, "redemption.update", map[string]any{"redemption_id": redemption.Id, "status": cleanRedemption.Status, "risk_reason": cleanRedemption.RiskReason})
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    cleanRedemption,
	})
	return
}

func DeleteInvalidRedemption(c *gin.Context) {
	rows, err := model.DeleteInvalidRedemptions()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    rows,
	})
	return
}

func validateExpiredTime(c *gin.Context, expired int64) (bool, string) {
	if expired != 0 && expired < common.GetTimestamp() {
		return false, i18n.T(c, i18n.MsgRedemptionExpireTimeInvalid)
	}
	return true, ""
}

func DeleteRedemptionBatch(c *gin.Context) {
	var request struct {
		Ids []int `json:"ids" binding:"required,min=1,max=1000,dive,gt=0"`
	}
	if err := c.ShouldBindJSON(&request); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	count, err := model.BatchDeleteRedemptions(request.Ids)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAudit(c, "redemption.delete_batch", map[string]any{
		"count":                    count,
		"total":                    len(request.Ids),
		"requested_redemption_ids": request.Ids,
	})
	common.ApiSuccess(c, count)
}
