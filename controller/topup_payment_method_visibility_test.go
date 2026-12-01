package controller

import (
	"net/http/httptest"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestPaymentWhitelistOnlyBypassesMatchingChannelIDRange(t *testing.T) {
	db := setupManageUserTestDB(t)
	require.NoError(t, db.AutoMigrate(&model.PaymentWhitelistEntry{}, &model.PaymentWhitelistRule{}, &model.PaymentWhitelistEvent{}))
	user := model.User{Id: 201, Username: "whitelist-201", Role: common.RoleCommonUser, Status: common.UserStatusEnabled}
	require.NoError(t, db.Create(&user).Error)
	method := map[string]string{"type": "stripe", "show_from_user_id": "1", "show_to_user_id": "199"}
	oldMethods := operation_setting.PayMethods
	operation_setting.PayMethods = []map[string]string{method}
	t.Cleanup(func() { operation_setting.PayMethods = oldMethods })
	assert.True(t, isPaymentMethodNotYetVisibleForUser(201, method))
	entry, err := model.ManualPaymentWhitelist(201, "stripe", "approved exception", 1, common.RoleRootUser)
	require.NoError(t, err)
	assert.False(t, isPaymentMethodNotYetVisibleForUser(201, method))
	assert.False(t, isConfiguredPayMethodNotYetVisibleForUser(201, "stripe"))
	assert.True(t, isPaymentMethodNotYetVisibleForUser(201, map[string]string{"type": "alipay", "show_to_user_id": "199"}))
	// An approved exception cannot turn a disabled provider into an available one.
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	c.Set("id", 201)
	c.Request = httptest.NewRequest("POST", "/stripe/pay", nil)
	oldCompliance := operation_setting.GetPaymentSetting().ComplianceConfirmed
	operation_setting.GetPaymentSetting().ComplianceConfirmed = false
	t.Cleanup(func() { operation_setting.GetPaymentSetting().ComplianceConfirmed = oldCompliance })
	stripeAdaptor.RequestPay(c, &StripePayRequest{PaymentMethod: "stripe", Amount: 100})
	assert.Contains(t, recorder.Body.String(), "Payment method is unavailable")
	_, err = model.ReviewPaymentWhitelistEntry(entry.Id, "revoke", "withdraw exception", 1, common.RoleRootUser)
	require.NoError(t, err)
	assert.True(t, isConfiguredPayMethodNotYetVisibleForUser(201, "stripe"))
}

func TestPaymentMethodUserIDRangeVisibility(t *testing.T) {
	tests := []struct {
		name   string
		method map[string]string
		userID int
		hidden bool
	}{
		{name: "empty range shows all users", method: map[string]string{}, userID: 1},
		{name: "start only hides users before start", method: map[string]string{"show_from_user_id": "5"}, userID: 4, hidden: true},
		{name: "start boundary is included", method: map[string]string{"show_from_user_id": "5"}, userID: 5},
		{name: "end only hides users after end", method: map[string]string{"show_to_user_id": "15"}, userID: 16, hidden: true},
		{name: "end boundary is included", method: map[string]string{"show_to_user_id": "15"}, userID: 15},
		{name: "bounded range hides below start", method: map[string]string{"show_from_user_id": "5", "show_to_user_id": "15"}, userID: 4, hidden: true},
		{name: "bounded range includes both boundaries", method: map[string]string{"show_from_user_id": "5", "show_to_user_id": "15"}, userID: 5},
		{name: "bounded range hides above end", method: map[string]string{"show_from_user_id": "5", "show_to_user_id": "15"}, userID: 16, hidden: true},
		{name: "invalid reversed range fails open", method: map[string]string{"show_from_user_id": "15", "show_to_user_id": "5"}, userID: 10},
		{name: "legacy invalid bound fails open", method: map[string]string{"show_from_user_id": "invalid"}, userID: 10},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			require.Equal(t, tt.hidden, isPaymentMethodNotYetVisibleForUser(tt.userID, tt.method))
		})
	}
}
