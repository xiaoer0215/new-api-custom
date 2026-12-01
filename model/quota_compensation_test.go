package model

import (
	"fmt"
	"path/filepath"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestQuotaCompensationCandidatesRespectOperatorRoleAndUsageWindow(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "compensation.db")), &gorm.Config{})
	require.NoError(t, err)
	conn, err := db.DB()
	require.NoError(t, err)
	oldDB, oldLogDB, oldGroupCol := DB, LOG_DB, commonGroupCol
	DB, LOG_DB, commonGroupCol = db, db, "`group`"
	t.Cleanup(func() { DB, LOG_DB, commonGroupCol = oldDB, oldLogDB, oldGroupCol; _ = conn.Close() })
	require.NoError(t, db.AutoMigrate(&User{}, &Log{}))
	for i, role := range []int{common.RoleCommonUser, common.RoleAdminUser, common.RoleRootUser, common.RoleCommonUser, common.RoleCommonUser} {
		user := User{Id: i + 1, Username: fmt.Sprintf("user%d", i+1), AffCode: fmt.Sprintf("aff%d", i+1), Role: role, Status: common.UserStatusEnabled, Group: "default"}
		if i == 3 {
			user.Status = common.UserStatusDisabled
		}
		if i == 4 {
			user.Group = "vip"
		}
		require.NoError(t, db.Create(&user).Error)
		require.NoError(t, db.Create(&Log{UserId: user.Id, CreatedAt: 150, Type: LogTypeConsume, Quota: 4527}).Error)
	}
	// End is exclusive; neither earlier nor later consumption belongs to this compensation.
	for _, stamp := range []int64{99, 200} {
		require.NoError(t, db.Create(&Log{UserId: 3, CreatedAt: stamp, Type: LogTypeConsume, Quota: 900}).Error)
	}
	for _, tc := range []struct {
		name string
		role int
		ids  []int
	}{
		{"root includes own usage", common.RoleRootUser, []int{1, 2, 3}},
		{"admin excludes peer and root", common.RoleAdminUser, []int{1}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			rows, err := GetQuotaCompensationCandidates(100, 200, []string{"default"}, 500, tc.role)
			require.NoError(t, err)
			ids := make([]int, 0, len(rows))
			for _, row := range rows {
				ids = append(ids, row.UserID)
				assert.Equal(t, int64(4527), row.Used)
			}
			assert.ElementsMatch(t, tc.ids, ids)
		})
	}
	_, err = GetQuotaCompensationCandidates(100, 200, nil, 500, common.RoleCommonUser)
	assert.ErrorIs(t, err, ErrUserQuotaPermission)
}
