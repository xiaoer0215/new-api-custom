package controller

import (
	"net/http"
	"strconv"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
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

func TestAffiliateWithdrawalNotesSurviveApprovalAndPayment(t *testing.T) {
	_, operator, user := setupAdminUserTest(t)
	require.NoError(t, model.DB.AutoMigrate(&model.AffiliateWithdrawal{}, &model.AffiliateCommissionRecord{}))
	require.NoError(t, model.LOG_DB.AutoMigrate(&model.Log{}))
	enabled, visible := common.AffiliateEnabled, common.AffiliateUserDefaultVisible
	withdraw, alipay, minimum := common.AffiliateWithdrawEnabled, common.AffiliateWithdrawAlipayEnabled, common.AffiliateMinWithdrawQuota
	common.AffiliateEnabled, common.AffiliateUserDefaultVisible = true, true
	common.AffiliateWithdrawEnabled, common.AffiliateWithdrawAlipayEnabled, common.AffiliateMinWithdrawQuota = true, true, 1
	t.Cleanup(func() {
		common.AffiliateEnabled, common.AffiliateUserDefaultVisible = enabled, visible
		common.AffiliateWithdrawEnabled, common.AffiliateWithdrawAlipayEnabled, common.AffiliateMinWithdrawQuota = withdraw, alipay, minimum
	})

	const requestNote = "申请备注 𠀀"
	const approval = "已核对\n待付款"
	applicant := service.AuthIdentity{UserID: user.Id}
	require.NoError(t, model.DB.Model(user).Update("aff_quota", 500).Error)
	application := adminUserRequest(http.MethodPost, "/api/user/affiliate/withdraw",
		`{"amount":500,"account_type":"Alipay","account_no":"test","note":" 申请备注 𠀀 "}`,
		"", applicant, common.RoleCommonUser, nil, CreateAffiliateWithdrawal)
	var created struct {
		Success bool
		Data    model.AffiliateWithdrawal
	}
	require.NoError(t, common.Unmarshal(application.Body.Bytes(), &created))
	require.True(t, created.Success, application.Body.String())
	assert.Equal(t, requestNote, created.Data.Note)
	id := strconv.Itoa(created.Data.Id)
	path := "/api/user/admin/affiliate/withdrawals/" + id + "/review"
	params := gin.Params{{Key: "id", Value: id}}
	for _, step := range []struct {
		body    string
		success bool
	}{
		{`{"status":"approved","review_note":" 已核对\n待付款 "}`, true},
		{`{"status":"rejected","review_note":" "}`, false},
		{`{"status":"approved","review_note":"  "}`, true},
		{`{"status":"partial","paid_amount":400}`, true},
	} {
		resp := adminUserRequest(http.MethodPost, path, step.body, "", operator, common.RoleAdminUser, params, AdminReviewAffiliateWithdrawal)
		var result struct {
			Success bool
			Data    model.AffiliateWithdrawal
		}
		require.NoError(t, common.Unmarshal(resp.Body.Bytes(), &result))
		require.Equal(t, step.success, result.Success, step.body)
		if step.success {
			assert.Equal(t, requestNote, result.Data.Note)
			assert.Equal(t, approval, result.Data.ReviewNote)
		}
	}

	for _, view := range []struct {
		path     string
		identity service.AuthIdentity
		role     int
		handler  gin.HandlerFunc
	}{
		{"/api/user/affiliate/withdrawals", applicant, common.RoleCommonUser, GetAffiliateWithdrawals},
		{"/api/user/admin/affiliate/withdrawals", operator, common.RoleAdminUser, AdminGetAffiliateWithdrawals},
	} {
		resp := adminUserRequest(http.MethodGet, view.path, "", "", view.identity, view.role, nil, view.handler)
		var result struct {
			Success bool
			Data    struct {
				Items []model.AffiliateWithdrawal
			}
		}
		require.NoError(t, common.Unmarshal(resp.Body.Bytes(), &result))
		require.True(t, result.Success, resp.Body.String())
		require.Len(t, result.Data.Items, 1)
		row := result.Data.Items[0]
		assert.Equal(t, model.AffiliateWithdrawalStatusPartial, row.Status)
		assert.Equal(t, requestNote, row.Note)
		assert.Equal(t, approval, row.ReviewNote)
	}
}
