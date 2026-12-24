package controller

import (
	"net/http"
	"strconv"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestAffiliateWithdrawalPaymentValidationAndSettlement(t *testing.T) {
	_, operator, user := setupAdminUserTest(t)
	require.NoError(t, model.DB.AutoMigrate(&model.AffiliateWithdrawal{}, &model.AffiliateCommissionRecord{}))
	require.NoError(t, model.LOG_DB.AutoMigrate(&model.Log{}))
	w := model.AffiliateWithdrawal{UserId: user.Id, Status: model.AffiliateWithdrawalStatusPending, Amount: 500, AccountType: model.AffiliateWithdrawalAccountTypeAlipay}
	require.NoError(t, model.DB.Create(&w).Error)
	id := strconv.Itoa(w.Id)
	path := "/api/user/admin/affiliate/withdrawals/" + id + "/review"
	params := gin.Params{{Key: "id", Value: id}}
	for _, body := range []string{
		`{"status":"paid","paid_amount":null}`,
		`{"status":"paid","paid_amount":0}`,
		`{"status":"paid","paid_amount":-1}`,
		`{"status":"paid","paid_amount":501}`,
		`{"status":"paid","paid_amount":12.5}`,
		`{"status":"paid","paid_amount":999999999999999999999999}`,
		`{"status":"partial"}`,
		`{"status":"partial","paid_amount":500}`,
		`{"status":"partial","paid_amount":501}`,
		`{"status":"approved","paid_amount":400}`,
		`{"status":"rejected","paid_amount":400,"review_note":"invalid"}`,
	} {
		resp := adminUserRequest(http.MethodPost, path, body, "", operator, common.RoleAdminUser, params, AdminReviewAffiliateWithdrawal)
		var rejected struct{ Success bool }
		require.NoError(t, common.Unmarshal(resp.Body.Bytes(), &rejected))
		require.False(t, rejected.Success, body)
	}
	require.NoError(t, model.DB.First(&w, w.Id).Error)
	assert.Equal(t, model.AffiliateWithdrawalStatusPending, w.Status)
	resp := adminUserRequest(http.MethodPost, path, `{"status":"partial","paid_amount":400}`, "", operator, common.RoleAdminUser, params, AdminReviewAffiliateWithdrawal)
	var result struct {
		Success bool
		Data    model.AffiliateWithdrawal
	}
	require.NoError(t, common.Unmarshal(resp.Body.Bytes(), &result))
	require.True(t, result.Success, resp.Body.String())
	assert.Equal(t, "partial", result.Data.Status)
	assert.Equal(t, 500, result.Data.Amount)
	assert.Equal(t, 400, result.Data.PaidAmount)
	assert.Equal(t, 100, result.Data.ReturnedAmount)
	require.NoError(t, model.DB.First(user, user.Id).Error)
	assert.Equal(t, 100, user.AffQuota)
}
