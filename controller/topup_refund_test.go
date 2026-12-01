package controller

import (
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

func TestTopUpRefundRecordsDebitAndAuditOnceAndProtectsHistory(t *testing.T) {
	db := setupManageUserTestDB(t)
	require.NoError(t, db.AutoMigrate(&model.TopUpRefund{}, &model.AffiliateCommissionRecord{}))
	target := model.User{Username: "refund-customer", AffCode: "refund-customer", Role: common.RoleCommonUser, Quota: 100000000}
	require.NoError(t, db.Create(&target).Error)
	order := model.TopUp{UserId: target.Id, TradeNo: "REFUND-300", Money: 300, CreditedQuota: 150000000, Status: common.TopUpStatusSuccess}
	require.NoError(t, db.Create(&order).Error)
	perform := func(userID, role int, method, url, body string, handler gin.HandlerFunc) string {
		t.Helper()
		recorder := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(recorder)
		c.Request = httptest.NewRequest(method, url, strings.NewReader(body))
		c.Request.Header.Set("Content-Type", "application/json")
		c.Set("id", userID)
		c.Set("role", role)
		c.Set("username", "refund-operator")
		handler(c)
		return recorder.Body.String()
	}
	payload := `{"trade_no":"REFUND-300","amount":"150","reason":"Customer request","request_id":"refund-controller-request"}`
	assert.Contains(t, perform(999, common.RoleCommonUser, http.MethodPost, "/", payload, AdminRecordTopUpRefund), `"success":false`)
	assert.Contains(t, perform(999, common.RoleRootUser, http.MethodPost, "/", payload, AdminRecordTopUpRefund), `"success":true`)
	assert.Contains(t, perform(999, common.RoleRootUser, http.MethodPost, "/", payload, AdminRecordTopUpRefund), `"success":true`)
	require.NoError(t, db.First(&target, target.Id).Error)
	assert.Equal(t, 25000000, target.Quota)
	var journals, logs int64
	require.NoError(t, db.Model(&model.TopUpRefund{}).Count(&journals).Error)
	require.NoError(t, model.LOG_DB.Model(&model.Log{}).Where("user_id = ? AND type = ?", target.Id, model.LogTypeRefund).Count(&logs).Error)
	assert.Equal(t, int64(1), journals)
	assert.Equal(t, int64(1), logs)
	own := perform(target.Id, common.RoleCommonUser, http.MethodGet, "/api/user/topup/refunds?trade_no=REFUND-300", "", GetTopUpRefunds)
	assert.Contains(t, own, `"amount_cents":15000`)
	assert.NotContains(t, own, "refund-controller-request")
	assert.Contains(t, perform(987, common.RoleCommonUser, http.MethodGet, "/api/user/topup/refunds?trade_no=REFUND-300", "", GetTopUpRefunds), `"success":false`)
}
