package model

import (
	"sync"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestSearchRedemptionsFiltersAndPaginates(t *testing.T) {
	require.NoError(t, DB.AutoMigrate(&Redemption{}))
	require.NoError(t, DB.Session(&gorm.Session{AllowGlobalUpdate: true}).Unscoped().Delete(&Redemption{}).Error)
	t.Cleanup(func() {
		require.NoError(t, DB.Session(&gorm.Session{AllowGlobalUpdate: true}).Unscoped().Delete(&Redemption{}).Error)
	})

	now := common.GetTimestamp()
	redemptions := []Redemption{
		{Id: 1, Name: "alpha-active", Key: "00000000000000000000000000000001", Status: common.RedemptionCodeStatusEnabled, ExpiredTime: 0},
		{Id: 2, Name: "alpha-future", Key: "00000000000000000000000000000002", Status: common.RedemptionCodeStatusEnabled, ExpiredTime: now + 3600},
		{Id: 3, Name: "alpha-expired", Key: "00000000000000000000000000000003", Status: common.RedemptionCodeStatusEnabled, ExpiredTime: now - 10},
		{Id: 4, Name: "beta-disabled", Key: "00000000000000000000000000000004", Status: common.RedemptionCodeStatusDisabled, ExpiredTime: 0},
		{Id: 5, Name: "beta-used", Key: "00000000000000000000000000000005", Status: common.RedemptionCodeStatusUsed, ExpiredTime: 0},
	}
	require.NoError(t, DB.Create(&redemptions).Error)

	tests := []struct {
		name      string
		keyword   string
		status    string
		startIdx  int
		num       int
		wantTotal int64
		wantIds   []int
	}{
		{
			name:      "no filters returns all rows",
			num:       10,
			wantTotal: 5,
			wantIds:   []int{5, 4, 3, 2, 1},
		},
		{
			name:      "keyword filters by name prefix",
			keyword:   "alpha",
			num:       10,
			wantTotal: 3,
			wantIds:   []int{3, 2, 1},
		},
		{
			name:      "enabled status excludes expired rows",
			status:    "1",
			num:       10,
			wantTotal: 2,
			wantIds:   []int{2, 1},
		},
		{
			name:      "expired status returns enabled expired rows",
			status:    "expired",
			num:       10,
			wantTotal: 1,
			wantIds:   []int{3},
		},
		{
			name:      "disabled status",
			status:    "2",
			num:       10,
			wantTotal: 1,
			wantIds:   []int{4},
		},
		{
			name:      "used status",
			status:    "3",
			num:       10,
			wantTotal: 1,
			wantIds:   []int{5},
		},
		{
			name:      "pagination keeps unpaged total",
			startIdx:  1,
			num:       2,
			wantTotal: 5,
			wantIds:   []int{4, 3},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rows, total, err := SearchRedemptions(tt.keyword, tt.status, "", tt.startIdx, tt.num)
			require.NoError(t, err)
			assert.Equal(t, tt.wantTotal, total)
			gotIds := make([]int, 0, len(rows))
			for _, row := range rows {
				gotIds = append(gotIds, row.Id)
			}
			assert.Equal(t, tt.wantIds, gotIds)
		})
	}
}

func TestRedemptionBatchSummaryFilterAndCSVExport(t *testing.T) {
	require.NoError(t, DB.AutoMigrate(&Redemption{}))
	require.NoError(t, DB.Session(&gorm.Session{AllowGlobalUpdate: true}).Unscoped().Delete(&Redemption{}).Error)
	t.Cleanup(func() {
		require.NoError(t, DB.Session(&gorm.Session{AllowGlobalUpdate: true}).Unscoped().Delete(&Redemption{}).Error)
	})

	now := common.GetTimestamp()
	batchID := "01234567890123456789012345678901"
	require.NoError(t, DB.Create([]Redemption{
		{BatchId: batchID, Key: "10000000000000000000000000000001", Name: "=campaign", Status: common.RedemptionCodeStatusEnabled, CreatedTime: now, ExpiredTime: 0},
		{BatchId: batchID, Key: "10000000000000000000000000000002", Name: "campaign", Status: common.RedemptionCodeStatusUsed, CreatedTime: now, UsedUserId: 7},
		{BatchId: "11234567890123456789012345678901", Key: "10000000000000000000000000000003", Name: "other", Status: common.RedemptionCodeStatusEnabled, CreatedTime: now, ExpiredTime: now - 1},
	}).Error)

	batches, err := GetRedemptionBatches()
	require.NoError(t, err)
	require.Len(t, batches, 2)
	var selected *RedemptionBatch
	for i := range batches {
		if batches[i].BatchId == batchID {
			selected = &batches[i]
		}
	}
	require.NotNil(t, selected)
	assert.EqualValues(t, 2, selected.Total)
	assert.EqualValues(t, 1, selected.Unused)
	assert.EqualValues(t, 1, selected.Used)

	rows, total, err := SearchRedemptions("", "", batchID, 0, 20)
	require.NoError(t, err)
	require.EqualValues(t, 2, total)
	require.Len(t, rows, 2)

	csvData, err := ExportRedemptionBatch(batchID)
	require.NoError(t, err)
	csvText := string(csvData)
	assert.Contains(t, csvText, "'=campaign")
	assert.Contains(t, csvText, "10000000000000000000000000000001")
	_, err = ExportRedemptionBatch("invalid")
	require.Error(t, err)
}

func setupRedeemFixture(t *testing.T, quota int) (userId int, key string) {
	t.Helper()
	require.NoError(t, DB.AutoMigrate(&Redemption{}))
	require.NoError(t, DB.Session(&gorm.Session{AllowGlobalUpdate: true}).Unscoped().Delete(&Redemption{}).Error)
	t.Cleanup(func() {
		require.NoError(t, DB.Session(&gorm.Session{AllowGlobalUpdate: true}).Unscoped().Delete(&Redemption{}).Error)
		DB.Exec("DELETE FROM users")
		DB.Exec("DELETE FROM logs")
	})

	user := &User{Username: "redeem-user", Password: "password", Status: common.UserStatusEnabled, Quota: 0}
	require.NoError(t, DB.Create(user).Error)

	key = "10000000000000000000000000000001"
	redemption := &Redemption{
		Name:        "redeem-test",
		Key:         key,
		Status:      common.RedemptionCodeStatusEnabled,
		Quota:       quota,
		CreatedTime: common.GetTimestamp(),
	}
	require.NoError(t, DB.Create(redemption).Error)
	return user.Id, key
}

func TestRedeemCreditsQuotaExactlyOnce(t *testing.T) {
	userId, key := setupRedeemFixture(t, 500)

	quota, err := Redeem(key, userId)
	require.NoError(t, err)
	assert.Equal(t, 500, quota)

	var user User
	require.NoError(t, DB.First(&user, "id = ?", userId).Error)
	assert.Equal(t, 500, user.Quota)

	var redemption Redemption
	require.NoError(t, DB.First(&redemption, "name = ?", "redeem-test").Error)
	assert.Equal(t, common.RedemptionCodeStatusUsed, redemption.Status)
	assert.Equal(t, userId, redemption.UsedUserId)

	// Redeeming the same code again must fail and must not credit quota.
	_, err = Redeem(key, userId)
	require.Error(t, err)
	require.NoError(t, DB.First(&user, "id = ?", userId).Error)
	assert.Equal(t, 500, user.Quota)
}

func TestRedemptionUsedCodeCannotBeReenabledByStaleEdit(t *testing.T) {
	userID, key := setupRedeemFixture(t, 500)
	code, err := GetRedemptionByKey(key)
	require.NoError(t, err)
	_, err = Redeem(key, userID)
	require.NoError(t, err)
	code.Status = common.RedemptionCodeStatusEnabled
	require.NoError(t, code.Update())
	_, err = Redeem(key, userID)
	require.Error(t, err)
	var user User
	require.NoError(t, DB.First(&user, userID).Error)
	assert.Equal(t, 500, user.Quota)
}

func TestRedemptionRiskReviewExemptsOnlySelectedAccountAndCanBeRevoked(t *testing.T) {
	userID, key := setupRedeemFixture(t, 500)
	require.NoError(t, DB.AutoMigrate(&RedemptionRiskEvent{}, &RedemptionWhitelist{}, &RedemptionRestriction{}, &BotProtectionState{}))
	t.Cleanup(func() {
		for _, row := range []any{&RedemptionRiskEvent{}, &RedemptionWhitelist{}, &RedemptionRestriction{}} {
			require.NoError(t, DB.Session(&gorm.Session{AllowGlobalUpdate: true}).Delete(row).Error)
		}
	})
	code, err := GetRedemptionByKey(key)
	require.NoError(t, err)
	require.NoError(t, DB.Model(code).Updates(map[string]any{"restriction_type": 1, "campaign": "risk-review", "limit_days": 7}).Error)
	identity := RedemptionIdentity{BrowserID: "review-browser", IP: "review-ip", DeviceFingerprint: "review-device"}
	_, err = RedeemWithIdentity(key, userID, identity)
	require.NoError(t, err)
	require.NoError(t, RecordRedemptionRiskAttempt(key, userID, identity, "redeemed"))
	require.NoError(t, RecordRedemptionRiskAttempt(key, userID+100, identity, "redemption campaign limit reached"))
	rows, total, err := GetRedemptionRiskEvents("", "", 0, 20)
	require.NoError(t, err)
	require.EqualValues(t, 1, total)
	require.Len(t, rows, 1)
	assert.Contains(t, rows[0].AssociatedUserIDs, userID)
	require.NoError(t, ReviewRedemptionRiskEvent(rows[0].ID, 1, true, "review"))
	require.NoError(t, CheckRedemptionCampaignEligibility(code, userID+100, identity, common.GetTimestamp()))
	assert.ErrorIs(t, CheckRedemptionCampaignEligibility(code, userID+101, identity, common.GetTimestamp()), ErrRedemptionCampaignLimit)
	require.NoError(t, ReviewRedemptionRiskEvent(rows[0].ID, 1, false, "revoke"))
	assert.ErrorIs(t, CheckRedemptionCampaignEligibility(code, userID+100, identity, common.GetTimestamp()), ErrRedemptionCampaignLimit)
}

func TestRedemptionPreviewChecksEligibilityWithoutConsuming(t *testing.T) {
	userID, key := setupRedeemFixture(t, 500)
	code, err := GetRedemptionByKey(key)
	require.NoError(t, err)
	for _, test := range []struct {
		name     string
		updates  map[string]any
		eligible bool
	}{
		{"future", map[string]any{"starts_time": common.GetTimestamp() + 3600}, false},
		{"balance", map[string]any{"starts_time": 0, "min_balance": 100}, false},
		{"group", map[string]any{"min_balance": 0, "allowed_groups": "not-my-group"}, false},
		{"eligible", map[string]any{"allowed_groups": ""}, true},
	} {
		t.Run(test.name, func(t *testing.T) {
			require.NoError(t, DB.Model(code).Updates(test.updates).Error)
			preview, err := PreviewRedemption(key, userID)
			require.NoError(t, err)
			assert.Equal(t, test.eligible, preview.Eligible)
			var current Redemption
			require.NoError(t, DB.First(&current, code.Id).Error)
			assert.Equal(t, common.RedemptionCodeStatusEnabled, current.Status)
		})
	}
}

// Exactly one of several concurrent redeems of the same code may win, and
// quota must be credited exactly once.
func TestRedeemConcurrentSingleSuccess(t *testing.T) {
	userId, key := setupRedeemFixture(t, 300)

	const goroutines = 5
	successes := make([]bool, goroutines)
	var wg sync.WaitGroup
	wg.Add(goroutines)
	for i := range goroutines {
		go func(idx int) {
			defer wg.Done()
			if _, err := Redeem(key, userId); err == nil {
				successes[idx] = true
			}
		}(i)
	}
	wg.Wait()

	successCount := 0
	for _, ok := range successes {
		if ok {
			successCount++
		}
	}
	assert.Equal(t, 1, successCount, "exactly one concurrent redeem should succeed")

	var user User
	require.NoError(t, DB.First(&user, "id = ?", userId).Error)
	assert.Equal(t, 300, user.Quota, "quota must be credited exactly once")
}
