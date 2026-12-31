package model

import (
	"context"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestAllocateMarginQuotaUsesFIFOAndSnapshotsCommission(t *testing.T) {
	batches := []costMarginBatch{
		{id: 11, quota: 4_000_000, remaining: 4_000_000, commission: 400_000, commissionKnown: true, kind: "first", rate: 10},
		{id: 12, quota: 6_000_000, remaining: 6_000_000, commission: 660_000, commissionKnown: true, kind: "repeat", rate: 11},
	}
	parts, commission, known := allocateMarginQuota(batches, 10_000_000, 1_000_000, 100, false)
	require.Len(t, parts, 2)
	require.True(t, known)
	require.InDelta(t, 1.06, commission, 0.000001)
	require.Equal(t, "topup-11", parts[0].Batch)
	require.Equal(t, "topup-12", parts[1].Batch)
	require.InDelta(t, 4, parts[0].Amount, 0.000001)
	require.InDelta(t, 6, parts[1].Amount, 0.000001)
}

func TestAllocateMarginQuotaMarksMissingCommissionUnknown(t *testing.T) {
	batches := []costMarginBatch{{id: 13, quota: 1_000_000, remaining: 1_000_000}}
	_, _, known := allocateMarginQuota(batches, 500_000, 1_000_000, 100, false)
	require.False(t, known)
}

func TestAllocateMarginQuotaDoesNotSpendFutureTopUps(t *testing.T) {
	batches := []costMarginBatch{
		{id: 11, createdAt: 10, quota: 3_000_000, remaining: 3_000_000, commissionKnown: true},
		{id: 12, createdAt: 20, quota: 5_000_000, remaining: 5_000_000, commissionKnown: true},
	}

	parts, commission, known := allocateMarginQuota(batches, 5_000_000, 1_000_000, 15, false)
	require.Len(t, parts, 1)
	assert.Equal(t, "topup-11", parts[0].Batch)
	assert.InDelta(t, 3, parts[0].Amount, 0.000001)
	assert.Zero(t, commission)
	require.False(t, known, "the unavailable quota must remain unallocated and unknown")
	assert.EqualValues(t, 5_000_000, batches[1].remaining, "future top-up must not be consumed")
}

func TestMarginTopUpQuotaExcludesRefundAndBalance(t *testing.T) {
	order := &TopUp{Status: "success", PaymentMethod: PaymentMethodBalance, CreditedQuota: 10, RefundedQuota: 2}
	require.Zero(t, marginTopUpQuota(order))
	order.PaymentMethod = "stripe"
	require.EqualValues(t, 8, marginTopUpQuota(order))
}

func openCostMarginTestDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	conn, err := db.DB()
	require.NoError(t, err)
	conn.SetMaxOpenConns(1)
	oldDB, oldLogDB := DB, LOG_DB
	DB, LOG_DB = db, db
	t.Cleanup(func() {
		DB, LOG_DB = oldDB, oldLogDB
		assert.NoError(t, conn.Close())
	})
	require.NoError(t, db.AutoMigrate(&User{}, &TopUp{}, &AffiliateCommissionRecord{}, &Log{}, &Channel{}, &Sub2APIUsageCostBatch{}, &Sub2APIUsageUnallocatedInterval{}, &OpenAIUsageUnallocatedInterval{}, &CostMarginWalletDebit{}))
	return db
}

func loadMarginBatches(userID int, before int64) ([]costMarginBatch, costMarginPayer, error) {
	batches, payers, err := loadMarginFunding(context.Background(), []int{userID}, before)
	return batches[userID], payers[userID], err
}

func TestLoadMarginBatchesDistinguishesNoInviterFromMissingCommissionHistory(t *testing.T) {
	db := openCostMarginTestDB(t)
	require.NoError(t, db.Create(&[]User{
		{Id: 1, Username: "direct", AffCode: "direct-code", InviterId: 0},
		{Id: 2, Username: "invited", AffCode: "invited-code", InviterId: 9},
	}).Error)
	require.NoError(t, db.Create(&[]TopUp{
		{Id: 11, UserId: 1, TradeNo: "direct-topup", Status: common.TopUpStatusSuccess, CreditedQuota: 1_000_000, CompleteTime: 10},
		{Id: 12, UserId: 2, TradeNo: "invited-topup", Status: common.TopUpStatusSuccess, CreditedQuota: 1_000_000, CompleteTime: 10},
	}).Error)

	direct, directPayer, err := loadMarginBatches(1, 10)
	require.NoError(t, err)
	require.Len(t, direct, 1)
	assert.True(t, direct[0].commissionKnown)
	assert.Zero(t, direct[0].commission)
	_, _, known := allocateMarginQuota(nil, 500_000, 1_000_000, 10, directPayer.knowsNoCommissionAt(10))
	assert.True(t, known, "a known no-inviter user has zero commission even when the consumed quota has no paid top-up batch")

	invited, invitedPayer, err := loadMarginBatches(2, 10)
	require.NoError(t, err)
	require.Len(t, invited, 1)
	assert.False(t, invited[0].commissionKnown, "missing records for an active inviter do not prove zero commission")
	_, _, known = allocateMarginQuota(nil, 500_000, 1_000_000, 10, invitedPayer.knowsNoCommissionAt(10))
	assert.False(t, known, "a missing funding batch for an active inviter leaves commission unknown")
}

func TestLoadMarginBatchesKnowsPostUnbindTopUpsHaveNoCommission(t *testing.T) {
	db := openCostMarginTestDB(t)
	require.NoError(t, db.Create(&User{Id: 2, Username: "unbound", AffCode: "unbound-code", InviterId: 9, AffiliateUnboundAt: 20}).Error)
	require.NoError(t, db.Create(&[]TopUp{
		{Id: 11, UserId: 2, TradeNo: "pre-unbind-topup", Status: common.TopUpStatusSuccess, CreditedQuota: 1_000_000, CompleteTime: 10},
		{Id: 12, UserId: 2, TradeNo: "post-unbind-topup", Status: common.TopUpStatusSuccess, CreditedQuota: 1_000_000, CompleteTime: 30},
	}).Error)

	batches, payer, err := loadMarginBatches(2, 30)
	require.NoError(t, err)
	require.Len(t, batches, 2)
	assert.False(t, batches[0].commissionKnown, "unbinding must preserve uncertainty for earlier missing ledger rows")
	assert.True(t, batches[1].commissionKnown)
	assert.Zero(t, batches[1].commission)
	assert.False(t, payer.knowsNoCommissionAt(10))
	assert.True(t, payer.knowsNoCommissionAt(30))
}

func TestLoadMarginBatchesReturnsCommissionQueryErrors(t *testing.T) {
	db := openCostMarginTestDB(t)
	require.NoError(t, db.Create(&User{Id: 2, Username: "invited", AffCode: "invited-code", InviterId: 9}).Error)
	require.NoError(t, db.Create(&TopUp{Id: 11, UserId: 2, TradeNo: "invited-topup", Status: common.TopUpStatusSuccess, CreditedQuota: 1_000_000, CompleteTime: 10}).Error)
	require.NoError(t, db.Migrator().DropTable(&AffiliateCommissionRecord{}))

	_, _, err := loadMarginBatches(2, 10)
	require.Error(t, err)
}

func TestGetCostMarginSkipsChannelTestsWithoutConsumingWalletQuota(t *testing.T) {
	db := openCostMarginTestDB(t)
	oldQuotaPerUnit := common.QuotaPerUnit
	common.QuotaPerUnit = 1_000_000
	t.Cleanup(func() { common.QuotaPerUnit = oldQuotaPerUnit })
	require.NoError(t, db.Create(&User{Id: 1, Username: "direct", AffCode: "direct-code"}).Error)
	require.NoError(t, db.Create(&TopUp{Id: 11, UserId: 1, TradeNo: "direct-topup", Status: common.TopUpStatusSuccess, CreditedQuota: 5_000_000, CompleteTime: 10}).Error)
	require.NoError(t, db.Create(&[]Log{
		{Id: 21, UserId: 1, Type: LogTypeConsume, CreatedAt: 20, Quota: 2_000_000},
		{Id: 22, UserId: 1, Type: LogTypeConsume, CreatedAt: 25, Quota: 2_000_000, Other: `{"channel_test":true}`},
		{Id: 23, UserId: 1, Type: LogTypeConsume, CreatedAt: 30, Quota: 2_000_000},
	}).Error)

	page, err := GetCostMargin(context.Background(), 1, 40, 0)
	require.NoError(t, err)
	require.Len(t, page.Items, 2)
	byID := map[int]CostMarginItem{}
	for _, item := range page.Items {
		byID[item.ID] = item
	}
	assert.NotContains(t, byID, 22)
	assert.Equal(t, "topup-11", byID[23].Portions[0].Batch)
	assert.InDelta(t, 1, byID[23].Portions[0].Remaining, 0.000001, "channel test must not consume the FIFO balance")
}

func TestGetCostMarginUsesSmallPagesForProgressiveLoading(t *testing.T) {
	db := openCostMarginTestDB(t)
	logs := make([]Log, costMarginPageSize+1)
	for i := range logs {
		logs[i] = Log{
			Id:        i + 1,
			UserId:    1,
			Type:      LogTypeConsume,
			CreatedAt: 20,
			Quota:     1,
		}
	}
	require.NoError(t, db.Create(&logs).Error)

	first, err := GetCostMargin(context.Background(), 1, 30, 0)
	require.NoError(t, err)
	require.Len(t, first.Items, costMarginPageSize)
	assert.True(t, first.HasMore)
	assert.Equal(t, 2, first.NextID)

	second, err := GetCostMargin(context.Background(), 1, 30, first.NextID)
	require.NoError(t, err)
	require.Len(t, second.Items, 1)
	assert.False(t, second.HasMore)
	assert.Equal(t, 1, second.Items[0].ID)
}

func TestGetCostMarginAttachesBatchToOnlyExplicitCallsAndKeepsCallCostsUnknown(t *testing.T) {
	db := openCostMarginTestDB(t)
	require.NoError(t, db.Create(&[]Log{
		{Id: 40, UserId: 1, ChannelId: 11, Type: LogTypeConsume, CreatedAt: 20, Quota: 100_000},
		{Id: 41, UserId: 1, ChannelId: 11, Type: LogTypeConsume, CreatedAt: 21, Quota: 100_000},
		{Id: 42, UserId: 1, ChannelId: 11, Type: LogTypeConsume, CreatedAt: 22, Quota: 100_000},
	}).Error)
	require.NoError(t, db.Create(&Sub2APIUsageCostBatch{
		ChannelID:  11,
		Period:     "2026-12-25",
		FirstLogID: 40,
		LastLogID:  42,
		Calls:      2,
		Cost:       0.0042,
		LogIDs:     "40,42",
	}).Error)

	page, err := GetCostMargin(context.Background(), 1, 30, 0)
	require.NoError(t, err)
	require.Len(t, page.Items, 3)
	byID := map[int]CostMarginItem{}
	for _, item := range page.Items {
		byID[item.ID] = item
		assert.Nil(t, item.Cost, "aggregate total must not be assigned as a per-call cost")
	}
	for _, id := range []int{40, 42} {
		batch := byID[id].CostBatch
		require.NotNil(t, batch)
		assert.Equal(t, 40, batch.FirstID)
		assert.Equal(t, 42, batch.LastID)
		assert.Equal(t, 2, batch.Calls)
		assert.InDelta(t, 0.0042, batch.Cost, 1e-12)
	}
	assert.Nil(t, byID[41].CostBatch, "an unlisted log inside the ID range must not inherit the batch")
}

func TestGetCostMarginHidesBatchContainingChannelTests(t *testing.T) {
	db := openCostMarginTestDB(t)
	require.NoError(t, db.Create(&[]Log{
		{Id: 50, UserId: 1, ChannelId: 11, Type: LogTypeConsume, CreatedAt: 20, Quota: 100_000},
		{Id: 51, UserId: 1, ChannelId: 11, Type: LogTypeConsume, CreatedAt: 21, Quota: 100_000},
	}).Error)
	require.NoError(t, db.Create(&Sub2APIUsageCostBatch{
		ChannelID:    11,
		Period:       "2026-12-25",
		FirstLogID:   50,
		LastLogID:    51,
		Calls:        2,
		Cost:         0.0042,
		LogIDs:       "50,51",
		ContainsTest: true,
	}).Error)

	page, err := GetCostMargin(context.Background(), 1, 30, 0)
	require.NoError(t, err)
	require.Len(t, page.Items, 2)
	for _, item := range page.Items {
		assert.Nil(t, item.CostBatch, "a batch containing channel tests must not be shown on call details")
		assert.Equal(t, "channel_test", item.CostReason)
		assert.Nil(t, item.Cost)
	}
}

func TestGetCostMarginMatchesRecordedReasonsAcrossPagesAndDoesNotOverrideBill(t *testing.T) {
	db := openCostMarginTestDB(t)
	require.NoError(t, db.Create(&[]Log{
		{Id: 40, UserId: 1, ChannelId: 11, Type: LogTypeConsume, CreatedAt: 20},
		{Id: 41, UserId: 1, ChannelId: 12, Type: LogTypeConsume, CreatedAt: 21},
		{Id: 42, UserId: 1, ChannelId: 11, Type: LogTypeConsume, CreatedAt: 22, Other: `{"admin_info":{"upstream_cost_usd":0.07}}`},
		{Id: 43, UserId: 1, ChannelId: 12, Type: LogTypeConsume, CreatedAt: 23},
	}).Error)
	require.NoError(t, db.Create(&Sub2APIUsageUnallocatedInterval{
		ChannelID: 10, ChannelIDs: "[10,11]", Period: "1970-01-01",
		FirstLogID: 40, LastLogID: 42, SampledAt: 50, Reason: "stable_usage_log_mismatch",
	}).Error)
	require.NoError(t, db.Create(&OpenAIUsageUnallocatedInterval{
		ChannelID: 12, Period: "1970-01", LogIDs: "41", ToSampledAt: 60, Reason: "late_local_log",
	}).Error)
	page, err := GetCostMargin(context.Background(), 1, 25, 45)
	require.NoError(t, err)
	require.Len(t, page.Items, 4)
	assert.Empty(t, page.Items[0].CostReason)
	assert.Empty(t, page.Items[1].CostReason)
	require.NotNil(t, page.Items[1].Cost)
	assert.Equal(t, 0.07, *page.Items[1].Cost)
	assert.Equal(t, "late_local_log", page.Items[2].CostReason)
	assert.EqualValues(t, 60, page.Items[2].SampledAt)
	assert.Equal(t, "stable_usage_log_mismatch", page.Items[3].CostReason)
	assert.EqualValues(t, 50, page.Items[3].SampledAt)
	assert.Nil(t, page.Items[3].Cost)
}

func TestGetCostMarginAssociatesOnlySameUserRequestEvidence(t *testing.T) {
	db := openCostMarginTestDB(t)
	require.NoError(t, db.Create(&[]Log{
		{Id: 101, Type: LogTypeError, UserId: 1, RequestId: "r1", CreatedAt: 19, ChannelId: 10, Other: `{"empty_failure":true}`},
		{Id: 102, Type: LogTypeConsume, UserId: 1, RequestId: "r1", CreatedAt: 20, ChannelId: 11, Quota: 1200, PromptTokens: 7, Other: `{"stream_status":{"end_reason":"client_gone"},"admin_info":{"use_channel":["10","11"],"upstream_cost_usd":0.001,"upstream_cost_source":"delta","upstream_cost_sampled_at":35}}`},
		{Id: 103, Type: LogTypeRefund, UserId: 1, RequestId: "r1", CreatedAt: 21, Quota: 100},
		{Id: 104, Type: LogTypeRefund, UserId: 2, RequestId: "r1", CreatedAt: 21, Quota: 400},
		{Id: 105, Type: LogTypeRefund, UserId: 1, RequestId: "r2", CreatedAt: 21, Quota: 500},
		{Id: 106, Type: LogTypeConsume, UserId: 1, RequestId: "r3", CreatedAt: 21, Other: `{"tool_surcharges":[{"name":"search"}]}`},
		{Id: 107, Type: LogTypeConsume, UserId: 1, CreatedAt: 22},
	}).Error)
	page, err := GetCostMargin(context.Background(), 20, 23, 0)
	require.NoError(t, err)
	require.Len(t, page.Items, 3)
	assert.Empty(t, page.Items[0].Response, "zero output alone must not count as an empty response")
	assert.Equal(t, "tool_charge", page.Items[1].Response)
	item := page.Items[2]
	assert.Equal(t, "client_gone", item.Response)
	assert.Equal(t, []int{10, 11}, item.Attempts)
	assert.Equal(t, 7, item.Input)
	assert.EqualValues(t, 35, item.SampledAt)
	assert.Equal(t, float64(1200)/common.QuotaPerUnit, item.Price)
	require.Len(t, item.Events, 2)
	assert.Equal(t, "empty_response", item.Events[0].Kind)
	assert.Nil(t, item.Events[0].Cost)
	assert.Equal(t, "refund", item.Events[1].Kind)
	require.NotNil(t, item.Events[1].Refund)
	assert.Equal(t, float64(100)/common.QuotaPerUnit, *item.Events[1].Refund)
}

func TestGetCostMarginReturnsUnallocatedIntervalsOnlyOnFirstPageAndInRange(t *testing.T) {
	db := openCostMarginTestDB(t)
	require.NoError(t, db.Create(&Channel{Id: 11, Name: "OpenAI channel"}).Error)
	firstAmount, secondAmount := 0.5, 0.2
	require.NoError(t, db.Create(&[]OpenAIUsageUnallocatedInterval{
		{ChannelID: 11, Period: "2026-12", ToSampledAt: 20, Amount: &firstAmount, Reason: "multiple_pending_calls", Calls: 2},
		{ChannelID: 11, Period: "2026-12", ToSampledAt: 30, Amount: &secondAmount, Reason: "unmatched_upstream_delta", Calls: 0},
	}).Error)

	page, err := GetCostMargin(context.Background(), 10, 30, 0)
	require.NoError(t, err)
	require.Len(t, page.UnallocatedCosts, 1)
	assert.Equal(t, "OpenAI channel", page.UnallocatedCosts[0].ChannelName)
	require.NotNil(t, page.UnallocatedCosts[0].Amount)
	assert.InDelta(t, 0.5, *page.UnallocatedCosts[0].Amount, 1e-12)

	continued, err := GetCostMargin(context.Background(), 10, 30, 1)
	require.NoError(t, err)
	assert.Empty(t, continued.UnallocatedCosts)
}

func TestGetCostMarginIncludesSub2APIUnallocatedIntervals(t *testing.T) {
	db := openCostMarginTestDB(t)
	require.NoError(t, db.Create(&[]Channel{
		{Id: 11, Name: "Shared channel A"},
		{Id: 12, Name: "Shared channel B"},
	}).Error)
	require.NoError(t, db.Create(&[]Sub2APIUsageUnallocatedInterval{
		{ChannelID: 11, GroupKey: "shared", ChannelIDs: "[11,12]", Period: "2026-12-26", SampledAt: 20, FromSampledAt: 10, Cost: 0.4, CostKnown: true, Reason: "stable_usage_log_mismatch", LocalLogs: 2},
		{ChannelID: 11, GroupKey: "shared", ChannelIDs: "[11,12]", Period: "2026-12-26", SampledAt: 30, FromSampledAt: 20, Cost: 0, CostKnown: false, Reason: "legacy_group_migration", LocalLogs: 1},
	}).Error)

	page, err := GetCostMargin(context.Background(), 10, 30, 0)
	require.NoError(t, err)
	require.Len(t, page.UnallocatedCosts, 1)
	assert.Equal(t, "Shared channel A, Shared channel B", page.UnallocatedCosts[0].ChannelName)
	assert.Equal(t, []int{11, 12}, page.UnallocatedCosts[0].ChannelIDs)
	require.NotNil(t, page.UnallocatedCosts[0].Amount)
	assert.InDelta(t, 0.4, *page.UnallocatedCosts[0].Amount, 1e-12)

	page, err = GetCostMargin(context.Background(), 10, 31, 0)
	require.NoError(t, err)
	require.Len(t, page.UnallocatedCosts, 2)
	assert.Nil(t, page.UnallocatedCosts[1].Amount, "a migration baseline has no attributable amount")
}

func TestCostMarginRetentionPreservesFIFOAndCommission(t *testing.T) {
	db := openCostMarginTestDB(t)
	ctx := context.Background()
	require.NoError(t, db.Create(&User{Id: 1, Username: "payer", InviterId: 2}).Error)
	require.NoError(t, db.Create(&[]TopUp{
		{Id: 11, UserId: 1, TradeNo: "order-a", CompleteTime: 10, Status: common.TopUpStatusSuccess, CreditedQuota: 100},
		{Id: 12, UserId: 1, TradeNo: "order-b", CompleteTime: 20, Status: common.TopUpStatusSuccess, CreditedQuota: 100},
	}).Error)
	require.NoError(t, db.Create(&[]AffiliateCommissionRecord{
		{UserId: 1, TopUpId: 11, TradeNo: "order-a", CommissionQuota: 10, CommissionKind: "first", CommissionPercentageSnapshot: 10},
		{UserId: 1, TopUpId: 12, TradeNo: "order-b", CommissionQuota: 4, CommissionKind: "repeat", CommissionPercentageSnapshot: 4},
	}).Error)
	now := time.Now().Unix()
	require.NoError(t, db.Create(&[]Log{
		{Id: 1, UserId: 1, Type: LogTypeConsume, CreatedAt: 5, Quota: 100},
		{Id: 2, UserId: 1, Type: LogTypeConsume, CreatedAt: 12, Quota: 100},
		{Id: 3, UserId: 1, Type: LogTypeConsume, CreatedAt: 22, Quota: 20, Other: `{"billing_source":"subscription"}`},
		{Id: 4, UserId: 1, Type: LogTypeConsume, CreatedAt: 23, Quota: 20, Other: `{"admin_info":{"channel_test":true}}`},
		{Id: 5, UserId: 1, Type: LogTypeConsume, CreatedAt: now, Quota: 50},
	}).Error)
	before, err := GetCostMargin(ctx, now-1, now+1, 0)
	require.NoError(t, err)
	require.Len(t, before.Items, 1)
	require.Len(t, before.Items[0].Portions, 1)
	assert.Equal(t, "topup-12", before.Items[0].Portions[0].Batch)
	require.NotNil(t, before.Items[0].Commission)
	assert.InDelta(t, 2/common.QuotaPerUnit, *before.Items[0].Commission, 1e-12)

	// Single-row deletion and normal batched cleanup share the same accounting.
	require.NoError(t, db.Delete(&Log{}, 2).Error)
	for _, n := range []int64{2, 1, 0} {
		removed, err := DeleteOldLogBatch(ctx, 100, 2)
		require.NoError(t, err)
		assert.Equal(t, n, removed)
		after, err := GetCostMargin(ctx, now-1, now+1, 0)
		require.NoError(t, err)
		assert.Equal(t, before.Items, after.Items)
	}
	var retained int64
	require.NoError(t, db.Model(&CostMarginWalletDebit{}).Count(&retained).Error)
	assert.EqualValues(t, 2, retained, "subscriptions and channel tests never debit a wallet")
}

func TestCostMarginRetentionFailsClosedIfArchiveUnavailable(t *testing.T) {
	db := openCostMarginTestDB(t)
	require.NoError(t, db.Create(&Log{Id: 1, UserId: 1, Type: LogTypeConsume, CreatedAt: 10, Quota: 120}).Error)
	require.NoError(t, db.Migrator().DropTable(&CostMarginWalletDebit{}))
	removed, err := DeleteOldLogBatch(context.Background(), 20, 50)
	require.Error(t, err)
	assert.Zero(t, removed)
	var remaining int64
	require.NoError(t, db.Model(&Log{}).Count(&remaining).Error)
	assert.EqualValues(t, 1, remaining)
}

func TestCostMarginSeparateLogDBKeepsDebitsIsolatedByUser(t *testing.T) {
	db := openCostMarginTestDB(t)
	ctx := context.Background()
	logDB, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	conn, err := logDB.DB()
	require.NoError(t, err)
	conn.SetMaxOpenConns(1)
	t.Cleanup(func() { assert.NoError(t, conn.Close()) })
	LOG_DB = logDB
	require.NoError(t, migrateLOGDB())
	require.NoError(t, db.Create(&[]User{
		{Id: 1, Username: "one", AffCode: "code-one"},
		{Id: 2, Username: "two", AffCode: "code-two"},
	}).Error)
	require.NoError(t, db.Create(&[]TopUp{
		{Id: 11, UserId: 1, TradeNo: "a", Status: common.TopUpStatusSuccess, CompleteTime: 1, CreditedQuota: 100},
		{Id: 12, UserId: 2, TradeNo: "b", Status: common.TopUpStatusSuccess, CompleteTime: 1, CreditedQuota: 100},
	}).Error)
	require.NoError(t, logDB.Create(&[]Log{
		{Id: 1, UserId: 1, Type: LogTypeConsume, CreatedAt: 5, Quota: 40},
		{Id: 2, UserId: 1, Type: LogTypeConsume, CreatedAt: 10, Quota: 10},
		{Id: 3, UserId: 2, Type: LogTypeConsume, CreatedAt: 10, Quota: 10},
	}).Error)
	removed, err := DeleteOldLogBatch(ctx, 9, 10)
	require.NoError(t, err)
	require.EqualValues(t, 1, removed)
	report, err := GetCostMargin(ctx, 9, 11, 0)
	require.NoError(t, err)
	require.Len(t, report.Items, 2)
	for _, item := range report.Items {
		require.Len(t, item.Portions, 1)
		expected := map[int]float64{1: 50, 2: 90}
		assert.InDelta(t, expected[item.UserID]/common.QuotaPerUnit, item.Portions[0].Remaining, 1e-12)
	}
}
