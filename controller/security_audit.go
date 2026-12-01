package controller

import (
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/service/securityaudit"
	"github.com/QuantumNous/new-api/setting"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

func SecurityAuditHandler(module, action string) gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Header("Cache-Control", "no-store")
		m := securityaudit.Default
		if m == nil {
			auditAPIError(c, 503, "Audit service unavailable")
			return
		}
		switch action {
		case "config":
			if c.Request.Method == http.MethodGet {
				c.JSON(200, gin.H{"success": true, "data": m.PublicConfig(module)})
				return
			}
			var cfg setting.SecurityAuditConfig
			if c.ShouldBindJSON(&cfg) != nil {
				auditAPIError(c, 400, "Invalid audit configuration")
				return
			}
			saved, err := m.Save(module, cfg, c.GetInt("id"))
			if err != nil {
				status := 400
				if errors.Is(err, model.ErrAuditConfigConflict) {
					status = 409
				}
				auditAPIError(c, status, err.Error())
				return
			}
			c.JSON(200, gin.H{"success": true, "data": saved})
		case "runtime":
			c.JSON(200, gin.H{"success": true, "data": m.Runtime(module)})
		case "probe":
			var body struct {
				Endpoint setting.AuditEndpoint `json:"endpoint"`
				Engine   string                `json:"engine"`
				Prompt   string                `json:"prompt"`
			}
			if c.ShouldBindJSON(&body) != nil || body.Engine != "openai" && body.Engine != "typesafe" && body.Engine != "chat" {
				auditAPIError(c, 400, "Invalid audit probe")
				return
			}
			result, err := m.Probe(c.Request.Context(), module, body.Endpoint, body.Engine, body.Prompt)
			if err != nil {
				var failure *securityaudit.ScanError
				if errors.As(err, &failure) {
					c.JSON(400, gin.H{"success": false, "message": failure.Code, "http_status": failure.HTTPStatus})
					return
				}
				auditAPIError(c, 400, err.Error())
				return
			}
			c.JSON(200, gin.H{"success": true, "data": result})
		case "events":
			page, _ := strconv.Atoi(c.Query("p"))
			size, _ := strconv.Atoi(c.Query("page_size"))
			page = max(1, min(page, 100000))
			size = max(1, min(size, 100))
			if c.Query("page_size") == "" {
				size = 20
			}
			filters := map[string]string{}
			for key := range c.Request.URL.Query() {
				filters[key] = c.Query(key)
			}
			query, err := auditEventQuery(model.DB, module, filters)
			if err != nil {
				auditAPIError(c, 400, err.Error())
				return
			}
			var count int64
			if query.Count(&count).Error != nil {
				auditAPIError(c, 500, "Audit storage unavailable")
				return
			}
			var events []model.SecurityAuditEvent
			// Full prompt is never read for a list response.
			if query.Omit("prompt_full").Order("id DESC").Offset((page-1)*size).Limit(size).Find(&events).Error != nil {
				auditAPIError(c, 500, "Audit storage unavailable")
				return
			}
			if err := fillAuditUsernames(events); err != nil {
				auditAPIError(c, 500, "Audit user lookup unavailable")
				return
			}
			c.JSON(200, gin.H{"success": true, "data": gin.H{"items": events, "total": count, "p": page, "page_size": size}})
		case "preview-delete":
			var body struct {
				Filters map[string]string `json:"filters"`
			}
			if c.ShouldBindJSON(&body) != nil {
				auditAPIError(c, 400, "Invalid audit filters")
				return
			}
			query, err := auditEventQuery(model.DB, module, body.Filters)
			if err != nil {
				auditAPIError(c, 400, err.Error())
				return
			}
			var maximum struct{ ID int64 }
			if query.Select("COALESCE(MAX(id), 0) AS id").Scan(&maximum).Error != nil {
				auditAPIError(c, 500, "Audit storage unavailable")
				return
			}
			query, _ = auditEventQuery(model.DB, module, body.Filters)
			var count int64
			if query.Where("id <= ?", maximum.ID).Count(&count).Error != nil {
				auditAPIError(c, 500, "Audit storage unavailable")
				return
			}
			preview := auditDeletePreview{Module: module, Actor: c.GetInt("id"), Filters: body.Filters, MaxID: maximum.ID, Count: count, ExpiresAt: time.Now().Add(5 * time.Minute).Unix()}
			token, err := signAuditDeletePreview(preview)
			if err != nil {
				auditAPIError(c, 500, "Unable to preview deletion")
				return
			}
			c.JSON(200, gin.H{"success": true, "data": gin.H{"count": count, "token": token, "expires_at": preview.ExpiresAt}})
		case "filter-delete":
			var body struct {
				Token string `json:"token"`
			}
			if c.ShouldBindJSON(&body) != nil {
				auditAPIError(c, 400, "Invalid deletion preview")
				return
			}
			preview, err := parseAuditDeletePreview(body.Token, module, c.GetInt("id"))
			if err != nil {
				auditAPIError(c, 400, err.Error())
				return
			}
			err = model.DB.Transaction(func(tx *gorm.DB) error {
				query, err := auditEventQuery(tx, module, preview.Filters)
				if err != nil {
					return err
				}
				var count int64
				if err = query.Where("id <= ?", preview.MaxID).Count(&count).Error; err != nil {
					return err
				}
				if count != preview.Count {
					return gorm.ErrRecordNotFound
				}
				query, _ = auditEventQuery(tx, module, preview.Filters)
				deleted := query.Where("id <= ?", preview.MaxID).Delete(&model.SecurityAuditEvent{})
				if deleted.Error != nil {
					return deleted.Error
				}
				if deleted.RowsAffected != preview.Count {
					return gorm.ErrRecordNotFound
				}
				return nil
			})
			if errors.Is(err, gorm.ErrRecordNotFound) {
				auditAPIError(c, 409, "Audit events changed; preview deletion again")
				return
			}
			if err != nil {
				auditAPIError(c, 500, "Audit storage unavailable")
				return
			}
			c.JSON(200, gin.H{"success": true, "data": preview.Count})
		case "detail":
			id, err := strconv.ParseInt(c.Param("id"), 10, 64)
			if err != nil || id <= 0 {
				auditAPIError(c, 400, "Invalid event ID")
				return
			}
			var event model.SecurityAuditEvent
			err = model.DB.Where("module = ? AND id = ?", module, id).First(&event).Error
			if err != nil {
				status := 500
				if errors.Is(err, gorm.ErrRecordNotFound) {
					status = 404
				}
				auditAPIError(c, status, "Audit event unavailable")
				return
			}
			withUser := []model.SecurityAuditEvent{event}
			if err := fillAuditUsernames(withUser); err != nil {
				auditAPIError(c, 500, "Audit user lookup unavailable")
				return
			}
			c.JSON(200, gin.H{"success": true, "data": withUser[0]})
		case "delete":
			id, err := strconv.ParseInt(c.Param("id"), 10, 64)
			if err != nil || id <= 0 {
				auditAPIError(c, 400, "Invalid event ID")
				return
			}
			result := model.DB.Where("module = ? AND id = ?", module, id).Delete(&model.SecurityAuditEvent{})
			if result.Error != nil {
				auditAPIError(c, 500, "Audit storage unavailable")
				return
			}
			c.JSON(200, gin.H{"success": true, "data": result.RowsAffected})
		case "batch-delete":
			var body struct {
				IDs []int64 `json:"ids"`
			}
			if c.ShouldBindJSON(&body) != nil || len(body.IDs) == 0 || len(body.IDs) > 100 {
				auditAPIError(c, 400, "Select 1 to 100 audit events")
				return
			}
			for _, id := range body.IDs {
				if id <= 0 {
					auditAPIError(c, 400, "Invalid event ID")
					return
				}
			}
			result := model.DB.Where("module = ? AND id IN ?", module, body.IDs).Delete(&model.SecurityAuditEvent{})
			if result.Error != nil {
				auditAPIError(c, 500, "Audit storage unavailable")
				return
			}
			c.JSON(200, gin.H{"success": true, "data": result.RowsAffected})
		case "unban":
			id, err := strconv.Atoi(c.Param("id"))
			if err != nil || id <= 0 {
				auditAPIError(c, 400, "Invalid user ID")
				return
			}
			context, _ := common.Marshal(map[string]any{"user_id": id, "action": "enable"})
			if middleware.RequireSecurityProof(c, service.VerificationOperation{Scope: service.VerificationScopeAdminUserManage, Context: context}) == nil {
				return
			}
			if err = model.SetSecurityAuditUserStatus(id, common.UserStatusEnabled); err != nil {
				auditAPIError(c, 400, "Unable to enable user")
				return
			}
			c.JSON(200, gin.H{"success": true})
		}
	}
}

func auditAPIError(c *gin.Context, status int, message string) {
	c.JSON(status, gin.H{"success": false, "message": message})
}
