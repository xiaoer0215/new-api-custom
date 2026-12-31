package model

import (
	"context"
	"math"
	"path/filepath"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestDispatchBillGuardRequiresKnownCommissionAndSeparateHolds(t *testing.T) {
	const now = int64(2000)
	log := Log{Quota: int(common.QuotaPerUnit), CreatedAt: now, Other: `{"admin_info":{"upstream_cost_usd":0.86}}`}
	limit := operation_setting.DispatchLimit{PriceBasis: "margin", PriceBlock: true, AutoResume: true, MinMargin: 10}
	state := DispatchPriceState{ChannelID: 10, Basis: "margin"}
	var totals dispatchBillTotals
	totals.add(&log, "margin", costMarginAllocation{})
	totals.apply(&state, limit, now)
	assert.Nil(t, state.Margin)
	assert.False(t, state.Blocked)
	totals.add(&log, "margin", costMarginAllocation{commission: .05, commissionKnown: true})
	totals.apply(&state, limit, now)
	require.NotNil(t, state.Margin)
	assert.InDelta(t, 9., *state.Margin, .00001)
	assert.True(t, state.Blocked)
	assert.True(t, state.reading(10, limit, true, now+700).Blocked)
	assert.False(t, state.reading(10, operation_setting.DispatchLimit{PriceBlock: true, MaxRate: .1}, true, now).Blocked)
	totals = dispatchBillTotals{}
	log.Other = `{"admin_info":{"upstream_cost_usd":0.8}}`
	totals.add(&log, "margin", costMarginAllocation{commission: .05, commissionKnown: true})
	totals.apply(&state, limit, now)
	assert.False(t, state.Blocked)
	limit.PriceBasis = "sale"
	state = DispatchPriceState{ChannelID: 10, Basis: "sale"}
	log.Other = `{"admin_info":{"upstream_cost_usd":1.1}}`
	totals = dispatchBillTotals{}
	totals.add(&log, "sale", costMarginAllocation{})
	totals.apply(&state, limit, now)
	assert.True(t, state.Blocked)
	limit.PriceBlock = false
	reading := state.reading(10, limit, true, now)
	assert.True(t, reading.Alert)
	assert.False(t, reading.Blocked)
}

func TestDispatchPriceProtectionLifecycle(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "protection.db")), &gorm.Config{})
	require.NoError(t, err)
	conn, err := db.DB()
	require.NoError(t, err)
	oldDB := DB
	oldPolicy, err := common.Marshal(operation_setting.GetDispatchPolicy())
	require.NoError(t, err)
	oldRows := dispatchPrices.byChannel
	dispatchPrices.byChannel = make(map[int]DispatchPriceState)
	DB = db
	t.Cleanup(func() {
		DB = oldDB
		dispatchPrices.byChannel = oldRows
		assert.NoError(t, operation_setting.LoadDispatchPolicy(string(oldPolicy)))
		assert.NoError(t, conn.Close())
	})
	ctx := context.Background()
	require.NoError(t, db.AutoMigrate(&Channel{}, &DispatchPriceState{}))
	base := "https://provider.invalid/v1"
	channel := Channel{Id: 81, Name: "fixture", Type: constant.ChannelTypeSub2API, BaseURL: &base, Key: "fake-credential"}
	require.NoError(t, db.Create(&channel).Error)
	p := operation_setting.DefaultDispatchPolicy()
	p.Enabled, p.PriceEnabled = true, true
	rule := operation_setting.DispatchLimit{MaxRate: .085}
	setRule := func() {
		t.Helper()
		p.Channels["81"] = rule
		raw, err := common.Marshal(p)
		require.NoError(t, err)
		require.NoError(t, operation_setting.LoadDispatchPolicy(string(raw)))
		require.NoError(t, RefreshDispatchPrices(ctx, &p))
	}
	setRule()
	initial := DispatchPriceSnapshot(&p)
	require.Len(t, initial, 1)
	assert.Nil(t, initial[0].Rate)
	assert.Equal(t, "unknown", initial[0].Status)
	high, low, invalid := .12, .065, math.NaN()
	require.Error(t, RecordDispatchPrice(ctx, &channel, &invalid, "current", 0))
	require.NoError(t, RecordDispatchPrice(ctx, &channel, &high, "current", 0))
	assert.True(t, DispatchPriceSnapshot(&p)[0].Alert)
	assert.False(t, DispatchPriceBlocked(&p, 81), "notify only")
	rule.PriceBlock = true
	setRule()
	require.True(t, DispatchPriceBlocked(&p, 81))
	assert.False(t, DispatchPriceDue(&channel, time.Now().Unix()))
	require.NoError(t, RecordDispatchPrice(ctx, &channel, nil, "unavailable", 15*time.Minute))
	require.True(t, DispatchPriceBlocked(&p, 81), "query failure must not release the hold")
	assert.False(t, DispatchPriceDue(&channel, time.Now().Add(10*time.Minute).Unix()))
	require.NoError(t, RecordDispatchPrice(ctx, &channel, &low, "current", 0))
	assert.True(t, DispatchPriceBlocked(&p, 81), "manual recovery mode")
	assert.False(t, DispatchPriceSnapshot(&p)[0].Alert)
	dispatchPrices.byChannel = nil
	require.NoError(t, RefreshDispatchPrices(ctx, &p))
	require.True(t, DispatchPriceBlocked(&p, 81), "hold must survive restart")
	rule.PriceBlock = false
	setRule()
	rule.PriceBlock = true
	setRule()
	assert.False(t, DispatchPriceBlocked(&p, 81), "disabling the rule must clear manual recovery latch")
	rule.AutoResume = true
	setRule()
	require.NoError(t, RecordDispatchPrice(ctx, &channel, &high, "current", 0))
	require.True(t, DispatchPriceBlocked(&p, 81))
	require.NoError(t, RecordDispatchPrice(ctx, &channel, nil, "unknown", 0))
	require.True(t, DispatchPriceBlocked(&p, 81))
	require.NoError(t, db.Model(&channel).Update("priority", -1).Error)
	require.NoError(t, RecordDispatchPrice(ctx, &channel, &rule.MaxRate, "current", 0))
	assert.False(t, DispatchPriceBlocked(&p, 81), "threshold is inclusive")
	var stored Channel
	require.NoError(t, db.First(&stored, channel.Id).Error)
	assert.Equal(t, int64(-1), stored.GetPriority(), "price recovery cannot clear manual holds")
	require.NoError(t, RecordDispatchPrice(ctx, &channel, &high, "current", 0))
	require.True(t, DispatchPriceBlocked(&p, 81))
	require.NoError(t, db.Model(&Channel{}).Where("id = ?", 81).Update("key", "new-fixture").Error)
	require.Error(t, RecordDispatchPrice(ctx, &channel, &low, "current", 0), "in-flight old key")
	require.NoError(t, RefreshDispatchPrices(ctx, &p))
	assert.False(t, DispatchPriceBlocked(&p, 81))
	assert.Nil(t, DispatchPriceSnapshot(&p)[0].Rate)
}

func TestDispatchPriceStaleCannotTriggerOrRelease(t *testing.T) {
	rate := .12
	s := DispatchPriceState{ChannelID: 1, Rate: &rate, SampledAt: 100, Status: "current"}
	rule := operation_setting.DispatchLimit{MaxRate: .085, PriceBlock: true, AutoResume: true}
	old := s.reading(1, rule, true, 5000)
	assert.Equal(t, "stale", old.Status)
	assert.False(t, old.Blocked)
	assert.False(t, old.Alert)
	s.Blocked = true
	rate = .065
	assert.True(t, s.reading(1, rule, true, 5000).Blocked)
	assert.False(t, s.reading(1, rule, false, 5000).Blocked)
}
