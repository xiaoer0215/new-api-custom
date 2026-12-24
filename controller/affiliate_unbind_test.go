package controller

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestAffiliateUnbindRequiresAdminAndMatchingPair(t *testing.T) {
	_, operator, inviter := setupAdminUserTest(t)
	require.NoError(t, model.DB.AutoMigrate(&model.TopUp{}, &model.AffiliateCommissionRecord{}))
	friend := model.User{Username: "invitee", AffCode: "test-invitee", InviterId: inviter.Id, Status: common.UserStatusEnabled}
	require.NoError(t, model.DB.Create(&friend).Error)
	const path = "/api/user/admin/affiliate/invite-relations/unbind"
	body := fmt.Sprintf(`{"inviter_id":%d,"invitee_id":%d}`, inviter.Id, friend.Id)
	for _, tc := range []struct {
		role int
		body string
	}{
		{common.RoleCommonUser, body},
		{common.RoleAdminUser, `{}`},
		{common.RoleAdminUser, fmt.Sprintf(`{"inviter_id":%d,"invitee_id":%d}`, operator.UserID, friend.Id)},
	} {
		resp := adminUserRequest(http.MethodPost, path, tc.body, "", operator, tc.role, nil, AdminUnbindAffiliateInvite)
		var result struct{ Success bool }
		require.NoError(t, common.Unmarshal(resp.Body.Bytes(), &result))
		assert.False(t, result.Success)
	}
	require.NoError(t, model.DB.First(&friend, friend.Id).Error)
	assert.Zero(t, friend.AffiliateUnboundAt)
	for _, role := range []int{common.RoleAdminUser, common.RoleRootUser} {
		resp := adminUserRequest(http.MethodPost, path, body, "", operator, role, nil, AdminUnbindAffiliateInvite)
		var result struct {
			Success bool
			Data    model.AffiliateInviteRelation
		}
		require.NoError(t, common.Unmarshal(resp.Body.Bytes(), &result))
		require.True(t, result.Success, resp.Body.String())
		assert.Positive(t, result.Data.UnboundAt)
	}
	var logs []model.AuditLog
	require.NoError(t, model.LOG_DB.Where("action = ?", "affiliate.invite.unbind").Find(&logs).Error)
	require.Len(t, logs, 1)
	assert.Equal(t, operator.UserID, logs[0].UserId)
	resp := adminUserRequest(http.MethodGet, "/api/user/admin/affiliate/invite-relations", "", "", operator, common.RoleAdminUser, nil, AdminGetAffiliateInviteRelations)
	var result struct {
		Success bool
		Data    struct {
			Items []model.AffiliateInviteRelation
		}
	}
	require.NoError(t, common.Unmarshal(resp.Body.Bytes(), &result))
	require.True(t, result.Success, resp.Body.String())
	require.Len(t, result.Data.Items, 1)
	row := result.Data.Items[0]
	assert.Equal(t, inviter.Id, row.InviterId)
	assert.Equal(t, friend.Id, row.InviteeId)
	assert.Positive(t, row.UnboundAt)

	// Even an administrator using the personal page gets the public view.
	operator.UserID = inviter.Id
	resp = adminUserRequest(http.MethodGet, "/api/user/affiliate/invitees", "", "", operator, common.RoleAdminUser, nil, GetAffiliateInvitees)
	var public struct {
		Success bool
		Data    struct {
			Items []map[string]any
		}
	}
	require.NoError(t, common.Unmarshal(resp.Body.Bytes(), &public))
	require.True(t, public.Success, resp.Body.String())
	require.Len(t, public.Data.Items, 1)
	assert.EqualValues(t, friend.Id, public.Data.Items[0]["invitee_id"])
	assert.NotContains(t, public.Data.Items[0], "unbound_at")
}
