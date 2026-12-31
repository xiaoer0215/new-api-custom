package model

import (
	"context"
	"sort"
	"strconv"
	"time"

	"github.com/QuantumNous/new-api/setting/operation_setting"
)

type DispatchPoolMember struct {
	ID     int      `json:"id"`
	Name   string   `json:"name"`
	Calls  int      `json:"calls"`
	Tokens int64    `json:"tokens"`
	Amount *float64 `json:"amount"`
	Unit   string   `json:"unit"`
	Status string   `json:"status"`
	ReadAt int64    `json:"read_at"`
}

type DispatchPoolSummary struct {
	Members      []*DispatchPoolMember `json:"members"`
	Calls        int                   `json:"calls"`
	Tokens       int64                 `json:"tokens"`
	Cost         float64               `json:"cost"`
	KnownCalls   int                   `json:"known_calls"`
	Truncated    bool                  `json:"truncated"`
	SharedWallet bool                  `json:"shared_wallet"`
	Balance      *float64              `json:"balance"`
	Unit         string                `json:"unit"`
}

// Pool membership concerns capacity. Only an automatically matched credential
// or an explicit wallet confirmation permits showing a single wallet balance.
func GetDispatchPoolSummary(ctx context.Context, policy *operation_setting.DispatchPolicy, name string) (*DispatchPoolSummary, error) {
	result := &DispatchPoolSummary{Members: []*DispatchPoolMember{}, SharedWallet: policy.AutoPools[name] || policy.Pools[name].SharedWallet}
	rows, err := GetUpstreamMonitorAccounts(ctx)
	if err != nil {
		return nil, err
	}
	var latest int64
	members := make(map[int]*DispatchPoolMember)
	var ids []int
	for _, row := range rows {
		if policy.Channels[strconv.Itoa(row.ID)].Pool != name {
			continue
		}
		entry := &DispatchPoolMember{ID: row.ID, Name: row.Name, Unit: row.Unit, Status: row.Status, ReadAt: row.ReadAt}
		if row.Status == "ok" && !row.Unlimited && row.Amount != nil {
			entry.Amount = row.Amount
			if result.SharedWallet && row.ReadAt > latest {
				result.Balance, result.Unit, latest = row.Amount, row.Unit, row.ReadAt
			}
		}
		result.Members = append(result.Members, entry)
		members[row.ID] = entry
		ids = append(ids, row.ID)
	}
	if len(ids) == 0 {
		return result, nil
	}
	const limit = 2000
	start := time.Now().Add(-24 * time.Hour).Unix()
	logs := make([]Log, 0)
	for len(ids) > 0 {
		n := min(500, len(ids))
		var part []Log
		err = LOG_DB.WithContext(ctx).Select("id", "channel_id", "prompt_tokens", "completion_tokens", "other").
			Where("channel_id IN ? AND type = ? AND created_at >= ?", ids[:n], LogTypeConsume, start).
			Order("id desc").Limit(limit + 1).Find(&part).Error
		if err != nil {
			return nil, err
		}
		logs = append(logs, part...)
		ids = ids[n:]
		if len(logs) > limit {
			sort.Slice(logs, func(i, j int) bool { return logs[i].Id > logs[j].Id })
			logs = logs[:limit]
			result.Truncated = true
		}
	}
	var unresolved []Log
	for i := range logs {
		log := &logs[i]
		if isMarginChannelTest(log) {
			continue
		}
		m := members[log.ChannelId]
		tokens := int64(max(0, log.PromptTokens)) + int64(max(0, log.CompletionTokens))
		m.Calls++
		m.Tokens += tokens
		result.Calls++
		result.Tokens += tokens
		cost, source := ResolveMarginUpstreamCost(log, nil)
		if cost == nil || source == "estimate" {
			unresolved = append(unresolved, *log)
			continue
		}
		result.KnownCalls++
		result.Cost += *cost
	}
	// A batch must fit wholly inside this pool and time window. Never allocate
	// its difference to individual channels or count it alongside a direct bill.
	type candidate struct {
		calls int
		batch Sub2APIUsageCostBatch
	}
	pending := make(map[int]candidate)
	for len(unresolved) > 0 {
		n := min(500, len(unresolved))
		batches, err := FindSub2APIUsageCostBatchesForLogs(ctx, unresolved[:n])
		if err != nil {
			return nil, err
		}
		unresolved = unresolved[n:]
		for _, batch := range batches {
			if batch.ContainsTest || batch.LogIDs == "" || batch.Calls <= 0 {
				continue
			}
			entry := pending[batch.ID]
			entry.batch = batch
			entry.calls++
			pending[batch.ID] = entry
		}
	}
	for _, entry := range pending {
		if entry.calls == entry.batch.Calls {
			result.KnownCalls += entry.calls
			result.Cost += entry.batch.Cost
		}
	}
	return result, nil
}
