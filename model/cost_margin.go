package model

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"slices"
	"sort"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
)

// CostMarginPage is the read-only response consumed by the cost and margin
// report. Amounts are expressed in USD and rates are percentages.
type CostMarginPage struct {
	Items            []CostMarginItem        `json:"items"`
	Earliest         int64                   `json:"earliest"`
	HasMore          bool                    `json:"has_more"`
	NextID           int                     `json:"next_id"`
	UnallocatedCosts []CostMarginUnallocated `json:"unallocated_costs,omitempty"`
}

const costMarginPageSize = 200

type CostMarginItem struct {
	ID          int                  `json:"id"`
	CreatedAt   int64                `json:"created_at"`
	UserID      int                  `json:"user_id"`
	ChannelID   int                  `json:"channel_id"`
	ChannelName string               `json:"channel_name"`
	Model       string               `json:"model"`
	Group       string               `json:"group"`
	Price       float64              `json:"price"`
	Cost        *float64             `json:"cost"`
	Source      string               `json:"source"`
	Commission  *float64             `json:"commission"`
	CostBatch   *CostMarginCostBatch `json:"cost_batch,omitempty"`
	Portions    []CostMarginPortion  `json:"portions"`
	CostReason  string               `json:"cost_reason,omitempty"`
	SampledAt   int64                `json:"cost_sampled_at,omitempty"`
	RequestID   string               `json:"request_id,omitempty"`
	Input       int                  `json:"prompt_tokens"`
	Output      int                  `json:"completion_tokens"`
	Response    string               `json:"response_status,omitempty"`
	Attempts    []int                `json:"attempt_channels,omitempty"`
	Events      []CostMarginEvent    `json:"request_events,omitempty"`
}

type CostMarginCostBatch struct {
	ID           int     `json:"id"`
	FirstID      int     `json:"first_id"`
	LastID       int     `json:"last_id"`
	Calls        int     `json:"calls"`
	Cost         float64 `json:"cost"`
	CrossChannel bool    `json:"cross_channel"`
}

// CostMarginUnallocated records an upstream cumulative-cost interval that
// could not be attributed to one consume log. It is deliberately separate
// from CostMarginItem.Cost so it cannot inflate a per-call margin.
type CostMarginUnallocated struct {
	ChannelID     int      `json:"channel_id"`
	ChannelIDs    []int    `json:"channel_ids,omitempty"`
	ChannelName   string   `json:"channel_name"`
	FromSampledAt int64    `json:"from_sampled_at"`
	ToSampledAt   int64    `json:"to_sampled_at"`
	Amount        *float64 `json:"amount"`
	Reason        string   `json:"reason"`
	Calls         int      `json:"calls"`
}

type CostMarginPortion struct {
	Batch      string  `json:"batch"`
	Kind       string  `json:"kind"`
	Rate       float64 `json:"rate"`
	Amount     float64 `json:"amount"`
	Commission float64 `json:"commission"`
	Credit     float64 `json:"credit"`
	Remaining  float64 `json:"remaining"`
}

type costMarginBatch struct {
	id              int
	createdAt       int64
	quota           int64
	remaining       int64
	commission      int64
	commissionKnown bool
	kind            string
	rate            float64
}

type costMarginPayer struct {
	found     bool
	id        int
	inviterID int
	unboundAt int64
}

func (payer costMarginPayer) knowsNoCommissionAt(createdAt int64) bool {
	if !payer.found {
		return false
	}
	if payer.unboundAt > 0 {
		return createdAt > payer.unboundAt
	}
	return payer.inviterID <= 0 || payer.inviterID == payer.id
}

type marginBillingFlags struct {
	ChannelTest   bool   `json:"channel_test"`
	BillingSource string `json:"billing_source"`
	Admin         struct {
		ChannelTest bool `json:"channel_test"`
	} `json:"admin_info"`
}

func marginLogFlags(other string) marginBillingFlags {
	var flags marginBillingFlags
	if other != "" {
		if err := common.UnmarshalJsonStr(other, &flags); err != nil {
			return marginBillingFlags{}
		}
	}
	return flags
}

func isMarginChannelTest(log *Log) bool {
	flags := marginLogFlags(log.Other)
	return flags.ChannelTest || flags.Admin.ChannelTest
}

func marginTopUpQuota(order *TopUp) int64 {
	if order == nil || order.Status != common.TopUpStatusSuccess || order.PaymentMethod == PaymentMethodBalance || order.PaymentProvider == PaymentProviderBalance {
		return 0
	}
	quota := order.CreditedQuota
	if quota <= 0 {
		quota = order.GetQuotaToAdd()
	}
	quota -= order.RefundedQuota
	if quota <= 0 {
		return 0
	}
	return int64(quota)
}

func loadMarginFunding(ctx context.Context, userIDs []int, before int64) (map[int][]costMarginBatch, map[int]costMarginPayer, error) {
	db := DB.WithContext(ctx)
	var users []User
	if err := db.Select("id", "inviter_id", "affiliate_unbound_at").Where("id IN ?", userIDs).Find(&users).Error; err != nil {
		return nil, nil, err
	}
	payers := make(map[int]costMarginPayer, len(users))
	for _, user := range users {
		payers[user.Id] = costMarginPayer{found: true, id: user.Id, inviterID: user.InviterId, unboundAt: user.AffiliateUnboundAt}
	}
	var orders []TopUp
	query := db.Select("id", "user_id", "status", "complete_time", "create_time", "credited_quota", "refunded_quota",
		"payment_method", "payment_provider", "amount", "credit_amount", "gift_amount", "money").
		Where("user_id IN ? AND status = ?", userIDs, common.TopUpStatusSuccess).
		Where("(payment_method IS NULL OR payment_method <> ?) AND (payment_provider IS NULL OR payment_provider <> ?)", PaymentMethodBalance, PaymentProviderBalance)
	if err := query.Find(&orders).Error; err != nil {
		return nil, nil, err
	}
	// Commission lookups must not scale with the number of orders. Keep IN
	// lists bounded across SQLite, MySQL, and PostgreSQL.
	commissions := make(map[int]AffiliateCommissionRecord)
	for chunk := range slices.Chunk(orders, 500) {
		orderIDs := make([]int, 0, len(chunk))
		for _, order := range chunk {
			orderIDs = append(orderIDs, order.Id)
		}
		var rows []AffiliateCommissionRecord
		if err := db.Select("top_up_id", "commission_quota", "reversed_quota", "commission_kind", "commission_percentage_snapshot").
			Where("top_up_id IN ?", orderIDs).Order("id asc").Find(&rows).Error; err != nil {
			return nil, nil, err
		}
		for _, row := range rows {
			if _, exists := commissions[row.TopUpId]; !exists {
				commissions[row.TopUpId] = row
			}
		}
	}
	result := make(map[int][]costMarginBatch, len(userIDs))
	for _, order := range orders {
		createdAt := order.CompleteTime
		if createdAt <= 0 {
			createdAt = order.CreateTime
		}
		if createdAt > before {
			continue
		}
		quota := marginTopUpQuota(&order)
		if quota <= 0 {
			continue
		}
		batch := costMarginBatch{
			id: order.Id, createdAt: createdAt, quota: quota, remaining: quota,
			commissionKnown: payers[order.UserId].knowsNoCommissionAt(createdAt), kind: "direct",
		}
		if commission, ok := commissions[order.Id]; ok {
			batch.commissionKnown = true
			batch.commission = max(0, int64(commission.CommissionQuota)-int64(commission.ReversedQuota))
			if commission.CommissionKind == "first" || commission.CommissionKind == "repeat" {
				batch.kind = commission.CommissionKind
			}
			batch.rate = commission.CommissionPercentageSnapshot
		}
		result[order.UserId] = append(result[order.UserId], batch)
	}
	for _, batches := range result {
		sort.Slice(batches, func(i, j int) bool {
			if batches[i].createdAt == batches[j].createdAt {
				return batches[i].id < batches[j].id
			}
			return batches[i].createdAt < batches[j].createdAt
		})
	}
	return result, payers, nil
}

func marginUsesWallet(other string) bool {
	flags := marginLogFlags(other)
	return !flags.ChannelTest && !flags.Admin.ChannelTest && flags.BillingSource != "subscription"
}

func allocateMarginQuota(batches []costMarginBatch, quota int64, unit float64, before int64, knowsNoCommission bool) ([]CostMarginPortion, float64, bool) {
	if quota <= 0 || unit <= 0 {
		return nil, 0, false
	}
	portions := make([]CostMarginPortion, 0)
	remaining := quota
	commission := float64(0)
	commissionKnown := true
	for i := range batches {
		if remaining <= 0 {
			break
		}
		if batches[i].remaining <= 0 {
			continue
		}
		if batches[i].createdAt > before {
			continue
		}
		used := batches[i].remaining
		if used > remaining {
			used = remaining
		}
		batches[i].remaining -= used
		remaining -= used
		amount := float64(used) / unit
		comm := float64(0)
		if batches[i].commission > 0 && batches[i].quota > 0 {
			comm = amount * float64(batches[i].commission) / float64(batches[i].quota)
		}
		if !batches[i].commissionKnown {
			commissionKnown = false
		}
		commission += comm
		portions = append(portions, CostMarginPortion{
			Batch:      "topup-" + formatMarginBatchID(batches[i].id),
			Kind:       batches[i].kind,
			Rate:       batches[i].rate,
			Amount:     amount,
			Commission: comm,
			Credit:     float64(used) / unit,
			Remaining:  float64(batches[i].remaining) / unit,
		})
	}
	if remaining > 0 && !knowsNoCommission {
		commissionKnown = false
	}
	return portions, commission, commissionKnown
}

func formatMarginBatchID(id int) string {
	// IDs are safe internal batch references. Keep the identifier opaque and
	// avoid exposing payment trade numbers or other account information.
	return fmt.Sprintf("%d", id)
}

func marginAllocations(ctx context.Context, batchLogs []Log) (map[int]costMarginAllocation, error) {
	// Replay wallet events once per user. Retain only the requested page's
	// portions and skip already exhausted batches for subsequent events.
	userIDs := make([]int, 0, len(batchLogs))
	selected := make(map[int]struct{}, len(batchLogs))
	through := make(map[int]int64)
	for _, entry := range batchLogs {
		if _, exists := through[entry.UserId]; !exists {
			userIDs = append(userIDs, entry.UserId)
		}
		through[entry.UserId] = max(through[entry.UserId], entry.CreatedAt)
		selected[entry.Id] = struct{}{}
	}
	allocations := make(map[int]costMarginAllocation, len(batchLogs))
	for chunk := range slices.Chunk(userIDs, 500) {
		var maxAt int64
		for _, id := range chunk {
			maxAt = max(maxAt, through[id])
		}
		funding, payers, err := loadMarginFunding(ctx, chunk, maxAt)
		if err != nil {
			return nil, err
		}
		histories, err := marginWalletHistory(ctx, chunk, maxAt)
		if err != nil {
			return nil, err
		}
		for userID, history := range histories {
			batches, payer := funding[userID], payers[userID]
			for _, debit := range history {
				if debit.CreatedAt > through[userID] {
					break
				}
				for len(batches) > 0 && batches[0].remaining == 0 {
					batches = batches[1:]
				}
				if _, include := selected[debit.LogID]; !include {
					// Earlier spending only affects the FIFO cursor. Avoid
					// formatting or allocating history that won't be returned.
					left := debit.Quota
					for len(batches) > 0 && left > 0 && batches[0].createdAt <= debit.CreatedAt {
						used := min(left, batches[0].remaining)
						left -= used
						batches[0].remaining -= used
						if batches[0].remaining == 0 {
							batches = batches[1:]
						}
					}
					continue
				}
				parts, commission, known := allocateMarginQuota(batches, debit.Quota, common.QuotaPerUnit, debit.CreatedAt, payer.knowsNoCommissionAt(debit.CreatedAt))
				allocations[debit.LogID] = costMarginAllocation{parts, commission, known}
			}
		}
	}
	return allocations, nil
}

// GetCostMargin returns consume logs in [start,end), newest first. Pagination
// uses an immutable log ID cursor and does not alter FIFO allocation state.
func GetCostMargin(ctx context.Context, start, end int64, beforeID int) (*CostMarginPage, error) {
	if LOG_DB == nil || DB == nil {
		return nil, errors.New("database is not initialized")
	}
	if end <= start {
		return &CostMarginPage{Items: []CostMarginItem{}}, nil
	}
	query := LOG_DB.WithContext(ctx).Where("type = ? AND created_at >= ? AND created_at < ?", LogTypeConsume, start, end)
	if beforeID > 0 {
		query = query.Where("id < ?", beforeID)
	}
	var logs []Log
	if err := query.Order("id desc").Limit(costMarginPageSize + 1).Find(&logs).Error; err != nil {
		return nil, err
	}
	page := &CostMarginPage{Items: make([]CostMarginItem, 0, min(len(logs), costMarginPageSize))}
	if beforeID == 0 {
		var intervals []OpenAIUsageUnallocatedInterval
		if err := DB.WithContext(ctx).
			Where("to_sampled_at >= ? AND to_sampled_at < ?", start, end).
			Order("to_sampled_at asc, id asc").Find(&intervals).Error; err != nil {
			return nil, err
		}
		unallocated := make([]CostMarginUnallocated, 0, len(intervals))
		channelIDs := make(map[int]struct{}, len(intervals))
		for _, interval := range intervals {
			if interval.ChannelID > 0 {
				channelIDs[interval.ChannelID] = struct{}{}
			}
			unallocated = append(unallocated, CostMarginUnallocated{
				ChannelID: interval.ChannelID, ChannelIDs: []int{interval.ChannelID},
				FromSampledAt: interval.FromSampledAt, ToSampledAt: interval.ToSampledAt,
				Amount: interval.Amount, Reason: interval.Reason, Calls: interval.Calls,
			})
		}
		var sub2Intervals []Sub2APIUsageUnallocatedInterval
		if err := DB.WithContext(ctx).
			Where("sampled_at >= ? AND sampled_at < ?", start, end).
			Order("sampled_at asc, id asc").Find(&sub2Intervals).Error; err != nil {
			return nil, err
		}
		for _, interval := range sub2Intervals {
			var ids []int
			if interval.ChannelIDs != "" {
				if err := common.UnmarshalJsonStr(interval.ChannelIDs, &ids); err != nil {
					return nil, err
				}
			}
			if len(ids) == 0 {
				ids = []int{interval.ChannelID}
			}
			for _, id := range ids {
				if id > 0 {
					channelIDs[id] = struct{}{}
				}
			}
			amount := interval.Cost
			var knownAmount *float64
			if interval.CostKnown {
				knownAmount = &amount
			}
			unallocated = append(unallocated, CostMarginUnallocated{
				ChannelID: interval.ChannelID, ChannelIDs: ids,
				FromSampledAt: interval.FromSampledAt, ToSampledAt: interval.SampledAt,
				Amount: knownAmount, Reason: interval.Reason, Calls: interval.LocalLogs,
			})
		}
		channelNames := make(map[int]string, len(channelIDs))
		allChannelIDs := make([]int, 0, len(channelIDs))
		for id := range channelIDs {
			allChannelIDs = append(allChannelIDs, id)
		}
		for ids := range slices.Chunk(allChannelIDs, 500) {
			var channels []Channel
			if err := DB.WithContext(ctx).Select("id", "name").Where("id IN ?", ids).Find(&channels).Error; err != nil {
				return nil, err
			}
			for _, channel := range channels {
				channelNames[channel.Id] = channel.Name
			}
		}
		for i := range unallocated {
			if len(unallocated[i].ChannelIDs) > 1 {
				names := make([]string, 0, len(unallocated[i].ChannelIDs))
				for _, id := range unallocated[i].ChannelIDs {
					if name := channelNames[id]; name != "" {
						names = append(names, name)
					}
				}
				unallocated[i].ChannelName = strings.Join(names, ", ")
			} else {
				unallocated[i].ChannelName = channelNames[unallocated[i].ChannelID]
			}
		}
		sort.SliceStable(unallocated, func(i, j int) bool {
			if unallocated[i].ToSampledAt != unallocated[j].ToSampledAt {
				return unallocated[i].ToSampledAt < unallocated[j].ToSampledAt
			}
			return unallocated[i].ChannelID < unallocated[j].ChannelID
		})
		page.UnallocatedCosts = unallocated
	}
	if len(logs) > costMarginPageSize {
		page.HasMore = true
		logs = logs[:costMarginPageSize]
		page.NextID = logs[len(logs)-1].Id
	}
	var earliest sql.NullInt64
	if err := LOG_DB.WithContext(ctx).Model(&Log{}).Select("MIN(created_at)").Scan(&earliest).Error; err != nil {
		return nil, err
	}
	if earliest.Valid {
		page.Earliest = earliest.Int64
	}
	if len(logs) == 0 {
		return page, nil
	}

	channels := make(map[int]*Channel)
	ids := make([]int, 0)
	for _, log := range logs {
		if log.ChannelId > 0 {
			ids = append(ids, log.ChannelId)
		}
	}
	if len(ids) > 0 {
		var rows []Channel
		if err := DB.WithContext(ctx).Select("id", "name").Where("id IN ?", ids).Find(&rows).Error; err != nil {
			return nil, err
		}
		for i := range rows {
			channels[rows[i].Id] = &rows[i]
		}
	}
	batchLogs := make([]Log, 0, len(logs))
	for i := range logs {
		if !isMarginChannelTest(&logs[i]) {
			batchLogs = append(batchLogs, logs[i])
		}
	}
	costBatches, err := FindSub2APIUsageCostBatchesForLogs(ctx, batchLogs)
	if err != nil {
		return nil, err
	}
	events, err := marginRequestEvents(ctx, batchLogs)
	if err != nil {
		return nil, err
	}

	allocations, err := marginAllocations(ctx, batchLogs)
	if err != nil {
		return nil, err
	}
	for _, log := range batchLogs {
		channel := channels[log.ChannelId]
		cost, source := ResolveMarginUpstreamCost(&log, channel)
		if source == "" {
			source = "unknown"
		}
		if source != "bill" && source != "delta" && source != "estimate" && source != "unknown" {
			source = "unknown"
			cost = nil
		}
		price := float64(0)
		if common.QuotaPerUnit > 0 {
			price = float64(log.Quota) / common.QuotaPerUnit
		}
		item := CostMarginItem{ID: log.Id, CreatedAt: log.CreatedAt, UserID: log.UserId, ChannelID: log.ChannelId, Model: log.ModelName, Group: log.Group, Price: price, Cost: cost, Source: source, Portions: []CostMarginPortion{}}
		if channel != nil {
			item.ChannelName = channel.Name
		}
		details := marginResponseInfo(log.Other)
		item.RequestID, item.Input, item.Output = log.RequestId, log.PromptTokens, log.CompletionTokens
		item.Response = details.status()
		if len(details.Admin.Channels) > 1 {
			for _, raw := range details.Admin.Channels {
				if id, err := strconv.Atoi(raw); err == nil && id > 0 {
					item.Attempts = append(item.Attempts, id)
				}
			}
		}
		if log.RequestId != "" {
			item.Events = events[marginRequestKey{log.UserId, log.RequestId}]
		}
		if cost != nil {
			item.SampledAt = details.Admin.SampledAt
		}
		if batch, ok := costBatches[log.Id]; ok && cost == nil {
			item.SampledAt = batch.SampledAt
			if batch.ContainsTest {
				item.CostReason = "channel_test"
			} else {
				item.CostBatch = &CostMarginCostBatch{
					ID:           batch.ID,
					FirstID:      batch.FirstLogID,
					LastID:       batch.LastLogID,
					Calls:        batch.Calls,
					Cost:         batch.Cost,
					CrossChannel: batch.CrossChannel,
				}
			}
		}
		allocation, ok := allocations[log.Id]
		if ok {
			item.Portions = allocation.portions
			if allocation.commissionKnown {
				item.Commission = &allocation.commission
			}
		}
		page.Items = append(page.Items, item)
	}
	if err := attachMarginIntervalReasons(ctx, page.Items); err != nil {
		return nil, err
	}
	return page, nil
}
