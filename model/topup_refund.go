package model

import (
	"errors"
	"math"
	"regexp"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/shopspring/decimal"
	"gorm.io/gorm"
)

// This journal and the wallet debit commit together in the primary database.
// It records an external refund; it never calls a payment provider.
type TopUpRefund struct {
	Id           int    `json:"id"`
	TopUpId      int    `json:"topup_id" gorm:"index"`
	TradeNo      string `json:"trade_no" gorm:"type:varchar(255);index"`
	UserId       int    `json:"user_id" gorm:"index"`
	ActorId      int    `json:"actor_id"`
	RequestId    string `json:"request_id" gorm:"type:varchar(64);uniqueIndex"`
	AmountCents  int64  `json:"amount_cents"`
	Quota        int    `json:"quota"`
	BalanceAfter int    `json:"balance_after"`
	Reason       string `json:"reason" gorm:"type:varchar(500)"`
	CreatedAt    int64  `json:"created_at"`
}

type TopUpRefundQuote struct {
	PaidCents      int64 `json:"paid_cents"`
	RefundedCents  int64 `json:"refunded_cents"`
	MaxRefundCents int64 `json:"max_refund_cents"`
	CreditedQuota  int   `json:"credited_quota"`
	RefundedQuota  int   `json:"refunded_quota"`
	Balance        int   `json:"balance"`
}

var ErrRefundLimit = errors.New("The refund exceeds this order's refundable amount or the available balance.")
var refundAmountPattern = regexp.MustCompile(`^[0-9]+(?:\.[0-9]{1,2})?$`)

func QuoteTopUpRefund(order *TopUp, balance int) (*TopUpRefundQuote, error) {
	if order.Status != common.TopUpStatusSuccess || math.IsNaN(order.Money) || math.IsInf(order.Money, 0) || order.Money <= 0 || order.Money > 1e12 {
		return nil, errors.New("Only paid orders can be refunded.")
	}
	paid := decimal.NewFromFloat(order.Money).Mul(decimal.NewFromInt(100)).Round(0).IntPart()
	credited := order.CreditedQuota
	if credited <= 0 {
		credited = order.GetQuotaToAdd()
	}
	if paid <= 0 || credited <= 0 || credited > common.MaxWalletQuota || order.RefundedCents < 0 || order.RefundedCents > paid || order.RefundedQuota < 0 || order.RefundedQuota > credited {
		return nil, errors.New("This order's credit amount could not be verified.")
	}
	availableQuota := int64(max(0, balance)) + int64(order.RefundedQuota)
	// Floor the monetary limit; refund debits use the cumulative ceiling below.
	maxTotal := decimal.NewFromInt(availableQuota).Mul(decimal.NewFromInt(paid)).Div(decimal.NewFromInt(int64(credited))).Floor().IntPart()
	maxCents := max(int64(0), min(paid, maxTotal)-order.RefundedCents)
	return &TopUpRefundQuote{PaidCents: paid, RefundedCents: order.RefundedCents, MaxRefundCents: maxCents, CreditedQuota: credited, RefundedQuota: order.RefundedQuota, Balance: balance}, nil
}

func RecordTopUpRefund(tradeNo string, actorID, actorRole int, requestID, amount, reason string) (*TopUpRefund, bool, error) {
	if strings.TrimSpace(tradeNo) == "" || len(requestID) < 16 || len(requestID) > 64 || strings.TrimSpace(reason) == "" || len([]rune(reason)) > 500 || len(amount) > 32 || !refundAmountPattern.MatchString(amount) {
		return nil, false, errors.New("Enter a refund amount and a short reason.")
	}
	money, err := decimal.NewFromString(amount)
	if err != nil || !money.IsPositive() || money.GreaterThan(decimal.NewFromInt(1e12)) || !money.Equal(money.Round(2)) {
		return nil, false, errors.New("Enter a positive amount with up to two decimal places.")
	}
	cents := money.Mul(decimal.NewFromInt(100)).IntPart()
	var refund TopUpRefund
	replay := false
	reservedUser, reservedQuota := 0, 0
	err = DB.Transaction(func(tx *gorm.DB) error {
		var order TopUp
		if err := lockForUpdate(tx).Where("trade_no = ?", tradeNo).First(&order).Error; err != nil {
			return err
		}
		var user User
		if err := lockForUpdate(tx).First(&user, order.UserId).Error; err != nil {
			return err
		}
		if actorRole < common.RoleAdminUser || (actorRole != common.RoleRootUser && user.Role >= actorRole) {
			return errors.New("No permission to access users of same or higher level")
		}
		lookup := tx.Where("request_id = ?", requestID).First(&refund).Error
		if lookup == nil {
			if refund.TopUpId != order.Id || refund.AmountCents != cents || refund.ActorId != actorID {
				return errors.New("This refund request has already been used.")
			}
			replay = true
			return nil
		}
		if !errors.Is(lookup, gorm.ErrRecordNotFound) {
			return lookup
		}
		quote, err := QuoteTopUpRefund(&order, user.Quota)
		if err != nil {
			return err
		}
		if cents > quote.MaxRefundCents {
			return ErrRefundLimit
		}
		cumulative := decimal.NewFromInt(order.RefundedCents + cents).Mul(decimal.NewFromInt(int64(quote.CreditedQuota))).Div(decimal.NewFromInt(quote.PaidCents)).Ceil()
		totalQuota, err := common.WalletQuotaFromDecimalStrict(cumulative)
		if err != nil {
			return err
		}
		debit := totalQuota - order.RefundedQuota
		if debit < 0 || debit > user.Quota {
			return ErrRefundLimit
		}
		// Share the relay's atomic reservation so pending batched usage cannot
		// be refunded from a database balance that has not caught up yet.
		if common.RedisEnabled && debit > 0 {
			if common.RDB == nil {
				return errors.New("The wallet is busy. Try the refund again in a moment.")
			}
			result, cacheErr := cacheTryReserveUserQuota(user.Id, int64(debit))
			if cacheErr == nil && result == cacheQuotaMiss {
				cacheErr = populateUserCache(user)
				if cacheErr == nil {
					result, cacheErr = cacheTryReserveUserQuota(user.Id, int64(debit))
				}
			}
			if cacheErr != nil || result == cacheQuotaMiss {
				return errors.New("The wallet is busy. Try the refund again in a moment.")
			}
			if result == cacheQuotaInsufficient {
				return ErrRefundLimit
			}
			reservedUser, reservedQuota = user.Id, debit
		}
		result := tx.Model(&User{}).Where("id = ? AND quota >= ?", user.Id, debit).Update("quota", gorm.Expr("quota - ?", debit))
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected != 1 {
			return ErrRefundLimit
		}
		result = tx.Model(&TopUp{}).Where("id = ? AND refunded_cents = ? AND refunded_quota = ?", order.Id, order.RefundedCents, order.RefundedQuota).Updates(map[string]any{
			"refunded_cents": order.RefundedCents + cents, "refunded_quota": totalQuota, "credited_quota": quote.CreditedQuota,
		})
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected != 1 {
			return ErrRefundLimit
		}
		refund = TopUpRefund{TopUpId: order.Id, TradeNo: order.TradeNo, UserId: user.Id, ActorId: actorID, RequestId: requestID, AmountCents: cents, Quota: debit, BalanceAfter: user.Quota - debit, Reason: strings.TrimSpace(reason), CreatedAt: common.GetTimestamp()}
		if err := reverseAffiliateCommission(tx, &order, order.RefundedCents+cents); err != nil {
			return err
		}
		if err := tx.Create(&refund).Error; err != nil {
			return err
		}
		value := inboxQuota(debit)
		notifyAccountEvent(tx, user.Id, "billing", "wallet.refund", "退款记录已更新", "Refund recorded",
			"已登记一笔退款，本次扣回钱包额度 "+value+"。实际到账时间以支付机构为准。",
			"A refund was recorded and "+value+" was deducted from your wallet. The payment provider determines when the refund arrives.")
		return nil
	})
	if err != nil {
		if reservedQuota > 0 {
			result, compensateErr := cacheApplyUserQuotaDelta(reservedUser, int64(reservedQuota))
			if compensateErr != nil || result != cacheQuotaOK {
				common.SysError("refund reservation rollback failed")
			}
		}
		return nil, false, err
	}
	if !replay {
		common.NotifyConsoleUser(refund.UserId, common.ConsoleBalance, common.ConsoleMessages)
	}
	return &refund, replay, nil
}
