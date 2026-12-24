package controller

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/service/authz"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestAffiliateOverrideFromUserEditThroughRechargeAndRanking(t *testing.T) {
	_, operator, inviter := setupAdminUserTest(t)
	// Initialize dialect-specific columns for the payment queries on the test DB.
	t.Setenv("LOG_SQL_DSN", "")
	require.NoError(t, model.InitLogDB())
	require.NoError(t, model.DB.AutoMigrate(
		&model.CasbinRule{}, &model.AuthzRole{}, &model.SystemTask{}, &model.TopUp{},
		&model.AffiliateCommissionRecord{}, &model.AffiliateWithdrawal{}, &model.InvitationReward{},
	))
	require.NoError(t, model.LOG_DB.AutoMigrate(&model.Log{}, &model.AuditLog{}))
	require.NoError(t, authz.Init(model.DB))
	enabled, visible, days := common.AffiliateEnabled, common.AffiliateUserDefaultVisible, common.AffiliateHoldDays
	unit, price := common.QuotaPerUnit, operation_setting.Price
	t.Cleanup(func() {
		common.AffiliateEnabled, common.AffiliateUserDefaultVisible, common.AffiliateHoldDays = enabled, visible, days
		common.QuotaPerUnit, operation_setting.Price = unit, price
	})
	common.AffiliateEnabled, common.AffiliateUserDefaultVisible, common.AffiliateHoldDays = true, true, 0
	common.QuotaPerUnit, operation_setting.Price = 1000, 1

	body := fmt.Sprintf(`{"id":%d,"username":"managed-user","group":"default","affiliate_commission_percentage":11}`, inviter.Id)
	response := adminUserRequest(http.MethodPut, "/api/user/", body, "", operator, common.RoleRootUser, nil, UpdateUser)
	var saved struct{ Success bool }
	require.NoError(t, common.Unmarshal(response.Body.Bytes(), &saved))
	require.True(t, saved.Success, response.Body.String())

	inviterID, err := model.GetUserIdByAffCode(inviter.AffCode)
	require.NoError(t, err)
	require.Equal(t, inviter.Id, inviterID)
	friend := model.User{Username: "invited-account", Group: "default", Role: common.RoleCommonUser, Status: common.UserStatusEnabled, InviterId: inviterID}
	require.NoError(t, friend.InsertWithTx(model.DB, inviterID))
	for _, trade := range []string{"invite-first", "invite-repeat"} {
		order := model.TopUp{UserId: friend.Id, TradeNo: trade, Money: 10, Amount: 10, CreditAmount: 10,
			PaymentProvider: model.PaymentProviderEpay, PaymentMethod: "alipay", GroupSnapshot: "default", Status: common.TopUpStatusPending}
		require.NoError(t, model.DB.Create(&order).Error)
		_, err = model.RechargeEpay(trade, "alipay", "")
		require.NoError(t, err)
	}

	response = adminUserRequest(http.MethodGet, "/api/user/affiliate/summary", "", "", service.AuthIdentity{UserID: inviterID}, common.RoleCommonUser, nil, GetAffiliateSummary)
	var summary struct {
		Success bool
		Data    model.AffiliateSummary
	}
	require.NoError(t, common.Unmarshal(response.Body.Bytes(), &summary))
	require.True(t, summary.Success, response.Body.String())
	assert.Equal(t, 1, summary.Data.AffCount)
	assert.Equal(t, 10.0, summary.Data.FirstTopupPercentage)
	assert.Equal(t, 11.0, summary.Data.RepeatTopupPercentage)
	assert.Equal(t, 2100, summary.Data.AffQuota)
	assert.Equal(t, 2100, summary.Data.AffHistoryQuota)

	response = adminUserRequest(http.MethodGet, "/api/user/admin/affiliate/total-ranking", "", "", operator, common.RoleRootUser, nil, AdminGetAffiliateTotalRanking)
	var ranking struct {
		Success bool
		Data    struct {
			Items []model.AdminAffiliateTotalRankItem
		}
	}
	require.NoError(t, common.Unmarshal(response.Body.Bytes(), &ranking))
	require.True(t, ranking.Success, response.Body.String())
	require.Len(t, ranking.Data.Items, 1)
	row := ranking.Data.Items[0]
	assert.Equal(t, inviter.Id, row.UserId)
	assert.Equal(t, 10.0, row.FirstTopupPercentage)
	assert.Equal(t, 11.0, row.RepeatTopupPercentage)
	assert.EqualValues(t, 2100, row.CommissionQuota)
	assert.EqualValues(t, 2, row.CommissionCount)
}
