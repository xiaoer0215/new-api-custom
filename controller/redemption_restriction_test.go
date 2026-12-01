package controller

import (
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestCampaignRedemptionCreationPersistsRestrictions(t *testing.T) {
	confirmPaymentComplianceForTest(t)
	require.NoError(t, i18n.Init())
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "campaign.db")), &gorm.Config{})
	require.NoError(t, err)
	connection, err := db.DB()
	require.NoError(t, err)
	previousDB, previousLogDB := model.DB, model.LOG_DB
	previousMainType, previousLogType := common.MainDatabaseType(), common.LogDatabaseType()
	previousRedis := common.RedisEnabled
	model.DB, model.LOG_DB = db, db
	common.SetDatabaseTypes(common.DatabaseTypeSQLite, common.DatabaseTypeSQLite)
	common.RedisEnabled = false
	t.Cleanup(func() {
		model.DB, model.LOG_DB = previousDB, previousLogDB
		common.SetDatabaseTypes(previousMainType, previousLogType)
		common.RedisEnabled = previousRedis
		_ = connection.Close()
	})
	require.NoError(t, db.AutoMigrate(&model.Redemption{}, &model.User{}, &model.Log{}, &model.AuditLog{}))
	for _, user := range []model.User{
		{Id: 1, Username: "campaign-admin", AffCode: "campaign-admin", Status: common.UserStatusEnabled},
	} {
		require.NoError(t, db.Create(&user).Error)
	}

	response := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(response)
	c.Request = httptest.NewRequest(http.MethodPost, "/api/redemption/", strings.NewReader(`{"name":"welcome","quota":500,"count":2,"restriction_type":1,"campaign":"new-user","limit_days":7}`))
	c.Request.Header.Set("Content-Type", "application/json")
	c.Set("id", 1)
	c.Set("role", common.RoleRootUser)
	AddRedemption(c)
	require.Equal(t, http.StatusOK, response.Code)
	var codes []model.Redemption
	require.NoError(t, db.Order("id").Find(&codes).Error)
	require.Len(t, codes, 2)
	assert.Equal(t, 1, codes[0].RestrictionType)
	assert.Equal(t, "new-user", codes[0].Campaign)
	assert.Equal(t, 7, codes[0].LimitDays)
}
