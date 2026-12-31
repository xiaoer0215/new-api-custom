package controller

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestPricingAuditKeepsFullTierChangesPrivateAndSkipsUnchangedModels(t *testing.T) {
	db, _ := newAuditTestDatabase(t, "sqlite", "")
	previous, previousLogs := model.DB, model.LOG_DB
	model.DB, model.LOG_DB = db, db
	t.Cleanup(func() { model.DB, model.LOG_DB = previous, previousLogs })
	require.NoError(t, db.AutoMigrate(&model.Channel{}, &model.Ability{}, &model.AuditLog{}))
	require.NoError(t, db.Create(&model.Channel{Id: 7, Status: common.ChannelStatusEnabled}).Error)
	require.NoError(t, db.Create(&model.Ability{ChannelId: 7, Enabled: true, Model: "a", Group: "vip"}).Error)
	const field = "billing_setting.billing_expr"
	const original = `len < 1000 ? tier("short", p * 1) : tier("long", p * 4)`
	const changed = `len < 1000 ? tier("short", p * 1) : tier("long", p * 8)`
	before := &model.ModelPricingSnapshot{Entries: []model.ModelPricingEntry{
		{ModelName: "a", Configured: model.PricingValues{field: original}},
		{ModelName: "b", Configured: model.PricingValues{"ModelPrice": 0.1}},
	}}
	after := &model.ModelPricingSnapshot{Entries: []model.ModelPricingEntry{
		{ModelName: "a", Configured: model.PricingValues{field: changed}},
		{ModelName: "b", Configured: model.PricingValues{"ModelPrice": 0.1}},
	}}
	at := time.Now()
	ctx, _ := gin.CreateTestContext(httptest.NewRecorder())
	ctx.Request = httptest.NewRequest(http.MethodPatch, "/api/option/model_pricing", nil)
	ctx.Set("id", 1)
	ctx.Set("username", "operator")
	ctx.Set("role", common.RoleRootUser)
	recordPricingAudit(ctx, "model.pricing.update", "upstream_sync", configuredPricingChanges(before, after, at))
	recordPricingAudit(ctx, "model.pricing.update", "", configuredPricingChanges(after, after, at))
	filter := model.AuditLogFilter{Category: model.AuditCategoryOperation, Actions: []string{"model.pricing.update"}}
	rows, total, err := model.GetAuditLogs(filter, 0, 10, common.RoleRootUser)
	require.NoError(t, err)
	require.EqualValues(t, 1, total)
	require.Len(t, rows, 1)
	assert.NotEmpty(t, rows[0].EventId)
	assert.Equal(t, "operator", rows[0].Username)
	payload, err := common.Marshal(rows[0].Other.RootInfo["pricing_batch"])
	require.NoError(t, err)
	var batch pricingBatch
	require.NoError(t, common.Unmarshal(payload, &batch))
	assert.Equal(t, []string{"vip"}, batch.Groups)
	assert.Equal(t, []string{"a"}, batch.Models)
	assert.Equal(t, "upstream_sync", batch.Source)
	require.Len(t, batch.Rows, 1)
	assert.Equal(t, original, batch.Rows[0].Previous)
	assert.Equal(t, changed, batch.Rows[0].Current)
	filter.SelfView = true
	self, _, err := model.GetAuditLogs(filter, 0, 10, common.RoleRootUser)
	require.NoError(t, err)
	require.Len(t, self, 1)
	assert.Nil(t, self[0].Other.RootInfo)
}
