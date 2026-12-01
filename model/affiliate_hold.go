package model

import (
	"errors"

	"github.com/QuantumNous/new-api/common"
	"github.com/shopspring/decimal"
	"gorm.io/gorm"
)

const (
	AffiliateCommissionFrozen    = "frozen"
	AffiliateCommissionAvailable = "available"
	AffiliateCommissionReversed  = "reversed"
)

func GetAffiliateHoldDays() int {
	common.OptionMapRWMutex.RLock()
	defer common.OptionMapRWMutex.RUnlock()
	return common.AffiliateHoldDays
}

func InitializeAffiliateCommissionLifecycle() error {
	return DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Model(&AffiliateCommissionRecord{}).Where("state IS NULL OR state = ?", "").Update("state", AffiliateCommissionAvailable).Error; err != nil {
			return err
		}
		if err := tx.Model(&AffiliateCommissionRecord{}).Where("original_paid_cents = 0 AND top_up_money > 0").
			Update("original_paid_cents", gorm.Expr("ROUND(top_up_money * 100)")).Error; err != nil {
			return err
		}
		return tx.Model(&AffiliateCommissionRecord{}).Where("state = ? AND released_at = 0", AffiliateCommissionAvailable).
			Update("released_at", gorm.Expr("created_at")).Error
	})
}

// All affiliate mutations lock the beneficiary before the commission rows.
// Payment/refund additionally lock the order and payer first; release never
// locks either, so it cannot invert that order.
func saveAffiliateBalances(tx *gorm.DB, user *User) error {
	if user.AffQuota < 0 || user.AffFrozenQuota < 0 || user.AffDebtQuota < 0 || user.AffHistoryQuota < 0 ||
		user.AffQuota > common.MaxWalletQuota || user.AffFrozenQuota > common.MaxWalletQuota ||
		user.AffDebtQuota > common.MaxWalletQuota || user.AffHistoryQuota > common.MaxWalletQuota {
		return errors.New("affiliate balance limit exceeded")
	}
	return tx.Model(&User{}).Where("id = ?", user.Id).Updates(map[string]interface{}{
		"aff_quota": user.AffQuota, "aff_frozen_quota": user.AffFrozenQuota,
		"aff_debt_quota": user.AffDebtQuota, "aff_history": user.AffHistoryQuota,
	}).Error
}

func creditAvailableAffiliate(user *User, amount int) error {
	if amount < 0 {
		return errors.New("invalid affiliate credit")
	}
	paidDebt := min(user.AffDebtQuota, amount)
	credit := amount - paidDebt
	if user.AffQuota > common.MaxWalletQuota-credit {
		return errors.New("affiliate balance limit exceeded")
	}
	user.AffDebtQuota -= paidDebt
	user.AffQuota += credit
	return nil
}

// Called with the beneficiary locked. The state transition and balance change
// share the caller's transaction; a failed transfer cannot partially release.
func releaseAffiliateCommissions(tx *gorm.DB, user *User, now int64) error {
	// Older invitation rewards also share aff_quota. Reconcile those credits
	// with refund debt before any affiliate balance can be spent.
	offset := min(user.AffQuota, user.AffDebtQuota)
	user.AffQuota -= offset
	user.AffDebtQuota -= offset
	var records []AffiliateCommissionRecord
	if err := lockForUpdate(tx).Where("inviter_id = ? AND state = ? AND available_at <= ?", user.Id, AffiliateCommissionFrozen, now).
		Order("id ASC").Find(&records).Error; err != nil {
		return err
	}
	for _, record := range records {
		remaining := record.CommissionQuota - record.ReversedQuota
		if remaining < 0 || remaining > user.AffFrozenQuota {
			return errors.New("invalid frozen affiliate balance")
		}
		if err := creditAvailableAffiliate(user, remaining); err != nil {
			return err
		}
		user.AffFrozenQuota -= remaining
		result := tx.Model(&AffiliateCommissionRecord{}).Where("id = ? AND state = ?", record.Id, AffiliateCommissionFrozen).
			Updates(map[string]interface{}{"state": AffiliateCommissionAvailable, "released_at": now})
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected != 1 {
			return errors.New("affiliate release conflict")
		}
	}
	if len(records) == 0 && offset == 0 {
		return nil
	}
	return saveAffiliateBalances(tx, user)
}

func ReleaseAffiliateCommissions(userID int) error {
	return DB.Transaction(func(tx *gorm.DB) error {
		var user User
		if err := lockForUpdate(tx).First(&user, userID).Error; err != nil {
			return err
		}
		return releaseAffiliateCommissions(tx, &user, common.GetTimestamp())
	})
}

// Admin list reads also reconcile due entries, so the state displayed there
// agrees with the spendable balance even if a beneficiary has not logged in.
func ReleaseDueAffiliateCommissions() error {
	var ids []int
	if err := DB.Model(&AffiliateCommissionRecord{}).Distinct("inviter_id").
		Where("state = ? AND available_at <= ?", AffiliateCommissionFrozen, common.GetTimestamp()).Pluck("inviter_id", &ids).Error; err != nil {
		return err
	}
	for _, id := range ids {
		if err := ReleaseAffiliateCommissions(id); err != nil {
			return err
		}
	}
	return nil
}

// The monetary denominator is immutable once captured. Legacy rows already
// credited before this feature are available, never credited again.
func reverseAffiliateCommission(tx *gorm.DB, order *TopUp, cumulativeRefundCents int64) error {
	var record AffiliateCommissionRecord
	err := tx.Where("trade_no = ?", order.TradeNo).First(&record).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	var user User
	if err := lockForUpdate(tx).First(&user, record.InviterId).Error; err != nil {
		return err
	}
	if err := lockForUpdate(tx).First(&record, record.Id).Error; err != nil {
		return err
	}
	paid := record.OriginalPaidCents
	if paid == 0 {
		paid = decimal.NewFromFloat(order.Money).Mul(decimal.NewFromInt(100)).Round(0).IntPart()
	}
	if paid <= 0 || cumulativeRefundCents < 0 || cumulativeRefundCents > paid || record.CommissionQuota < 0 {
		return errors.New("invalid affiliate refund snapshot")
	}
	target := decimal.NewFromInt(int64(record.CommissionQuota)).Mul(decimal.NewFromInt(cumulativeRefundCents)).Div(decimal.NewFromInt(paid)).Ceil().IntPart()
	delta := int(target) - record.ReversedQuota
	if delta < 0 {
		return errors.New("affiliate refund total cannot decrease")
	}
	if delta == 0 {
		return nil
	}
	if record.State == AffiliateCommissionFrozen {
		if user.AffFrozenQuota < delta {
			return errors.New("invalid frozen affiliate balance")
		}
		user.AffFrozenQuota -= delta
	} else {
		debit := min(user.AffQuota, delta)
		debt := delta - debit
		if user.AffDebtQuota > common.MaxWalletQuota-debt {
			return errors.New("affiliate debt limit exceeded")
		}
		user.AffQuota -= debit
		user.AffDebtQuota += debt
	}
	user.AffHistoryQuota = max(0, user.AffHistoryQuota-delta)
	if err := saveAffiliateBalances(tx, &user); err != nil {
		return err
	}
	state := record.State
	if state == "" {
		state = AffiliateCommissionAvailable
	}
	if int(target) == record.CommissionQuota {
		state = AffiliateCommissionReversed
	}
	return tx.Model(&record).Updates(map[string]interface{}{
		"reversed_quota": target, "original_paid_cents": paid, "state": state,
	}).Error
}
