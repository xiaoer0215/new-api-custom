package model

import (
	"context"
	"database/sql"
	"sort"
	"time"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// CostMarginWalletDebit preserves just the ordering and amount needed for
// FIFO after retention removes the original log. No request contents, IPs,
// model names, or keys are retained. It lives with the SQL logs, including
// when a separate log database is configured.
type CostMarginWalletDebit struct {
	LogID     int   `gorm:"primaryKey;autoIncrement:false"`
	UserID    int   `gorm:"index:idx_margin_debit_user_time,priority:1"`
	CreatedAt int64 `gorm:"autoCreateTime:false;index:idx_margin_debit_user_time,priority:2"`
	Quota     int64
}

// BeforeDelete protects both a retention batch and an individual old log
// removed by primary key. Archive failure must roll back the deletion.
func (log *Log) BeforeDelete(tx *gorm.DB) error {
	if common.UsingLogDatabase(common.DatabaseTypeClickHouse) || tx.DryRun {
		return nil
	}
	where, scoped := tx.Statement.Clauses["WHERE"]
	if !scoped && log.Id == 0 {
		return nil
	}
	query := tx.Session(&gorm.Session{NewDB: true}).Model(&Log{})
	if scoped {
		query = query.Clauses(where.Expression)
	}
	if log.Id > 0 {
		query = query.Where("id = ?", log.Id)
	}
	var removed []Log
	cutoff := time.Now().Add(-MinimumLogRetentionDays * 24 * time.Hour).Unix()
	if err := query.Select("id", "user_id", "created_at", "quota", "other").
		Where("created_at < ? AND type = ? AND user_id > 0 AND quota > 0", cutoff, LogTypeConsume).
		Find(&removed).Error; err != nil {
		return err
	}
	debits := make([]CostMarginWalletDebit, 0, len(removed))
	for i := range removed {
		entry := &removed[i]
		if !marginUsesWallet(entry.Other) {
			continue
		}
		debits = append(debits, CostMarginWalletDebit{
			LogID: entry.Id, UserID: entry.UserId, CreatedAt: entry.CreatedAt, Quota: int64(entry.Quota),
		})
	}
	if len(debits) == 0 {
		return nil
	}
	return tx.Session(&gorm.Session{NewDB: true}).Clauses(clause.OnConflict{DoNothing: true}).
		CreateInBatches(debits, 200).Error
}

type costMarginAllocation struct {
	portions        []CostMarginPortion
	commission      float64
	commissionKnown bool
}

// Replay only monetary events from earlier logs. The archive is queried after
// the live rows, with ID de-duplication, so concurrent retention cannot lose or
// double-count a debit even at READ COMMITTED.
func marginWalletHistory(ctx context.Context, userIDs []int, through int64) (map[int][]CostMarginWalletDebit, error) {
	byUser := make(map[int][]CostMarginWalletDebit, len(userIDs))
	seen := make(map[int]struct{})
	// Stream the potentially large metadata instead of keeping every previous
	// request's JSON and all fields of a Log in memory for a page of results.
	rows, err := LOG_DB.WithContext(ctx).Model(&Log{}).Select("id", "user_id", "created_at", "quota", "other").
		Where("user_id IN ? AND type = ? AND created_at <= ? AND quota > 0", userIDs, LogTypeConsume, through).
		Rows()
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var debit CostMarginWalletDebit
		var other sql.NullString
		if err := rows.Scan(&debit.LogID, &debit.UserID, &debit.CreatedAt, &debit.Quota, &other); err != nil {
			return nil, err
		}
		if !marginUsesWallet(other.String) {
			continue
		}
		seen[debit.LogID] = struct{}{}
		byUser[debit.UserID] = append(byUser[debit.UserID], debit)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if !common.UsingLogDatabase(common.DatabaseTypeClickHouse) {
		var archived []CostMarginWalletDebit
		err := LOG_DB.WithContext(ctx).Where("user_id IN ? AND created_at <= ?", userIDs, through).
			Find(&archived).Error
		if err != nil {
			return nil, err
		}
		for _, debit := range archived {
			if _, live := seen[debit.LogID]; !live {
				byUser[debit.UserID] = append(byUser[debit.UserID], debit)
			}
		}
	}
	for _, history := range byUser {
		sort.Slice(history, func(i, j int) bool {
			if history[i].CreatedAt == history[j].CreatedAt {
				return history[i].LogID < history[j].LogID
			}
			return history[i].CreatedAt < history[j].CreatedAt
		})
	}
	return byUser, nil
}
