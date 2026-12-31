package model

import (
	"context"
	"errors"
	"math"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/shopspring/decimal"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// Sub2APIUsageGroupKey is an irreversible fingerprint for a single upstream
// usage counter. Channels that share both endpoint and API key must reconcile
// against one aggregate counter, otherwise each channel can claim the same
// upstream delta. Empty credentials deliberately return an empty key.
func Sub2APIUsageGroupKey(channel *Channel) string {
	if channel == nil || strings.TrimSpace(channel.Key) == "" || channel.BaseURL == nil {
		return ""
	}
	baseURL := strings.TrimRight(strings.TrimSpace(*channel.BaseURL), "/")
	if baseURL == "" {
		return ""
	}
	parsed, err := url.Parse(baseURL)
	if err != nil || parsed.Host == "" || parsed.User != nil {
		return ""
	}
	parsed.Scheme = strings.ToLower(parsed.Scheme)
	parsed.Host = strings.ToLower(parsed.Host)
	baseURL = parsed.String()
	return common.GenerateHMAC("sub2api-usage-group\n" + baseURL + "\n" + strings.TrimSpace(channel.Key))
}

// Sub2APIUsageCheckpoint tracks the upstream key's cumulative daily usage.
// The API only exposes aggregate usage. A delta is attached to an individual
// log only when one request matches one local consume log. Multi-request deltas
// are preserved as a separate batch and never split into fabricated call costs.
type Sub2APIUsageCheckpoint struct {
	ChannelID int `json:"channel_id" gorm:"primaryKey;autoIncrement:false"`
	// GroupKey identifies channels that use the same upstream key. It is empty
	// for legacy per-channel checkpoints and is populated by the grouped
	// sampler. The channel ID remains the primary key for migration safety.
	GroupKey          string  `json:"group_key,omitempty" gorm:"index"`
	Period            string  `json:"period" gorm:"size:16"`
	Requests          int64   `json:"requests"`
	ActualCost        float64 `json:"actual_cost"`
	LastLogID         int     `json:"last_log_id"`
	SampledAt         int64   `json:"sampled_at"`
	MismatchCount     int     `json:"-"`
	MismatchSince     int64   `json:"-"`
	ObservedMismatch  int64   `json:"-"`
	RebasedAt         int64   `json:"rebased_at,omitempty"`
	SkippedFirstLogID int     `json:"skipped_first_log_id,omitempty"`
	SkippedLastLogID  int     `json:"skipped_last_log_id,omitempty"`
	RebaseReason      string  `json:"rebase_reason,omitempty" gorm:"size:64"`
	MemberIDs         string  `json:"-" gorm:"type:text"`
}

// Sub2APIUsageGroupCheckpoint has its own primary key so changing a channel's
// API key or group membership cannot overwrite a different group's baseline.
type Sub2APIUsageGroupCheckpoint struct {
	ChannelID         int     `json:"channel_id"`
	GroupKey          string  `json:"group_key" gorm:"primaryKey;size:64"`
	Period            string  `json:"period" gorm:"size:16"`
	Requests          int64   `json:"requests"`
	ActualCost        float64 `json:"actual_cost"`
	LastLogID         int     `json:"last_log_id"`
	SampledAt         int64   `json:"sampled_at"`
	MismatchCount     int     `json:"-"`
	MismatchSince     int64   `json:"-"`
	ObservedMismatch  int64   `json:"-"`
	RebasedAt         int64   `json:"rebased_at,omitempty"`
	SkippedFirstLogID int     `json:"skipped_first_log_id,omitempty"`
	SkippedLastLogID  int     `json:"skipped_last_log_id,omitempty"`
	RebaseReason      string  `json:"rebase_reason,omitempty" gorm:"size:64"`
	MemberIDs         string  `json:"-" gorm:"type:text"`
}

// Sub2APIUsageCostBatch preserves an aggregate cost delta when the upstream
// only reports multiple requests together. The cost belongs to the whole ID
// interval and must never be divided into fabricated per-request values.
type Sub2APIUsageCostBatch struct {
	ID           int     `json:"id" gorm:"primaryKey"`
	ChannelID    int     `json:"channel_id" gorm:"uniqueIndex:idx_sub2api_cost_batch,priority:1;index:idx_sub2api_cost_batch_channel_ids,priority:1"`
	Period       string  `json:"period" gorm:"size:16;uniqueIndex:idx_sub2api_cost_batch,priority:2"`
	FirstLogID   int     `json:"first_id" gorm:"uniqueIndex:idx_sub2api_cost_batch,priority:3;index:idx_sub2api_cost_batch_channel_ids,priority:2"`
	LastLogID    int     `json:"last_id" gorm:"uniqueIndex:idx_sub2api_cost_batch,priority:4;index:idx_sub2api_cost_batch_channel_ids,priority:3"`
	Calls        int     `json:"calls"`
	Cost         float64 `json:"cost"`
	SampledAt    int64   `json:"sampled_at"`
	LogIDs       string  `json:"-" gorm:"type:text"`
	ContainsTest bool    `json:"contains_test"`
	GroupKey     string  `json:"group_key,omitempty" gorm:"index"`
	ChannelIDs   string  `json:"-" gorm:"type:text"`
	CrossChannel bool    `json:"cross_channel"`
}

// Sub2APIUsageUnallocatedInterval records a cumulative usage segment that
// could not be matched safely to local logs. It keeps skipped calls visible
// to later cost-margin reporting without assigning their cost to a user call.
type Sub2APIUsageUnallocatedInterval struct {
	ID               int     `json:"id" gorm:"primaryKey"`
	ChannelID        int     `json:"channel_id" gorm:"index"`
	GroupKey         string  `json:"group_key" gorm:"index:idx_sub2api_unallocated_group_period,priority:1;uniqueIndex:idx_sub2api_unallocated_sample,priority:1;size:64"`
	ChannelIDs       string  `json:"channel_ids" gorm:"type:text"`
	Period           string  `json:"period" gorm:"index:idx_sub2api_unallocated_group_period,priority:2;uniqueIndex:idx_sub2api_unallocated_sample,priority:2;size:16"`
	SampledAt        int64   `json:"sampled_at" gorm:"uniqueIndex:idx_sub2api_unallocated_sample,priority:3"`
	FromSampledAt    int64   `json:"from_sampled_at"`
	FirstLogID       int     `json:"first_log_id"`
	LastLogID        int     `json:"last_log_id"`
	UpstreamRequests int64   `json:"upstream_requests"`
	LocalLogs        int     `json:"local_logs"`
	Cost             float64 `json:"cost"`
	CostKnown        bool    `json:"cost_known"`
	Reason           string  `json:"reason" gorm:"size:64"`
}

// ReconcileSub2APIUsage advances only to the last row in the exact set that
// matched the upstream counter. A concurrent insert belongs to the next poll.
func ReconcileSub2APIUsage(ctx context.Context, channelID int, sampledAt int64, period string, requests int64, actualCost float64) (bool, error) {
	return ReconcileSub2APIUsageGroup(ctx, channelID, []int{channelID}, "", sampledAt, period, requests, actualCost)
}

// ReconcileSub2APIUsageGroup reconciles one aggregate usage counter against
// every channel sharing the same upstream key. A group checkpoint is keyed by
// GroupKey while ChannelID stores a stable owner ID for old database schemas.
// Aggregate deltas are retained as a batch with explicit log IDs and are never
// divided between calls or channels.
func ReconcileSub2APIUsageGroup(ctx context.Context, ownerChannelID int, channelIDs []int, groupKey string, sampledAt int64, period string, requests int64, actualCost float64) (bool, error) {
	if DB == nil || LOG_DB == nil {
		return false, errors.New("database is not initialized")
	}
	day, err := time.Parse("2006-01-02", period)
	if err != nil || ownerChannelID <= 0 || sampledAt <= 0 || requests < 0 ||
		math.IsNaN(actualCost) || math.IsInf(actualCost, 0) || actualCost < 0 || actualCost >= 1e12 {
		return false, errors.New("invalid Sub2API usage sample")
	}
	ids := make([]int, 0, len(channelIDs)+1)
	seen := make(map[int]struct{}, len(channelIDs)+1)
	for _, id := range append(channelIDs, ownerChannelID) {
		if id > 0 {
			if _, ok := seen[id]; !ok {
				seen[id] = struct{}{}
				ids = append(ids, id)
			}
		}
	}
	if len(ids) == 0 {
		return false, errors.New("invalid Sub2API usage channel group")
	}
	sort.Ints(ids)
	ownerChannelID = ids[0]
	var checkpoint Sub2APIUsageCheckpoint
	groupCheckpointFound := false
	if groupKey != "" {
		var grouped Sub2APIUsageGroupCheckpoint
		err = DB.WithContext(ctx).First(&grouped, "group_key = ?", groupKey).Error
		groupCheckpointFound = err == nil
		checkpoint = Sub2APIUsageCheckpoint(grouped)
	} else {
		err = DB.WithContext(ctx).First(&checkpoint, "channel_id = ?", ownerChannelID).Error
	}
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		return false, err
	}
	if checkpoint.SampledAt > sampledAt || checkpoint.Period > period {
		return false, nil
	}
	daily := checkpoint.ChannelID == 0 || checkpoint.Period != period
	// A baseline with usage but no matched log may have been sampled before
	// the first local batch committed. Recheck it even if the total is steady.
	provisional := !daily && checkpoint.LastLogID == 0 && checkpoint.Requests > 0
	if !daily && (requests < checkpoint.Requests || (requests == checkpoint.Requests && !provisional) || actualCost < checkpoint.ActualCost) {
		// Do not reset a valid same-day baseline on a stale or partial response.
		return false, nil
	}
	if daily {
		memberIDs := checkpoint.MemberIDs
		checkpoint = Sub2APIUsageCheckpoint{ChannelID: ownerChannelID, GroupKey: groupKey, Period: period, MemberIDs: memberIDs}
	}
	query := LOG_DB.WithContext(ctx).Model(&Log{}).
		Select("id", "channel_id", "type", "other", "created_at").
		Where("channel_id IN ? AND type = ? AND id > ?", ids, LogTypeConsume, checkpoint.LastLogID).
		Where("created_at >= ? AND created_at < ?", day.Unix(), day.AddDate(0, 0, 1).Unix())
	var pending []Log
	if err := query.Order("id asc").Find(&pending).Error; err != nil {
		return false, err
	}
	memberParts := make([]string, 0, len(ids))
	for _, id := range ids {
		memberParts = append(memberParts, strconv.Itoa(id))
	}
	members := strings.Join(memberParts, ",")
	if groupKey != "" {
		var legacyCount int64
		if !groupCheckpointFound {
			if err := DB.WithContext(ctx).Model(&Sub2APIUsageCheckpoint{}).Where("channel_id IN ?", ids).Count(&legacyCount).Error; err != nil {
				return false, err
			}
		}
		if legacyCount > 0 || (checkpoint.MemberIDs != "" && checkpoint.MemberIDs != members) {
			interval, err := newSub2APIUsageUnallocatedInterval(ownerChannelID, groupKey, ids, period, checkpoint.SampledAt, sampledAt, pending, requests, 0, false, "legacy_group_migration")
			if err != nil {
				return false, err
			}
			checkpoint.Requests, checkpoint.ActualCost, checkpoint.SampledAt = requests, actualCost, sampledAt
			if len(pending) > 0 {
				checkpoint.LastLogID = pending[len(pending)-1].Id
				checkpoint.SkippedFirstLogID, checkpoint.SkippedLastLogID = pending[0].Id, pending[len(pending)-1].Id
			}
			checkpoint.RebasedAt = sampledAt
			checkpoint.RebaseReason = "group_membership_changed"
			if legacyCount > 0 {
				checkpoint.RebaseReason = "legacy_group_migration"
			}
			checkpoint.MemberIDs = members
			return false, saveSub2APIUsageCheckpointAndInterval(ctx, &checkpoint, interval)
		}
		checkpoint.MemberIDs = members
	}
	if daily && (requests == 0 || len(pending) == 0) {
		// A key can already have usage when it is first added. Never consume a
		// local row while establishing a zero baseline, or skip a lone bill
		// that appeared before the first local log.
		if requests == 1 || (requests == 0 && actualCost != 0) || (requests > 0 && actualCost == 0) {
			return false, nil
		}
		checkpoint.ChannelID, checkpoint.GroupKey = ownerChannelID, groupKey
		checkpoint.Requests, checkpoint.ActualCost, checkpoint.SampledAt = requests, actualCost, sampledAt
		return false, saveSub2APIUsageCheckpoint(ctx, &checkpoint)
	}
	if provisional && int64(len(pending)) == requests {
		// Do not charge pre-existing key usage to newer local calls merely
		// because their count happens to match a stale upstream counter.
		for _, log := range pending[:checkpoint.Requests] {
			if log.CreatedAt > checkpoint.SampledAt {
				return false, nil
			}
		}
		checkpoint.Requests, checkpoint.ActualCost = 0, 0
	}
	delta := requests - checkpoint.Requests
	if delta != int64(len(pending)) || delta == 0 {
		if delta == 0 && len(pending) == 0 {
			if checkpoint.MismatchCount != 0 {
				checkpoint.MismatchCount = 0
				checkpoint.MismatchSince = 0
				checkpoint.ObservedMismatch = 0
				return false, saveSub2APIUsageCheckpoint(ctx, &checkpoint)
			}
			return false, nil
		}
		// Preserve samples for delayed local commits. Rebase only after the same
		// mismatch is observed twice across a quiet window. Existing rows stay
		// unknown and only future calls can be matched.
		mismatch := delta - int64(len(pending))
		if checkpoint.MismatchCount == 0 || checkpoint.ObservedMismatch != mismatch {
			checkpoint.MismatchCount = 1
			checkpoint.MismatchSince = sampledAt
			checkpoint.ObservedMismatch = mismatch
		} else {
			checkpoint.MismatchCount++
		}
		if checkpoint.MismatchCount >= 2 && sampledAt-checkpoint.MismatchSince >= 60 {
			interval, err := newSub2APIUsageUnallocatedInterval(ownerChannelID, groupKey, ids, period, checkpoint.SampledAt, sampledAt, pending, delta, actualCost-checkpoint.ActualCost, actualCost > checkpoint.ActualCost, "stable_usage_log_mismatch")
			if err != nil {
				return false, err
			}
			checkpoint.ChannelID, checkpoint.GroupKey = ownerChannelID, groupKey
			checkpoint.Requests, checkpoint.ActualCost = requests, actualCost
			checkpoint.SampledAt = sampledAt
			if len(pending) > 0 {
				checkpoint.LastLogID = pending[len(pending)-1].Id
				checkpoint.SkippedFirstLogID = pending[0].Id
				checkpoint.SkippedLastLogID = pending[len(pending)-1].Id
			}
			checkpoint.RebasedAt = sampledAt
			checkpoint.RebaseReason = "stable_usage_log_mismatch"
			checkpoint.MismatchCount = 0
			checkpoint.MismatchSince = 0
			checkpoint.ObservedMismatch = 0
			return false, saveSub2APIUsageCheckpointAndInterval(ctx, &checkpoint, interval)
		}
		return false, saveSub2APIUsageCheckpoint(ctx, &checkpoint)
	}

	cost := decimal.NewFromFloat(actualCost).Sub(decimal.NewFromFloat(checkpoint.ActualCost))
	matched := false
	var unallocated *Sub2APIUsageUnallocatedInterval
	if containsMarginChannelTest(pending) {
		// A test's request count can arrive before its cost too. Advancing
		// early would charge that test to the following user request.
		if !cost.IsPositive() {
			return false, nil
		}
		unallocated, err = newSub2APIUsageUnallocatedInterval(ownerChannelID, groupKey, ids, period, checkpoint.SampledAt, sampledAt, pending, delta, cost.InexactFloat64(), true, "channel_test")
		if err != nil {
			return false, err
		}
	} else {
		unknown := make([]Log, 0, len(pending))
		for i := range pending {
			amount, _ := ResolveMarginUpstreamCost(&pending[i], nil)
			if amount == nil {
				unknown = append(unknown, pending[i])
				continue
			}
			cost = cost.Sub(decimal.NewFromFloat(*amount))
		}
		// An unchanged cumulative cost may be lagging the request count.
		// Only a provider's explicit bill can establish a zero-cost call.
		if cost.IsNegative() || (len(unknown) > 0 && !cost.IsPositive()) {
			return false, nil
		}
		switch len(unknown) {
		case 0:
			// All calls already have itemized bills.
		case 1:
			matched, err = setLogUpstreamCost(ctx, &unknown[0], cost.InexactFloat64(), sampledAt)
			if err != nil {
				return false, err
			}
		default:
			if err := saveSub2APIUsageCostBatchGroup(ctx, ownerChannelID, groupKey, ids, period, unknown, int64(len(unknown)), cost.InexactFloat64(), sampledAt); err != nil {
				return false, err
			}
		}
	}
	checkpoint.ChannelID, checkpoint.GroupKey = ownerChannelID, groupKey
	checkpoint.Requests, checkpoint.ActualCost = requests, actualCost
	checkpoint.LastLogID, checkpoint.SampledAt = pending[len(pending)-1].Id, sampledAt
	checkpoint.MismatchCount = 0
	return matched, saveSub2APIUsageCheckpointAndInterval(ctx, &checkpoint, unallocated)
}

func newSub2APIUsageUnallocatedInterval(ownerChannelID int, groupKey string, channelIDs []int, period string, fromSampledAt, sampledAt int64, pending []Log, requestCount int64, cost float64, costKnown bool, reason string) (*Sub2APIUsageUnallocatedInterval, error) {
	firstID, lastID := 0, 0
	channelSet := make(map[int]struct{}, len(pending))
	for i := range pending {
		channelSet[pending[i].ChannelId] = struct{}{}
	}
	if len(pending) > 0 {
		firstID, lastID = pending[0].Id, pending[len(pending)-1].Id
	}
	localChannelIDs := make([]int, 0, len(channelSet))
	for id := range channelSet {
		localChannelIDs = append(localChannelIDs, id)
	}
	if len(localChannelIDs) == 0 {
		localChannelIDs = append(localChannelIDs, channelIDs...)
	}
	sort.Ints(localChannelIDs)
	encodedIDs, err := common.Marshal(localChannelIDs)
	if err != nil {
		return nil, err
	}
	if groupKey == "" {
		groupKey = "channel:" + strconv.Itoa(ownerChannelID)
	}
	if len(pending) == 0 && reason == "stable_usage_log_mismatch" {
		reason = "upstream_without_local_logs"
	}
	return &Sub2APIUsageUnallocatedInterval{
		ChannelID: ownerChannelID, GroupKey: groupKey, ChannelIDs: string(encodedIDs), Period: period,
		FromSampledAt: fromSampledAt, SampledAt: sampledAt, FirstLogID: firstID, LastLogID: lastID,
		UpstreamRequests: requestCount, LocalLogs: len(pending), Cost: cost, CostKnown: costKnown, Reason: reason,
	}, nil
}

func saveSub2APIUsageCheckpoint(ctx context.Context, checkpoint *Sub2APIUsageCheckpoint) error {
	return saveSub2APIUsageCheckpointAndInterval(ctx, checkpoint, nil)
}

func saveSub2APIUsageCheckpointAndInterval(ctx context.Context, checkpoint *Sub2APIUsageCheckpoint, interval *Sub2APIUsageUnallocatedInterval) error {
	if DB == nil {
		return errors.New("database is not initialized")
	}
	return DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if interval != nil {
			if err := tx.Clauses(clause.OnConflict{
				Columns: []clause.Column{{Name: "group_key"}, {Name: "period"}, {Name: "sampled_at"}},
				DoUpdates: clause.Assignments(map[string]any{
					"channel_id": interval.ChannelID, "channel_ids": interval.ChannelIDs,
					"from_sampled_at": interval.FromSampledAt, "first_log_id": interval.FirstLogID, "last_log_id": interval.LastLogID,
					"upstream_requests": interval.UpstreamRequests, "local_logs": interval.LocalLogs,
					"cost": interval.Cost, "cost_known": interval.CostKnown, "reason": interval.Reason,
				}),
			}).Create(interval).Error; err != nil {
				return err
			}
		}
		if checkpoint == nil {
			return nil
		}
		if checkpoint.GroupKey != "" {
			grouped := Sub2APIUsageGroupCheckpoint(*checkpoint)
			return tx.Save(&grouped).Error
		}
		return tx.Save(checkpoint).Error
	})
}

func containsMarginChannelTest(logs []Log) bool {
	for i := range logs {
		if isMarginChannelTest(&logs[i]) {
			return true
		}
	}
	return false
}

func saveSub2APIUsageCostBatch(ctx context.Context, channelID int, period string, logs []Log, calls int64, cost float64, sampledAt int64) error {
	return saveSub2APIUsageCostBatchGroup(ctx, channelID, "", []int{channelID}, period, logs, calls, cost, sampledAt)
}

func saveSub2APIUsageCostBatchGroup(ctx context.Context, channelID int, groupKey string, channelIDs []int, period string, logs []Log, calls int64, cost float64, sampledAt int64) error {
	if channelID <= 0 || period == "" || len(logs) == 0 || calls <= 1 || calls != int64(len(logs)) || math.IsNaN(cost) || math.IsInf(cost, 0) || cost < 0 {
		return errors.New("invalid Sub2API aggregate cost batch")
	}
	firstID := logs[0].Id
	lastID := logs[len(logs)-1].Id
	allowed := make(map[int]struct{}, len(channelIDs))
	for _, id := range channelIDs {
		allowed[id] = struct{}{}
	}
	logChannelIDs := make(map[int]struct{})
	for i := range logs {
		_, ok := allowed[logs[i].ChannelId]
		if logs[i].Id <= 0 || !ok || logs[i].Type != LogTypeConsume {
			return errors.New("Sub2API aggregate cost batch contains an invalid log")
		}
		logChannelIDs[logs[i].ChannelId] = struct{}{}
	}
	if lastID <= firstID {
		return errors.New("Sub2API aggregate cost batch has an invalid log range")
	}
	logIDs := make([]string, 0, len(logs))
	containsTest := false
	for i := range logs {
		logIDs = append(logIDs, strconv.Itoa(logs[i].Id))
		if isMarginChannelTest(&logs[i]) {
			containsTest = true
		}
	}
	batch := Sub2APIUsageCostBatch{
		ChannelID: channelID, Period: period, FirstLogID: firstID,
		LastLogID: lastID, Calls: int(calls), Cost: cost, SampledAt: sampledAt, LogIDs: strings.Join(logIDs, ","), ContainsTest: containsTest,
	}
	batch.GroupKey = groupKey
	batch.CrossChannel = len(logChannelIDs) > 1
	ids := make([]int, 0, len(logChannelIDs))
	for id := range logChannelIDs {
		ids = append(ids, id)
	}
	sort.Ints(ids)
	encodedIDs, err := common.Marshal(ids)
	if err != nil {
		return err
	}
	batch.ChannelIDs = string(encodedIDs)
	return DB.WithContext(ctx).Clauses(clause.OnConflict{
		Columns:   []clause.Column{{Name: "channel_id"}, {Name: "period"}, {Name: "first_log_id"}, {Name: "last_log_id"}},
		DoUpdates: clause.Assignments(map[string]any{"calls": batch.Calls, "cost": batch.Cost, "sampled_at": sampledAt, "log_ids": batch.LogIDs, "contains_test": batch.ContainsTest, "group_key": batch.GroupKey, "channel_ids": batch.ChannelIDs, "cross_channel": batch.CrossChannel}),
	}).Create(&batch).Error
}

// FindSub2APIUsageCostBatchesForLogs returns only batches intersecting the
// supplied consume logs, indexed by each log ID in the batch. A caller should
// display the batch total once and keep individual call costs unknown.
func FindSub2APIUsageCostBatchesForLogs(ctx context.Context, logs []Log) (map[int]Sub2APIUsageCostBatch, error) {
	result := make(map[int]Sub2APIUsageCostBatch)
	if len(logs) == 0 {
		return result, nil
	}
	if DB == nil {
		return nil, errors.New("database is not initialized")
	}
	channelIDs := make(map[int]struct{})
	minID, maxID := 0, 0
	for i := range logs {
		if logs[i].ChannelId <= 0 || logs[i].Id <= 0 {
			continue
		}
		channelIDs[logs[i].ChannelId] = struct{}{}
		if minID == 0 || logs[i].Id < minID {
			minID = logs[i].Id
		}
		if logs[i].Id > maxID {
			maxID = logs[i].Id
		}
	}
	if len(channelIDs) == 0 {
		return result, nil
	}
	ids := make([]int, 0, len(channelIDs))
	for id := range channelIDs {
		ids = append(ids, id)
	}
	var batches []Sub2APIUsageCostBatch
	if err := DB.WithContext(ctx).Where("(channel_id IN ? OR group_key <> '') AND first_log_id <= ? AND last_log_id >= ?", ids, maxID, minID).Find(&batches).Error; err != nil {
		return nil, err
	}
	wanted := make(map[int]int, len(logs))
	for i := range logs {
		wanted[logs[i].Id] = logs[i].ChannelId
	}
	for _, batch := range batches {
		batchChannels := map[int]struct{}{batch.ChannelID: {}}
		if batch.GroupKey != "" {
			var ids []int
			if err := common.UnmarshalJsonStr(batch.ChannelIDs, &ids); err != nil {
				return nil, err
			}
			for _, id := range ids {
				batchChannels[id] = struct{}{}
			}
		}
		if batch.LogIDs == "" {
			// Legacy rows did not record explicit membership.
			for id, channelID := range wanted {
				if channelID == batch.ChannelID && id >= batch.FirstLogID && id <= batch.LastLogID {
					result[id] = batch
				}
			}
			continue
		}
		for _, raw := range strings.Split(batch.LogIDs, ",") {
			id, err := strconv.Atoi(raw)
			_, channelMatches := batchChannels[wanted[id]]
			if err == nil && wanted[id] > 0 && channelMatches {
				result[id] = batch
			}
		}
	}
	return result, nil
}

func setLogUpstreamCost(ctx context.Context, log *Log, cost float64, sampledAt int64) (bool, error) {
	if log == nil || log.Id <= 0 {
		return false, nil
	}
	values := map[string]any{}
	if log.Other != "" {
		if err := common.UnmarshalJsonStr(log.Other, &values); err != nil {
			return false, err
		}
	}
	if values == nil {
		values = map[string]any{}
	}
	admin, _ := values["admin_info"].(map[string]any)
	if admin == nil {
		admin = map[string]any{}
		values["admin_info"] = admin
	}
	if _, exists := admin["upstream_cost_usd"]; exists {
		return false, nil
	}
	admin["upstream_cost_usd"] = cost
	admin["upstream_cost_source"] = "delta"
	admin["upstream_cost_sampled_at"] = sampledAt
	encoded, err := common.Marshal(values)
	if err != nil {
		return false, err
	}
	result := LOG_DB.WithContext(ctx).Model(&Log{}).
		Where("id = ? AND channel_id = ? AND type = ? AND COALESCE(other, '') = ?", log.Id, log.ChannelId, LogTypeConsume, log.Other).
		Update("other", string(encoded))
	if result.Error != nil {
		return false, result.Error
	}
	if result.RowsAffected != 1 {
		return false, errors.New("consume log changed during cost reconciliation")
	}
	return true, nil
}
