package model

import (
	"context"
	"strings"
	"sync"
	"sync/atomic"
	"time"
	"unicode"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/logger"
	"gorm.io/gorm"
)

const (
	dispatchHistoryRetentionDays       = 30
	dispatchHistoryQueueSize           = 4096
	dispatchHistoryBatchSize           = 32 // stays under SQLite's 999-parameter limit
	dispatchHistoryMaxRows             = 300
	maxDispatchHistoryEventsPerRequest = 32
	dispatchHistoryFlushInterval       = 250 * time.Millisecond
	dispatchHistoryCleanupPeriod       = time.Hour
)

var dispatchHistoryActions = map[string]struct{}{
	"select": {}, "switch": {}, "reject": {}, "finish": {},
	"skip": {}, "queue": {}, "key": {}, "candidate": {}, "settle": {},
}

var dispatchHistoryReasons = map[string]struct{}{
	"weighted_draw": {}, "pinned": {}, "affinity": {}, "retry": {}, "affinity_unavailable": {},
	"concurrency": {}, "rpm": {}, "tpm": {}, "pool_concurrency": {}, "pool_rpm": {}, "pool_tpm": {},
	"cooldown": {}, "pool_cooldown": {}, "queue_full": {}, "queue_timeout": {}, "canceled": {},
	"price_guard": {}, "no_available_channel": {}, "setup_failed": {}, "user_concurrency": {},
	"user_rpm": {}, "model_rate": {}, "system_cpu_overloaded": {}, "system_memory_overloaded": {},
	"system_disk_overloaded": {}, "other": {},
	"success": {}, "failure": {}, "neutral": {},
	"invalid_token": {}, "ip_restricted": {}, "access_denied": {}, "api_paused": {},
	"insufficient_balance": {}, "token_quota": {}, "shared_state_unavailable": {},
	"unsupported": {}, "manual_fuse": {}, "priority_blocked": {}, "lower_priority": {},
	"already_tried": {}, "disabled_or_circuit": {}, "overflow": {}, "empty_circuit": {},
	"flow_share": {}, "load_or_share": {}, "session_key": {}, "channel_key": {},
	"group_strategy_stability": {}, "group_strategy_cost": {}, "group_strategy_value": {},
	"scored": {}, "single_candidate": {},
	"session_key_changed": {}, "session_key_unavailable": {}, "affinity_updated": {}, "recent_failure": {},
	"stateful_session_binding_unavailable": {}, "strict_session_binding_unavailable": {},
	"automation_block": {}, "automation_pause": {},
}

func normalizeDispatchHistoryReason(reason string) string {
	if _, ok := dispatchHistoryReasons[reason]; ok {
		return reason
	}
	return "other"
}

// DispatchHistoryEvent stores only bounded routing metadata. It deliberately
// excludes credentials, session identifiers, request bodies, client IPs and
// upstream error payloads.
type DispatchHistoryEvent struct {
	ID        int64  `json:"id" gorm:"primaryKey;autoIncrement"`
	At        int64  `json:"at" gorm:"index:idx_dispatch_history_time;index:idx_dispatch_history_request_time,priority:2;index:idx_dispatch_history_action_time,priority:2"`
	RequestID string `json:"request_id" gorm:"size:128;index:idx_dispatch_history_request_time,priority:1"`
	NodeName  string `json:"node_name" gorm:"size:128"`
	Group     string `json:"group" gorm:"size:128"`
	Model     string `json:"model" gorm:"size:200"`
	ChannelID int    `json:"channel_id" gorm:"index"`
	Action    string `json:"action" gorm:"size:16;index:idx_dispatch_history_action_time,priority:1"`
	Reason    string `json:"reason" gorm:"size:48"`
	DispatchDetails
	LiveOnly bool `json:"live_only,omitempty" gorm:"-"`
}

type DispatchHistorySummary struct {
	Reason string `json:"reason"`
	Count  uint64 `json:"count"`
	LastAt int64  `json:"last_at"`
}

func (DispatchHistoryEvent) TableName() string { return "dispatch_history_events" }

type dispatchHistoryWriter struct {
	db      *gorm.DB
	queue   chan DispatchHistoryEvent
	stop    chan struct{}
	done    chan struct{}
	stopped sync.Once
	mu      sync.RWMutex
	closed  bool
	dropped atomic.Uint64
}

func newDispatchHistoryWriter(db *gorm.DB, queueSize int) *dispatchHistoryWriter {
	if queueSize < 1 {
		queueSize = 1
	}
	return &dispatchHistoryWriter{
		db:    db,
		queue: make(chan DispatchHistoryEvent, queueSize),
		stop:  make(chan struct{}),
		done:  make(chan struct{}),
	}
}

func (w *dispatchHistoryWriter) enqueue(event DispatchHistoryEvent) bool {
	w.mu.RLock()
	defer w.mu.RUnlock()
	if w.closed {
		w.dropped.Add(1)
		return false
	}
	select {
	case w.queue <- event:
		return true
	default:
		w.dropped.Add(1)
		return false
	}
}

func (w *dispatchHistoryWriter) start() { go w.run() }

func (w *dispatchHistoryWriter) close() {
	w.stopped.Do(func() {
		w.mu.Lock()
		w.closed = true
		close(w.stop)
		w.mu.Unlock()
	})
	<-w.done
}

func (w *dispatchHistoryWriter) run() {
	defer close(w.done)
	flushTicker := time.NewTicker(dispatchHistoryFlushInterval)
	defer flushTicker.Stop()
	cleanupTicker := time.NewTicker(dispatchHistoryCleanupPeriod)
	defer cleanupTicker.Stop()
	batch := make([]DispatchHistoryEvent, 0, dispatchHistoryBatchSize)
	flush := func() {
		if len(batch) == 0 || w.db == nil {
			return
		}
		err := persistDispatchHistoryBatch(w.db, batch)
		if err != nil {
			w.dropped.Add(uint64(len(batch)))
			logger.LogError(nil, common.LogText("failed to persist dispatch history batch: %s", err.Error()))
		}
		batch = batch[:0]
	}
	cleanup := func() {
		if err := deleteExpiredDispatchHistory(context.Background(), w.db, time.Now()); err != nil {
			logger.LogError(nil, common.LogText("failed to clean expired dispatch history: %s", err.Error()))
		}
	}
	cleanup()
	for {
		select {
		case event := <-w.queue:
			batch = append(batch, event)
			if len(batch) >= dispatchHistoryBatchSize {
				flush()
			}
		case <-flushTicker.C:
			flush()
			if dropped := w.dropped.Swap(0); dropped > 0 {
				logger.LogWarn(nil, common.LogText("dispatch history queue or persistence dropped %d events", dropped))
			}
		case <-cleanupTicker.C:
			cleanup()
		case <-w.stop:
			for {
				select {
				case event := <-w.queue:
					batch = append(batch, event)
					if len(batch) >= dispatchHistoryBatchSize {
						flush()
					}
				default:
					flush()
					if dropped := w.dropped.Swap(0); dropped > 0 {
						logger.LogWarn(nil, common.LogText("dispatch history queue or persistence dropped %d events during shutdown", dropped))
					}
					return
				}
			}
		}
	}
}

func persistDispatchHistoryBatch(db *gorm.DB, batch []DispatchHistoryEvent) error {
	var err error
	for _, delay := range []time.Duration{0, 50 * time.Millisecond, 200 * time.Millisecond} {
		if delay > 0 {
			time.Sleep(delay)
		}
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		err = db.WithContext(ctx).CreateInBatches(batch, dispatchHistoryBatchSize).Error
		cancel()
		if err == nil {
			return nil
		}
	}
	return err
}

var dispatchHistoryWriterState struct {
	sync.RWMutex
	writer *dispatchHistoryWriter
}

// StartDispatchHistoryWriter starts the bounded asynchronous writer after the
// main database migrations have completed. Every node writes its own routing
// events to the shared main database.
func StartDispatchHistoryWriter() {
	if DB == nil {
		return
	}
	dispatchHistoryWriterState.Lock()
	defer dispatchHistoryWriterState.Unlock()
	if dispatchHistoryWriterState.writer != nil {
		return
	}
	writer := newDispatchHistoryWriter(DB, dispatchHistoryQueueSize)
	dispatchHistoryWriterState.writer = writer
	writer.start()
}

// StopDispatchHistoryWriter drains the bounded queue before the main DB closes.
func StopDispatchHistoryWriter() {
	dispatchHistoryWriterState.Lock()
	writer := dispatchHistoryWriterState.writer
	dispatchHistoryWriterState.writer = nil
	dispatchHistoryWriterState.Unlock()
	if writer != nil {
		writer.close()
	}
}

func enqueueDispatchHistoryEvent(event DispatchHistoryEvent) {
	dispatchHistoryWriterState.RLock()
	writer := dispatchHistoryWriterState.writer
	dispatchHistoryWriterState.RUnlock()
	if writer != nil {
		writer.enqueue(event)
	}
}

func dispatchHistoryEventFromTrace(event DispatchEvent) (DispatchHistoryEvent, bool) {
	if _, ok := dispatchHistoryActions[event.Action]; !ok {
		return DispatchHistoryEvent{}, false
	}
	reason := normalizeDispatchHistoryReason(event.Reason)
	return DispatchHistoryEvent{
		At:              event.At,
		RequestID:       sanitizeDispatchHistoryLabel(event.RequestID, 128),
		NodeName:        sanitizeDispatchHistoryLabel(common.NodeName, 128),
		Group:           sanitizeDispatchHistoryLabel(event.Group, 128),
		Model:           sanitizeDispatchHistoryLabel(event.Model, 200),
		ChannelID:       max(event.ChannelID, 0),
		Action:          event.Action,
		Reason:          reason,
		DispatchDetails: event.DispatchDetails,
	}, true
}

func sanitizeDispatchHistoryLabel(value string, maxLength int) string {
	value = strings.TrimSpace(value)
	var result strings.Builder
	length := 0
	for _, character := range value {
		if unicode.IsControl(character) {
			character = ' '
		}
		if length >= maxLength {
			break
		}
		result.WriteRune(character)
		length++
	}
	return strings.TrimSpace(result.String())
}

func deleteExpiredDispatchHistory(ctx context.Context, db *gorm.DB, now time.Time) error {
	if db == nil {
		return nil
	}
	cutoff := now.Add(-dispatchHistoryRetentionDays * 24 * time.Hour).Unix()
	return db.WithContext(ctx).Where("at < ?", cutoff).Delete(&DispatchHistoryEvent{}).Error
}

func ReadDispatchHistory(ctx context.Context, requestID string) ([]DispatchHistorySummary, []DispatchHistoryEvent, error) {
	return readDispatchHistory(ctx, DB, requestID, time.Now())
}

func readDispatchHistory(ctx context.Context, db *gorm.DB, requestID string, now time.Time) ([]DispatchHistorySummary, []DispatchHistoryEvent, error) {
	result, err := queryDispatchHistory(ctx, db, DispatchHistoryFilter{RequestID: requestID}, now)
	return result.Rejections, result.Traces, err
}

type DispatchHistoryFilter struct {
	RequestID, Group, Reason string
	Days                     int
	RejectionsOnly           bool
}

type DispatchTrendPoint struct {
	At    int64 `json:"at" gorm:"column:bucket_start"`
	Count int64 `json:"count"`
}

type DispatchHistoryResult struct {
	Rejections []DispatchHistorySummary `json:"rejections"`
	Traces     []DispatchHistoryEvent   `json:"traces"`
	Trend      []DispatchTrendPoint     `json:"trend,omitempty"`
}

func QueryDispatchHistory(ctx context.Context, filter DispatchHistoryFilter) (DispatchHistoryResult, error) {
	return queryDispatchHistory(ctx, DB, filter, time.Now())
}

func queryDispatchHistory(ctx context.Context, db *gorm.DB, filter DispatchHistoryFilter, now time.Time) (DispatchHistoryResult, error) {
	var result DispatchHistoryResult
	if db == nil {
		return result, gorm.ErrInvalidDB
	}
	if filter.Days < 1 || filter.Days > dispatchHistoryRetentionDays {
		filter.Days = dispatchHistoryRetentionDays
	}
	cutoff := now.Add(-time.Duration(filter.Days) * 24 * time.Hour).Unix()
	base := db.WithContext(ctx).Model(&DispatchHistoryEvent{}).Where("at >= ?", cutoff)
	if filter.Group != "" {
		base = base.Where(map[string]any{"group": filter.Group})
	}
	base = base.Session(&gorm.Session{})
	// Older versions wrote a count-only row (channel_id=0) and sometimes
	// a separate channel trace. Count the former only. New rows carry status.
	rejected := base.Where("action = ? AND (channel_id = 0 OR http_status > 0)", "reject")
	if filter.RejectionsOnly && filter.RequestID != "" {
		rejected = rejected.Where("request_id = ?", filter.RequestID)
	}
	rejected = rejected.Session(&gorm.Session{})
	var summaryRows []struct {
		Reason string `gorm:"column:reason"`
		Count  int64  `gorm:"column:count"`
		LastAt int64  `gorm:"column:last_at"`
	}
	if err := rejected.
		Select("reason, COUNT(*) AS count, MAX(at) AS last_at").
		Group("reason").Order("reason ASC").Scan(&summaryRows).Error; err != nil {
		return result, err
	}
	result.Rejections = make([]DispatchHistorySummary, 0, len(summaryRows))
	for _, row := range summaryRows {
		count := uint64(max(row.Count, 0))
		result.Rejections = append(result.Rejections, DispatchHistorySummary{Reason: row.Reason, Count: count, LastAt: row.LastAt})
	}
	query := base.Where("channel_id > 0 OR request_id <> ''")
	if filter.RejectionsOnly {
		query = rejected
		if filter.Reason != "" {
			query = query.Where("reason = ?", filter.Reason)
		}
		// All supported databases implement integer remainder. Keep grouping
		// in SQL so the trend is not truncated to the latest 300 detail rows.
		bucket := "at - (at % 86400)"
		if filter.Days == 1 {
			bucket = "at - (at % 3600)"
		}
		query = query.Session(&gorm.Session{})
		if err := query.Select(bucket + " AS bucket_start, COUNT(*) AS count").
			Group(bucket).Order("bucket_start").Scan(&result.Trend).Error; err != nil {
			return result, err
		}
	} else if filter.RequestID != "" {
		query = query.Where("request_id = ?", filter.RequestID)
	}
	if err := query.Order("at DESC, id DESC").Limit(dispatchHistoryMaxRows).Find(&result.Traces).Error; err != nil {
		return result, err
	}
	if filter.RequestID != "" {
		// Request-scoped lookup may race the asynchronous writer. Merge by
		// occurrence, without dropping legitimate retries in the same second.
		_, live := DispatchEvents(filter.RequestID)
		type eventKey struct {
			at             int64
			channel        int
			action, reason string
		}
		seen := make(map[eventKey]int, len(result.Traces))
		for _, row := range result.Traces {
			if row.NodeName == sanitizeDispatchHistoryLabel(common.NodeName, 128) {
				seen[eventKey{row.At, row.ChannelID, row.Action, row.Reason}]++
			}
		}
		var pending []DispatchHistoryEvent
		for _, event := range live {
			if len(pending)+len(result.Traces) >= dispatchHistoryMaxRows {
				break
			}
			if event.At < cutoff || (filter.Group != "" && event.Group != filter.Group) ||
				filter.RejectionsOnly && (event.Action != "reject" || filter.Reason != "" && filter.Reason != event.Reason) {
				continue
			}
			row, ok := dispatchHistoryEventFromTrace(event)
			if !ok {
				continue
			}
			k := eventKey{row.At, row.ChannelID, row.Action, row.Reason}
			if seen[k] > 0 {
				seen[k]--
				continue
			}
			row.LiveOnly = true
			pending = append(pending, row)
		}
		if len(pending) > 0 {
			result.Traces = append(pending, result.Traces...)
		}
	}
	return result, nil
}
