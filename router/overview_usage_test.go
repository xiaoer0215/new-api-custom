package router

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestOverviewUsageReadsOnlyTheAuthenticatedAccount(t *testing.T) {
	oldMain, oldLogs := model.DB, model.LOG_DB
	t.Cleanup(func() { model.DB, model.LOG_DB = oldMain, oldLogs })
	setupRelayRouterTestDB(t)
	require.NoError(t, model.DB.AutoMigrate(&model.UserAccessToken{}, &model.QuotaData{}))
	// Use independent stores so an accidental query against the main DB fails.
	logDB, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	pool, err := logDB.DB()
	require.NoError(t, err)
	pool.SetMaxOpenConns(1)
	t.Cleanup(func() { _ = pool.Close() })
	model.LOG_DB = logDB
	require.NoError(t, logDB.AutoMigrate(&model.Log{}, &model.AuditLog{}))

	model.CacheQuotaDataLock.Lock()
	previous := model.CacheQuotaData
	model.CacheQuotaData = make(map[string]*model.QuotaData)
	model.CacheQuotaDataLock.Unlock()
	t.Cleanup(func() {
		model.CacheQuotaDataLock.Lock()
		model.CacheQuotaData = previous
		model.CacheQuotaDataLock.Unlock()
	})

	user := model.User{Username: "alice", AffCode: "alice", Role: common.RoleCommonUser, Group: "default", Status: common.UserStatusEnabled}
	require.NoError(t, model.DB.Create(&user).Error)
	require.NoError(t, model.DB.Create(&[]model.QuotaData{
		{UserID: user.Id, Username: "old-name", CreatedAt: 3600, ModelName: "a", Count: 2, Quota: 6, TokenUsed: 27},
		{UserID: user.Id, Username: "alice", CreatedAt: 3600, ModelName: "b", Count: 1, Quota: 2, TokenUsed: 5},
		{UserID: user.Id + 1, CreatedAt: 3600, ModelName: "a", Count: 1, Quota: 100},
		{UserID: user.Id, CreatedAt: 10800, ModelName: "a", Count: 1, Quota: 200},
	}).Error)
	model.LogQuotaData(model.QuotaDataLogParams{UserID: user.Id, CreatedAt: 3660, ModelName: "a", Quota: 3, TokenUsed: 11})
	model.LogQuotaData(model.QuotaDataLogParams{UserID: user.Id, CreatedAt: 7200, ModelName: "a", Quota: 4, TokenUsed: 15})
	model.LogQuotaData(model.QuotaDataLogParams{UserID: user.Id + 1, CreatedAt: 7200, ModelName: "a", Quota: 100})
	model.LogQuotaData(model.QuotaDataLogParams{UserID: user.Id, CreatedAt: 10800, ModelName: "b", Quota: 200})
	require.NoError(t, logDB.Create(&[]model.Log{
		{UserId: user.Id, CreatedAt: 3599, Type: model.LogTypeConsume, ModelName: "a", PromptTokens: 100},
		{UserId: user.Id, CreatedAt: 3600, Type: model.LogTypeConsume, ModelName: "a", PromptTokens: 13, CompletionTokens: 14},
		{UserId: user.Id, CreatedAt: 7199, Type: model.LogTypeConsume, ModelName: "a", PromptTokens: 5, CompletionTokens: 6},
		{UserId: user.Id, CreatedAt: 3699, Type: model.LogTypeConsume, ModelName: "b", PromptTokens: 5},
		{UserId: user.Id, CreatedAt: 7200, Type: model.LogTypeConsume, ModelName: "a", PromptTokens: 9, CompletionTokens: 6},
		{UserId: user.Id, CreatedAt: 7201, Type: model.LogTypeConsume, ModelName: "a", PromptTokens: 100},
		{UserId: user.Id, CreatedAt: 3600, Type: model.LogTypeError, ModelName: "a", PromptTokens: 100},
		{UserId: user.Id + 1, CreatedAt: 3600, Type: model.LogTypeConsume, ModelName: "a", PromptTokens: 100},
	}).Error)

	engine := gin.New()
	SetApiRouter(engine)
	profileToken := overviewTestToken(t, user.Id, "profile:read")
	for _, path := range []string{"activity", "token-breakdown"} {
		requestOverviewUsage(t, engine, path, "", http.StatusUnauthorized)
		requestOverviewUsage(t, engine, path, profileToken, http.StatusForbidden)
	}

	usageToken := overviewTestToken(t, user.Id, "usage:read")
	expected := `{"success":true,"message":"","data":[
		{"created_at":3600,"count":4,"quota":11,"token_used":43},
		{"created_at":7200,"count":1,"quota":4,"token_used":15}
	]}`
	assert.JSONEq(t, expected, requestOverviewUsage(t, engine, "activity", usageToken, http.StatusOK))
	model.SaveQuotaDataCache()
	assert.JSONEq(t, expected, requestOverviewUsage(t, engine, "activity", usageToken, http.StatusOK))
	assert.JSONEq(t, `{"success":true,"message":"","data":[
		{"created_at":3600,"model_name":"a","prompt_tokens":18,"completion_tokens":20},
		{"created_at":3600,"model_name":"b","prompt_tokens":5,"completion_tokens":0},
		{"created_at":7200,"model_name":"a","prompt_tokens":9,"completion_tokens":6}
	]}`, requestOverviewUsage(t, engine, "token-breakdown", usageToken, http.StatusOK))
}

func overviewTestToken(t *testing.T, userID int, scope string) string {
	t.Helper()
	suffix, err := common.GenerateRandomCharsKey(43)
	require.NoError(t, err)
	raw := model.AccessTokenPrefix + suffix
	token := model.UserAccessToken{Name: scope, TokenHash: model.AccessTokenFingerprint(raw), TokenHint: model.AccessTokenHint(raw)}
	require.NoError(t, token.SetScopes([]string{scope}))
	require.NoError(t, model.CreateUserAccessToken(userID, &token, service.AccessTokenMaxPerUser))
	return raw
}

func requestOverviewUsage(t *testing.T, engine *gin.Engine, path, token string, want int) string {
	t.Helper()
	req := httptest.NewRequest(http.MethodGet, "/api/data/self/"+path+"?start_timestamp=3600&end_timestamp=7200&user_id=2&username=bob", nil)
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	recorder := httptest.NewRecorder()
	engine.ServeHTTP(recorder, req)
	require.Equal(t, want, recorder.Code, path)
	assert.Contains(t, recorder.Header().Get("Cache-Control"), "no-store")
	return recorder.Body.String()
}
