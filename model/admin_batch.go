package model

import (
	"context"
	"encoding/hex"
	"errors"
	"fmt"
	"time"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
)

// The receipt and the change commit in the same transaction. Retrying after a
// lost response must not reissue a subscription or extend it a second time.
type AdminBatchReceipt struct {
	ID        int
	ActorID   int    `gorm:"uniqueIndex:idx_admin_batch_target"`
	BatchID   string `gorm:"size:32;uniqueIndex:idx_admin_batch_target"`
	TargetID  int    `gorm:"uniqueIndex:idx_admin_batch_target"`
	Action    string `gorm:"size:16"`
	Signature string `gorm:"size:64"`
	Result    string `gorm:"type:text"`
	CreatedAt int64
}

type BatchUserLimits struct {
	Concurrency *int  `json:"concurrency_limit,omitempty"`
	RPM         *int  `json:"rate_limit_rpm,omitempty"`
	Restricted  *bool `json:"access_restricted,omitempty"`
	BlockTopup  *bool `json:"block_topup,omitempty"`
}

type AdminBatchChange struct {
	Action string           `json:"action"`
	Limits *BatchUserLimits `json:"limits,omitempty"`
	PlanID int              `json:"plan_id,omitempty"`
	Days   int              `json:"days,omitempty"`
}

type AdminBatchItem struct {
	TargetID int              `json:"target_id"`
	UserID   int              `json:"user_id"`
	Username string           `json:"username,omitempty"`
	Before   *BatchUserLimits `json:"before,omitempty"`
	Plan     string           `json:"plan,omitempty"`
	OldEnd   int64            `json:"old_end,omitempty"`
	NewEnd   int64            `json:"new_end,omitempty"`
	Used     int64            `json:"used,omitempty"`
	Revision string           `json:"revision,omitempty"`
	Error    string           `json:"error,omitempty"`
	Replay   bool             `json:"replay,omitempty"`
}

func (change AdminBatchChange) Valid(subscription bool) bool {
	limits := change.Limits
	if !subscription {
		return change.Action == "limits" && limits != nil && change.Days == 0 && change.PlanID == 0 &&
			(limits.Concurrency != nil || limits.RPM != nil || limits.Restricted != nil || limits.BlockTopup != nil) &&
			(limits.Concurrency == nil || (*limits.Concurrency >= 0 && *limits.Concurrency <= 1000)) &&
			(limits.RPM == nil || (*limits.RPM >= 0 && *limits.RPM <= 1000000))
	}
	if limits != nil {
		return false
	}
	switch change.Action {
	case "grant":
		return change.PlanID > 0 && change.Days == 0
	case "extend":
		return change.PlanID == 0 && change.Days >= 1 && change.Days <= 3650
	case "reset", "revoke":
		return change.PlanID == 0 && change.Days == 0
	}
	return false
}

// Only the selected columns are compared and written. In particular a zero
// quota limit or an explicit false must survive ORM zero-value filtering.
func (limits BatchUserLimits) patch(user *User) (*BatchUserLimits, map[string]any) {
	before := &BatchUserLimits{}
	patch := make(map[string]any)
	if limits.Concurrency != nil {
		before.Concurrency = &user.ConcurrencyLimit
		patch["concurrency_limit"] = *limits.Concurrency
	}
	if limits.RPM != nil {
		before.RPM = &user.RateLimitRPM
		patch["rate_limit_rpm"] = *limits.RPM
	}
	if limits.Restricted != nil {
		before.Restricted = &user.AccessRestricted
		patch["access_restricted"] = *limits.Restricted
	}
	if limits.BlockTopup != nil {
		before.BlockTopup = &user.BlockTopup
		patch["block_topup"] = *limits.BlockTopup
	}
	return before, patch
}

func batchRevision(values ...any) (string, error) {
	data, err := common.Marshal(values)
	if err != nil {
		return "", err
	}
	return hex.EncodeToString(common.Sha256Raw(data)), nil
}

// Target IDs refer to users for limits/grants and to individual subscriptions
// for the other actions, so a reset never affects an unselected subscription.
func (change AdminBatchChange) Apply(ctx context.Context, actor, role, target int, batch, expected string, preview bool) AdminBatchItem {
	item := AdminBatchItem{TargetID: target}
	if actor <= 0 || target <= 0 || role < common.RoleAdminUser || !change.Valid(change.Action != "limits") || len(batch) != 32 || (!preview && len(expected) != 64) {
		item.Error = "invalid"
		return item
	}
	var conversion *BalanceGroupConversion
	err := DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var sub UserSubscription
		uid := target
		planID := change.PlanID
		if change.Action != "limits" && change.Action != "grant" {
			if err := tx.Select("id", "plan_id", "user_id").First(&sub, target).Error; err != nil {
				return err
			}
			uid, planID = sub.UserId, sub.PlanId
		}
		var plan SubscriptionPlan
		if planID > 0 {
			// Match the plan -> user locking order of the single-grant path.
			if err := lockForUpdate(tx).First(&plan, planID).Error; err != nil {
				return err
			}
			plan.NormalizeDefaults()
		}
		var user User
		if err := lockForUpdate(tx).Select("id", "username", "role", "concurrency_limit", "rate_limit_rpm", "access_restricted", "block_topup").First(&user, uid).Error; err != nil {
			return err
		}
		if role != common.RoleRootUser && role <= user.Role {
			item.Error = "forbidden"
			return nil
		}
		item.UserID, item.Username = uid, user.Username
		signature, err := batchRevision(change, expected)
		if err != nil {
			return err
		}
		if !preview {
			var receipt AdminBatchReceipt
			if err := lockForUpdate(tx).Where("actor_id = ? AND batch_id = ? AND target_id = ?", actor, batch, target).Take(&receipt).Error; err == nil {
				if receipt.Signature != signature {
					item.Error = "changed"
					return nil
				}
				if err = common.UnmarshalJsonStr(receipt.Result, &item); err != nil {
					return err
				}
				item.Replay = true
				return nil
			} else if !errors.Is(err, gorm.ErrRecordNotFound) {
				return err
			}
		}

		var patch map[string]any
		now := getDBTimestampTx(tx)
		switch change.Action {
		case "limits":
			item.Before, patch = change.Limits.patch(&user)
		case "grant":
			item.Plan = plan.Title
			if !plan.Enabled {
				item.Error = "inactive"
				return nil
			}
			var records []UserSubscription
			if err = tx.Select("end_time", "status").Where("user_id = ? AND plan_id = ?", uid, plan.Id).Find(&records).Error; err != nil {
				return err
			}
			for _, entry := range records {
				if entry.Status == "active" && entry.EndTime > now {
					item.Error, item.OldEnd = "duplicate", entry.EndTime
					return nil
				}
			}
			if plan.MaxPurchasePerUser > 0 && len(records) >= plan.MaxPurchasePerUser {
				item.Error = "limit"
				return nil
			}
			item.NewEnd, err = calcPlanEndTime(time.Unix(now, 0), &plan)
			if err != nil {
				return err
			}
		default:
			if err = lockForUpdate(tx).Where("user_id = ? AND plan_id = ?", uid, plan.Id).First(&sub, target).Error; err != nil {
				return err
			}
			item.Plan, item.OldEnd, item.NewEnd = plan.Title, sub.EndTime, sub.EndTime
			if change.Action == "reset" {
				item.Used = sub.AmountUsed
			}
			if sub.Status != "active" || sub.EndTime <= now {
				item.Error = "inactive"
				return nil
			}
			if change.Action == "extend" {
				item.NewEnd += int64(change.Days) * 86400
				if item.NewEnd <= sub.EndTime {
					item.Error = "invalid"
					return nil
				}
			}
			if change.Action == "revoke" {
				item.NewEnd = now
			}
		}
		item.Revision, err = batchRevision(actor, batch, target, uid, change, user.Role, item.Before, item.OldEnd, item.Used, plan)
		if err != nil || preview {
			return err
		}
		if expected != item.Revision {
			item.Error = "changed"
			return nil
		}

		switch change.Action {
		case "limits":
			err = tx.Model(&user).Updates(patch).Error
		case "grant":
			var granted *UserSubscription
			granted, err = CreateUserSubscriptionFromPlanTx(tx, uid, &plan, "admin")
			if err == nil {
				item.NewEnd, conversion = granted.EndTime, granted.Conversion
			}
		case "extend":
			updates := map[string]any{"end_time": item.NewEnd}
			if sub.NextResetTime == 0 {
				base := max(sub.StartTime, sub.LastResetTime)
				updates["next_reset_time"] = calcNextResetTime(time.Unix(base, 0), &plan, item.NewEnd)
			}
			err = tx.Model(&sub).Updates(updates).Error
		case "reset":
			err = resetUserSubscriptionTx(tx, &sub, &plan, now, false)
		case "revoke":
			if err = tx.Model(&sub).Updates(map[string]any{"status": "cancelled", "end_time": now}).Error; err == nil {
				_, err = downgradeUserGroupForSubscriptionTx(tx, &sub, now)
				conversion = sub.Conversion
			}
		}
		if err != nil {
			return err
		}
		result, err := common.Marshal(item)
		if err != nil {
			return err
		}
		return tx.Create(&AdminBatchReceipt{ActorID: actor, BatchID: batch, TargetID: target, Action: change.Action, Signature: signature, Result: string(result)}).Error
	})
	if err != nil {
		item.Error = "failed"
		if errors.Is(err, gorm.ErrRecordNotFound) {
			item.Error = "missing"
		} else {
			common.SysError(fmt.Sprintf("admin batch %s target %d: %v", batch, target, err))
		}
		return item
	}
	if preview || item.Error != "" {
		return item
	}
	if change.Action == "limits" {
		if err = PublishUserAuthCache(item.UserID); err != nil {
			common.SysError(fmt.Sprintf("admin batch %s cache refresh: %v", batch, err))
			item.Error = "cache"
		}
	} else if !item.Replay {
		common.NotifyConsoleUser(item.UserID, common.ConsoleBalance, common.ConsoleSubscriptions)
		if conversion != nil {
			refreshSubscriptionUserGroupCache(item.UserID, "admin subscription batch")
			recordBalanceGroupConversionLog(item.UserID, conversion)
		}
	}
	return item
}
