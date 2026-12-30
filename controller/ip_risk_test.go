package controller

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestIPRiskRuleUpdate(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "risk.db")), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(&model.Option{}, &model.SystemTask{}))
	conn, err := db.DB()
	require.NoError(t, err)
	prevDB, prevMap := model.DB, common.OptionMap
	model.DB, common.OptionMap = db, map[string]string{}
	t.Cleanup(func() {
		model.DB, common.OptionMap = prevDB, prevMap
		require.NoError(t, conn.Close())
	})

	cfg := system_setting.GetIPRiskConfig()
	revision := ipRiskRevision(cfg)
	send := func() string {
		body, err := common.Marshal(gin.H{"config": cfg, "revision": revision})
		require.NoError(t, err)
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		c.Request = httptest.NewRequest(http.MethodPut, "/api/admin/ip-risk/rules", bytes.NewReader(body))
		c.Request.RemoteAddr = "192.0.2.1:443"
		UpdateIPRiskRules(c)
		return rec.Body.String()
	}
	cfg.Enabled, cfg.ObserveOnly = true, false
	cfg.Blocklist = []string{"192.0.2.0/24"}
	assert.Contains(t, send(), "These rules would block your current address.")
	cfg.Blocklist = []string{"invalid"}
	assert.Contains(t, send(), `"success":false`)
	var count int64
	require.NoError(t, db.Model(&model.Option{}).Count(&count).Error)
	assert.Zero(t, count)
	cfg.Blocklist = []string{"198.51.100.9/24"}
	response := send()
	require.Contains(t, response, `"success":true`)
	assert.NotContains(t, response, "secret_key")
	assert.Contains(t, response, `"blocklist":["198.51.100.0/24"]`)
	cfg.Enabled = false
	assert.Contains(t, send(), "Rules changed. Refresh and try again.")
	assert.True(t, system_setting.GetIPRiskConfig().Enabled)
	var stored model.Option
	require.NoError(t, db.First(&stored, &model.Option{Key: system_setting.IPRiskOptionKey}).Error)
	assert.Contains(t, stored.Value, `"enabled":true`)
}
