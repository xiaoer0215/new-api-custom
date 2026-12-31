package model

import (
	"context"
	"math"
	"slices"
	"strconv"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"gorm.io/gorm/clause"
)

// Only posted charges with attributable bills are evidence for a sale or
// margin guard. A multiplier is not a USD amount. Never compare the two.
type dispatchBillTotals struct {
	calls            int
	last             int64
	revenue, expense float64
}

func (t *dispatchBillTotals) add(log *Log, basis string, allocation costMarginAllocation) {
	if log.Quota <= 0 || common.QuotaPerUnit <= 0 || isMarginChannelTest(log) {
		return
	}
	cost, source := ResolveMarginUpstreamCost(log, nil)
	if cost == nil || (source != "bill" && source != "delta") {
		return
	}
	expense := *cost
	if basis == "margin" {
		if !allocation.commissionKnown {
			return
		}
		expense += allocation.commission
	}
	t.revenue += float64(log.Quota) / common.QuotaPerUnit
	t.expense += expense
	t.last = max(t.last, log.CreatedAt)
	t.calls++
}

func (t dispatchBillTotals) apply(state *DispatchPriceState, limit operation_setting.DispatchLimit, now int64) {
	state.CheckedAt, state.NextCheck = now, now+120
	if t.calls > 0 && t.revenue > 0 {
		margin := (t.revenue - t.expense) * 100 / t.revenue
		if !math.IsNaN(margin) && !math.IsInf(margin, 0) {
			state.Margin, state.Calls, state.SampledAt, state.Status = &margin, t.calls, t.last, "current"
		}
	}
	state.Blocked = state.reading(state.ChannelID, limit, true, now).Blocked
}

// SampleDispatchBillGuards runs on the master outside request handling. Limit
// each scan to recent calls. Missing evidence cannot release a previous hold.
func SampleDispatchBillGuards(ctx context.Context, p *operation_setting.DispatchPolicy) error {
	if p == nil || !p.Enabled || !p.PriceEnabled {
		return nil
	}
	now := time.Now().Unix()
	var ids []int
	dispatchPrices.RLock()
	for raw, limit := range p.Channels {
		if limit.PriceBasis == "" {
			continue
		}
		id, _ := strconv.Atoi(raw)
		if dispatchPrices.byChannel[id].NextCheck <= now {
			ids = append(ids, id)
		}
	}
	dispatchPrices.RUnlock()
	slices.Sort(ids)
	for group := range slices.Chunk(ids, 500) {
		var channels []Channel
		if err := DB.WithContext(ctx).Where("id IN ? AND status = ?", group, common.ChannelStatusEnabled).Find(&channels).Error; err != nil {
			return err
		}
		states := make(map[int]DispatchPriceState)
		dispatchPrices.RLock()
		for i := range channels {
			ch := &channels[i]
			states[ch.Id] = dispatchPrices.byChannel[ch.Id]
		}
		dispatchPrices.RUnlock()
		var eligible []int
		for i := range channels {
			ch := &channels[i]
			state := states[ch.Id]
			basis := p.Channels[strconv.Itoa(ch.Id)].PriceBasis
			source := dispatchBillSource(ch)
			if state.Source != source || state.Basis != basis || state.BasisSince <= 0 {
				// Key or policy changes start a fresh measurement interval.
				states[ch.Id] = DispatchPriceState{ChannelID: ch.Id, Source: source, Basis: basis, BasisSince: now + 1, Status: "unknown"}
			} else {
				eligible = append(eligible, ch.Id)
			}
		}
		var logs, needCommission []Log
		if len(eligible) > 0 {
			if err := LOG_DB.WithContext(ctx).Where("channel_id IN ? AND type = ? AND created_at >= ? AND created_at <= ?", eligible, LogTypeConsume, now-dispatchPriceFreshSeconds, now).Order("id desc").Limit(500).Find(&logs).Error; err != nil {
				return err
			}
		}
		var candidates []Log
		for i := range logs {
			log := &logs[i]
			state := states[log.ChannelId]
			if log.CreatedAt < state.BasisSince || !p.Applies(log.Group) || isMarginChannelTest(log) || log.Quota <= 0 {
				continue
			}
			candidates = append(candidates, *log)
			if state.Basis == "margin" {
				needCommission = append(needCommission, *log)
			}
		}
		allocations, err := marginAllocations(ctx, needCommission)
		if err != nil {
			return err
		}
		totals := make(map[int]dispatchBillTotals)
		for i := range candidates {
			log := &candidates[i]
			entry := totals[log.ChannelId]
			entry.add(log, states[log.ChannelId].Basis, allocations[log.Id])
			totals[log.ChannelId] = entry
		}
		dispatchPriceWriter.Lock()
		err = saveDispatchBillReadings(ctx, p, states, totals, now)
		dispatchPriceWriter.Unlock()
		if err != nil {
			return err
		}
	}
	return nil
}

func saveDispatchBillReadings(ctx context.Context, p *operation_setting.DispatchPolicy, states map[int]DispatchPriceState, totals map[int]dispatchBillTotals, now int64) error {
	if p != operation_setting.GetDispatchPolicy() {
		return nil
	}
	var rows []DispatchPriceState
	for id, state := range states {
		totals[id].apply(&state, p.Channels[strconv.Itoa(id)], now)
		rows = append(rows, state)
	}
	if len(rows) == 0 {
		return nil
	}
	err := DB.WithContext(ctx).Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "channel_id"}}, UpdateAll: true}).CreateInBatches(&rows, 50).Error
	if err != nil {
		return err
	}
	dispatchPrices.Lock()
	defer dispatchPrices.Unlock()
	for _, s := range rows {
		dispatchPrices.byChannel[s.ChannelID] = s
	}
	return nil
}
