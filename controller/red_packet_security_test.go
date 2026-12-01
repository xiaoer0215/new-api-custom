package controller

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestCreateRedPacketRequiresPaymentPasswordBeforeDebiting(t *testing.T) {
	db := setupManageUserTestDB(t)
	require.NoError(t, db.AutoMigrate(&model.RedPacket{}, &model.SecurityKeyAttempt{}, &model.RedPacketVerificationCode{}))
	quota := int(common.QuotaPerUnit)
	user := &model.User{Username: "packet-creator", Password: "password", Email: "creator@example.com", Role: common.RoleCommonUser, Quota: 3 * quota}
	require.NoError(t, db.Create(user).Error)
	now := time.Now().Unix()
	request := func(key string) *httptest.ResponseRecorder {
		t.Helper()
		body := fmt.Sprintf(`{"title":"Holiday","total_quota":%d,"packet_count":1,"start_at":%d,"expire_at":%d,"template":1,"security_key":%q}`, quota, now, now+86400, key)
		recorder := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(recorder)
		c.Request = httptest.NewRequest(http.MethodPost, "/api/red-packets/admin", strings.NewReader(body))
		c.Request.Header.Set("Content-Type", "application/json")
		c.Set("id", user.Id)
		CreateRedPacket(c)
		return recorder
	}
	assert.Contains(t, request("").Body.String(), "security key is required")
	hash, err := common.Password2Hash("8Gz!5k")
	require.NoError(t, err)
	require.NoError(t, db.Model(user).Update("security_key_hash", hash).Error)
	assert.Contains(t, request("wrongkey").Body.String(), "incorrect security key")
	var saved model.User
	require.NoError(t, db.First(&saved, user.Id).Error)
	assert.Equal(t, 3*quota, saved.Quota)
	var count int64
	require.NoError(t, db.Model(&model.RedPacket{}).Count(&count).Error)
	assert.Zero(t, count)
	assert.Contains(t, request("8Gz!5k").Body.String(), `"success":true`)
	require.NoError(t, db.First(&saved, user.Id).Error)
	assert.Equal(t, 2*quota, saved.Quota)
	require.NoError(t, db.Model(&model.RedPacket{}).Count(&count).Error)
	assert.EqualValues(t, 1, count)
}
