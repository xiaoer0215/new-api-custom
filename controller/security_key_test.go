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

func TestChangePaymentPasswordRequiresCurrentPassword(t *testing.T) {
	db := setupManageUserTestDB(t)
	require.NoError(t, db.AutoMigrate(&model.SecurityKeyCode{}, &model.SecurityKeyAttempt{}))
	oldHash, err := common.Password2Hash("Old8!key")
	require.NoError(t, err)
	user := &model.User{Username: "payment-owner", Password: "password", Email: "owner@example.com", SecurityKeyHash: oldHash}
	require.NoError(t, db.Create(user).Error)

	request := func(current string) string {
		t.Helper()
		require.NoError(t, model.StoreSecurityKeyCode(user.Id, user.Email, "a1b2c3"))
		body := `{"security_key":"New9!key","confirm_security_key":"New9!key","current_security_key":"` + current + `","verification_code":"a1b2c3"}`
		recorder := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(recorder)
		c.Request = httptest.NewRequest(http.MethodPost, "/api/user/security-key", strings.NewReader(body))
		c.Set("id", user.Id)
		SetSecurityKey(c)
		return recorder.Body.String()
	}

	assert.Contains(t, request("wrong-key"), "current payment password is incorrect")
	assert.NoError(t, model.VerifySecurityKey(user.Id, "Old8!key"))
	assert.Contains(t, request("Old8!key"), `"success":true`)
	assert.NoError(t, model.VerifySecurityKey(user.Id, "New9!key"))
}
