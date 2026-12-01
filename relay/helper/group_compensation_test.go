package helper

import (
	"net/http/httptest"
	"path/filepath"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestGroupCompensationReplacesRatioOnlyForAdmittedGroup(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "pricing.db")), &gorm.Config{})
	require.NoError(t, err)
	oldDB := model.DB
	model.DB = db
	conn, err := db.DB()
	require.NoError(t, err)
	t.Cleanup(func() { model.DB = oldDB; _ = conn.Close() })
	require.NoError(t, db.AutoMigrate(&model.User{}, &model.GroupCompensation{}, &model.GroupCompensationLease{}))
	require.NoError(t, db.Create(&model.User{Id: 1, Username: "test", AffCode: "test", Role: common.RoleCommonUser, Status: common.UserStatusEnabled}).Error)
	grant := model.GroupCompensation{UserID: 1, TargetGroup: "default", Ratio: 0.01, ExpiresAt: common.GetTimestamp() + 3600}
	require.NoError(t, model.GrantGroupCompensation(&grant, common.RoleRootUser))
	grants, err := model.ActiveGroupCompensations(1)
	require.NoError(t, err)
	state := model.NewGroupCompensationRequest(grants)
	defer state.Close()
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Set(model.GroupCompensationContextKey, state)
	info := &relaycommon.RelayInfo{UserId: 1, UserGroup: "default", UsingGroup: "default"}
	original := HandleGroupRatio(c, info)
	assert.Zero(t, original.CompensationID)
	require.NoError(t, state.Admit("default"))
	applied := HandleGroupRatio(c, info)
	assert.Equal(t, 0.01, applied.GroupRatio)
	assert.NotZero(t, applied.CompensationID)
	c.Set("auto_group", "vip")
	other := HandleGroupRatio(c, info)
	assert.Zero(t, other.CompensationID)
	expected, ok := ratio_setting.GetGroupGroupRatio("default", "vip")
	if !ok {
		expected = ratio_setting.GetGroupRatio("vip")
	}
	assert.Equal(t, expected, other.GroupRatio)
}
