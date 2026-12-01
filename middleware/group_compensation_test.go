package middleware

import (
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestGroupCompensationChannelAdmissionStopsExcessRequests(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "admission.db")), &gorm.Config{})
	require.NoError(t, err)
	previous := model.DB
	model.DB = db
	conn, err := db.DB()
	require.NoError(t, err)
	t.Cleanup(func() { model.DB = previous; _ = conn.Close() })
	require.NoError(t, db.AutoMigrate(&model.User{}, &model.GroupCompensation{}, &model.GroupCompensationLease{}))
	require.NoError(t, db.Create(&model.User{Id: 1, Username: "beneficiary", AffCode: "beneficiary", Status: common.UserStatusEnabled, Role: common.RoleCommonUser}).Error)
	grant := model.GroupCompensation{UserID: 1, TargetGroup: "outage-bundle", SystemGroup: "default", Ratio: 0.01, RPM: 1, Concurrency: 1, ExpiresAt: common.GetTimestamp() + 3600}
	require.NoError(t, model.GrantGroupCompensation(&grant, common.RoleRootUser))
	reached := 0
	router := gin.New()
	router.POST("/test", func(c *gin.Context) {
		grants, err := model.ActiveGroupCompensations(1)
		require.NoError(t, err)
		state := model.NewGroupCompensationRequest(grants)
		defer state.Close()
		c.Set(model.GroupCompensationContextKey, state)
		common.SetContextKey(c, constant.ContextKeyUsingGroup, "default")
		common.SetContextKey(c, model.GroupCompensationRouteContextKey, "outage-bundle")
		channel := &model.Channel{Id: 1, Type: constant.ChannelTypeOpenAI, Key: "fixture"}
		if err := SetupContextForSelectedChannel(c, channel, "test-model"); err != nil {
			c.AbortWithStatus(err.StatusCode)
			return
		}
		// Channel retries within one admitted request must not spend another RPM slot.
		require.Nil(t, SetupContextForSelectedChannel(c, channel, "test-model"))
		c.Next()
	}, func(c *gin.Context) { reached++; c.Status(http.StatusNoContent) })
	for _, want := range []int{http.StatusNoContent, http.StatusTooManyRequests} {
		response := httptest.NewRecorder()
		router.ServeHTTP(response, httptest.NewRequest(http.MethodPost, "/test", nil))
		assert.Equal(t, want, response.Code)
	}
	assert.Equal(t, 1, reached)
	var leases int64
	require.NoError(t, db.Model(&model.GroupCompensationLease{}).Count(&leases).Error)
	assert.Zero(t, leases)
}
