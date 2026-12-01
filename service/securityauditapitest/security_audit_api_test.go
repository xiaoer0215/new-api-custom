package securityauditapitest

import (
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/controller"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service/securityaudit"
	"github.com/QuantumNous/new-api/setting"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

func TestAuditAPIAdminBoundaryRedactionVersioningAndModuleDeletion(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "api.db")), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	require.NoError(t, err)
	oldDB, oldManager := model.DB, securityaudit.Default
	model.DB = db
	t.Cleanup(func() { model.DB = oldDB; securityaudit.Default = oldManager; sqlDB, _ := db.DB(); _ = sqlDB.Close() })
	require.NoError(t, db.AutoMigrate(&model.SecurityAuditConfig{}, &model.SecurityAuditEvent{}, &model.SecurityAuditJob{}, &model.User{}, &model.Token{}))
	m := securityaudit.NewManager([]byte(strings.Repeat("k", 32)))
	require.NoError(t, m.Load())
	securityaudit.Default = m
	cfg := m.PublicConfig(setting.PromptAuditModule)
	cfg.Endpoints = []setting.AuditEndpoint{{ID: "guard", Name: "Guard", BaseURL: "http://localhost:9999", Model: "guard", Token: "private-key", TimeoutMS: 1000, InputLimit: 16000}}
	cfg, err = m.Save(setting.PromptAuditModule, cfg, 100)
	require.NoError(t, err)
	protected := gin.New()
	protected.GET("/api/admin/prompt-audit/config", middleware.AdminAuth(), controller.SecurityAuditHandler(setting.PromptAuditModule, "config"))
	anonymous := httptest.NewRecorder()
	protected.ServeHTTP(anonymous, httptest.NewRequest(http.MethodGet, "/api/admin/prompt-audit/config", nil))
	assert.Equal(t, 401, anonymous.Code)
	assert.NotContains(t, anonymous.Body.String(), "private-key")
	admin := gin.New()
	admin.Use(func(c *gin.Context) { c.Set("id", 100); c.Set("role", 100); c.Next() })
	admin.GET("/config", controller.SecurityAuditHandler(setting.PromptAuditModule, "config"))
	admin.PUT("/config", controller.SecurityAuditHandler(setting.PromptAuditModule, "config"))
	admin.GET("/events", controller.SecurityAuditHandler(setting.PromptAuditModule, "events"))
	admin.GET("/events/:id", controller.SecurityAuditHandler(setting.PromptAuditModule, "detail"))
	admin.POST("/events/batch-delete", controller.SecurityAuditHandler(setting.PromptAuditModule, "batch-delete"))
	request := func(method, path, body string) *httptest.ResponseRecorder {
		r := httptest.NewRecorder()
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		admin.ServeHTTP(r, req)
		return r
	}
	response := request("GET", "/config", "")
	assert.Equal(t, 200, response.Code)
	assert.NotContains(t, response.Body.String(), "private-key")
	assert.True(t, gjson.Get(response.Body.String(), "data.endpoints.0.has_token").Bool())
	assert.Equal(t, "no-store", response.Header().Get("Cache-Control"))
	body, err := common.Marshal(cfg)
	require.NoError(t, err)
	require.Equal(t, 200, request("PUT", "/config", string(body)).Code)
	assert.Equal(t, 409, request("PUT", "/config", string(body)).Code)
	user := model.User{Username: "audit-owner", Password: "unused", Status: common.UserStatusEnabled}
	require.NoError(t, db.Create(&user).Error)
	token := model.Token{UserId: user.Id, Name: "audit-key", Key: "sk-audit-test-key"}
	require.NoError(t, db.Create(&token).Error)
	prompt := model.SecurityAuditEvent{Module: setting.PromptAuditModule, UserID: user.Id, Username: "********", TokenID: token.Id, TokenName: "********", PromptFull: "private full prompt", Decision: "critical"}
	risk := model.SecurityAuditEvent{Module: setting.RiskControlModule, UserID: 1, PromptFull: "private risk prompt", Decision: "critical"}
	require.NoError(t, db.Create(&prompt).Error)
	require.NoError(t, db.Create(&risk).Error)
	response = request("GET", "/events", "")
	assert.Equal(t, 200, response.Code)
	assert.NotContains(t, response.Body.String(), "private full prompt")
	assert.Equal(t, int64(1), gjson.Get(response.Body.String(), "data.total").Int())
	assert.Equal(t, user.Username, gjson.Get(response.Body.String(), "data.items.0.username").String())
	assert.Equal(t, int64(token.Id), gjson.Get(response.Body.String(), "data.items.0.api_key_id").Int())
	response = request("GET", "/events/1", "")
	assert.Equal(t, 200, response.Code)
	assert.Contains(t, response.Body.String(), "private full prompt")
	assert.Equal(t, user.Username, gjson.Get(response.Body.String(), "data.username").String())
	for _, search := range []string{user.Username, token.Name, prompt.RequestID} {
		if search == "" {
			continue
		}
		response = request("GET", "/events?search="+search, "")
		assert.Equal(t, int64(1), gjson.Get(response.Body.String(), "data.total").Int(), search)
	}
	riskAdmin := gin.New()
	riskAdmin.Use(func(c *gin.Context) { c.Set("id", 100); c.Set("role", 100); c.Next() })
	riskAdmin.GET("/events", controller.SecurityAuditHandler(setting.RiskControlModule, "events"))
	riskAdmin.GET("/events/:id", controller.SecurityAuditHandler(setting.RiskControlModule, "detail"))
	riskResponse := httptest.NewRecorder()
	riskAdmin.ServeHTTP(riskResponse, httptest.NewRequest(http.MethodGet, "/events", nil))
	assert.NotContains(t, riskResponse.Body.String(), "private risk prompt")
	riskResponse = httptest.NewRecorder()
	riskAdmin.ServeHTTP(riskResponse, httptest.NewRequest(http.MethodGet, "/events/2", nil))
	assert.Contains(t, riskResponse.Body.String(), "private risk prompt")
	response = request("POST", "/events/batch-delete", `{"ids":[1,2]}`)
	assert.Equal(t, 200, response.Code)
	assert.Equal(t, int64(1), gjson.Get(response.Body.String(), "data").Int())
	require.NoError(t, db.First(&risk, risk.ID).Error)
	assert.Equal(t, 400, request("POST", "/events/batch-delete", `{"ids":[]}`).Code)
}
