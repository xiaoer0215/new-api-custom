package model

import (
	"testing"

	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestSubscriptionPlanArchiveSQLiteMigration(t *testing.T) {
	originalDB := DB
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	DB = db
	t.Cleanup(func() {
		DB = originalDB
		sqlDB, _ := db.DB()
		_ = sqlDB.Close()
	})
	require.NoError(t, ensureSubscriptionPlanTableSQLite())
	require.True(t, DB.Migrator().HasColumn(&SubscriptionPlan{}, "DeletedAt"))
	plan := SubscriptionPlan{Title: "Preserved", Enabled: true}
	require.NoError(t, DB.Create(&plan).Error)
	require.NoError(t, DB.Migrator().DropColumn(&SubscriptionPlan{}, "DeletedAt"))
	require.NoError(t, ensureSubscriptionPlanTableSQLite())
	require.NoError(t, ensureSubscriptionPlanTableSQLite())
	var existing SubscriptionPlan
	require.NoError(t, DB.First(&existing, plan.Id).Error)
	require.Equal(t, "Preserved", existing.Title)
	require.False(t, existing.DeletedAt.Valid)
}

func TestDeleteSubscriptionPlanEligibilityAndHistory(t *testing.T) {
	for _, tc := range []struct {
		name     string
		status   string
		endDelta int64
		blocked  bool
	}{
		{"never subscribed", "", 0, false},
		{"active", "active", 3600, true},
		{"expired before cleanup", "active", -1, false},
		{"expired", "expired", -1, false},
		{"invalidated", "cancelled", 3600, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			truncateTables(t)
			plan := SubscriptionPlan{Title: "History plan", Enabled: true}
			require.NoError(t, DB.Create(&plan).Error)
			defer InvalidateSubscriptionPlanCache(plan.Id)
			if tc.status != "" {
				require.NoError(t, DB.Create(&UserSubscription{
					UserId: 12, PlanId: plan.Id, Status: tc.status,
					EndTime: GetDBTimestamp() + tc.endDelta,
				}).Error)
			}
			err := AdminDeleteSubscriptionPlan(plan.Id)
			if tc.blocked {
				require.ErrorIs(t, err, ErrSubscriptionPlanInUse)
				require.NoError(t, DB.First(&SubscriptionPlan{}, plan.Id).Error)
				return
			}
			require.NoError(t, err)
			require.ErrorIs(t, DB.First(&SubscriptionPlan{}, plan.Id).Error, gorm.ErrRecordNotFound)
			var archived SubscriptionPlan
			require.NoError(t, DB.Unscoped().First(&archived, plan.Id).Error)
			require.True(t, archived.DeletedAt.Valid)
			require.False(t, archived.Enabled)
			if tc.status != "" {
				rows, total, err := ListAdminSubscriptions("History plan", "", 0, 0, 20)
				require.NoError(t, err)
				require.EqualValues(t, 1, total)
				require.Equal(t, "History plan", rows[0].PlanTitle)
				require.NotEqual(t, "active", rows[0].EffectiveStatus)
			}
			// A stale cached plan must not allow a new subscription after deletion.
			err = DB.Transaction(func(tx *gorm.DB) error {
				_, err := CreateUserSubscriptionFromPlanTx(tx, 12, &plan, "admin")
				return err
			})
			require.ErrorIs(t, err, gorm.ErrRecordNotFound)
		})
	}
}

func TestDeleteSubscriptionPlanPreservesPendingPayment(t *testing.T) {
	truncateTables(t)
	plan := SubscriptionPlan{Title: "Pending plan", Enabled: true}
	require.NoError(t, DB.Create(&plan).Error)
	order := SubscriptionOrder{PlanId: plan.Id, UserId: 12, TradeNo: "pending-delete", Status: "pending"}
	require.NoError(t, order.Insert())
	require.ErrorIs(t, AdminDeleteSubscriptionPlan(plan.Id), ErrSubscriptionPlanPendingOrders)
	require.NoError(t, DB.Model(&order).Update("status", "expired").Error)
	require.NoError(t, AdminDeleteSubscriptionPlan(plan.Id))
	order.Id = 0
	order.TradeNo = "deleted-plan"
	require.ErrorIs(t, order.Insert(), gorm.ErrRecordNotFound)
}

func TestListAdminSubscriptionsFiltersAndPaginates(t *testing.T) {
	truncateTables(t)
	plan := SubscriptionPlan{Title: "Pro"}
	require.NoError(t, DB.Create(&plan).Error)
	user := User{Username: "subscriber", DisplayName: "Subscriber"}
	require.NoError(t, DB.Create(&user).Error)
	now := GetDBTimestamp()
	for _, end := range []int64{now + 3600, now - 1} {
		require.NoError(t, DB.Create(&UserSubscription{
			UserId: user.Id, PlanId: plan.Id, Status: "active", EndTime: end,
		}).Error)
	}
	rows, total, err := ListAdminSubscriptions("subscriber", "expired", plan.Id, 0, 20)
	require.NoError(t, err)
	require.EqualValues(t, 1, total)
	require.Equal(t, "expired", rows[0].EffectiveStatus)
	require.Equal(t, user.Username, rows[0].Username)
	rows, total, err = ListAdminSubscriptions("", "", 0, 1, 1)
	require.NoError(t, err)
	require.EqualValues(t, 2, total)
	require.Len(t, rows, 1)
	rows, total, err = ListAdminSubscriptions("no-match", "", 0, 0, 20)
	require.NoError(t, err)
	require.Zero(t, total)
	require.Empty(t, rows)
}
