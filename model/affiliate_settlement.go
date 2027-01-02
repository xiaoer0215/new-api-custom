package model

import (
	"errors"
	"math"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/shopspring/decimal"
	"gorm.io/gorm"
)

// Credits and commission are committed together. The caller holds the order
// lock; creditTopUpQuota also serializes payments for the same payer.
func creditTopUpWithAffiliate(tx *gorm.DB, topUp *TopUp, quota int, fields map[string]interface{}) error {
	if err := creditTopUpQuota(tx, topUp.UserId, quota, fields); err != nil {
		return err
	}
	if _, err := settlePaidAffiliateCommission(tx, topUp); err != nil {
		return err
	}
	notifyTopUpCredited(tx, topUp, quota)
	return nil
}

func settlePaidAffiliateCommission(tx *gorm.DB, topUp *TopUp) (*AffiliateCommissionRecord, error) {
	topUp.affiliateCommissionForEmail = nil
	if !common.AffiliateEnabled || topUp.Status != common.TopUpStatusSuccess || topUp.Money <= 0 ||
		topUp.PaymentProvider == PaymentProviderBalance || topUp.PaymentMethod == PaymentMethodBalance {
		return nil, nil
	}
	if math.IsNaN(topUp.Money) || math.IsInf(topUp.Money, 0) {
		return nil, errors.New("invalid paid recharge amount")
	}
	// Lock the payer before testing idempotency, including historical backfills.
	var payer User
	if err := lockForUpdate(tx).Select("id", "inviter_id", "affiliate_unbound_at").Where("id = ?", topUp.UserId).First(&payer).Error; err != nil {
		// Historical candidates can outlive the payer, including deletion
		// between the backfill query and this transaction.
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, nil
		}
		return nil, err
	}
	if payer.InviterId <= 0 || payer.InviterId == payer.Id {
		return nil, nil
	}
	var existing AffiliateCommissionRecord
	err := tx.Where("trade_no = ?", topUp.TradeNo).First(&existing).Error
	if err == nil {
		return &existing, nil
	}
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, err
	}
	// Existing trade snapshots are still readable after unbinding. Never
	// create a new award for a closed relationship, including on replay.
	if payer.AffiliateUnboundAt > 0 {
		return nil, nil
	}
	var inviter User
	if err := lockForUpdate(tx).Where("id = ?", payer.InviterId).First(&inviter).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, nil
		}
		return nil, err
	}
	if inviter.Status != common.UserStatusEnabled || !IsUserAffiliateVisible(&inviter) {
		return nil, nil
	}
	// The first successful paid order is determined from payment history, not
	// from the commission ledger. Enabling rewards later cannot create a new first payment.
	var first TopUp
	err = tx.Select("id").Where("user_id = ? AND status = ? AND money > 0 AND payment_method <> ? AND payment_provider <> ?",
		payer.Id, common.TopUpStatusSuccess, PaymentMethodBalance, PaymentProviderBalance).
		Order("complete_time ASC, id ASC").First(&first).Error
	if err != nil {
		return nil, err
	}
	firstPercentage, repeatPercentage := AffiliateCommissionRates(inviter.AffiliateCommissionPercentage)
	percentage := repeatPercentage
	kind := "repeat"
	if first.Id == topUp.Id {
		var firstRewards int64
		if err := tx.Model(&AffiliateCommissionRecord{}).Where("user_id = ? AND commission_kind = ?", payer.Id, "first").Count(&firstRewards).Error; err != nil {
			return nil, err
		}
		if firstRewards == 0 {
			percentage = firstPercentage
			kind = "first"
		}
	}
	// This base excludes free credits, group multipliers and redemption codes.
	unitPrice := 1.0
	switch strings.ToLower(topUp.PaymentProvider) {
	case PaymentProviderCrypto:
		unitPrice = 1
	case PaymentProviderStripe:
		unitPrice = setting.StripeUnitPrice
	case PaymentProviderWaffo:
		unitPrice = setting.WaffoUnitPrice
	case PaymentProviderWaffoPancake:
		unitPrice = setting.WaffoPancakeUnitPrice
	case PaymentProviderEpay, "":
		unitPrice = operation_setting.Price
	}
	if unitPrice <= 0 || math.IsNaN(unitPrice) || math.IsInf(unitPrice, 0) {
		return nil, errors.New("invalid recharge unit price")
	}
	if common.QuotaPerUnit <= 0 || math.IsNaN(common.QuotaPerUnit) || math.IsInf(common.QuotaPerUnit, 0) {
		return nil, errors.New("invalid quota unit")
	}
	paidBase := decimal.NewFromFloat(topUp.Money).Div(decimal.NewFromFloat(unitPrice)).Mul(decimal.NewFromFloat(common.QuotaPerUnit))
	baseQuota, err := common.WalletQuotaFromDecimalStrict(paidBase)
	if err != nil {
		return nil, err
	}
	commission, err := common.WalletQuotaFromDecimalStrict(paidBase.Mul(decimal.NewFromFloat(percentage)).Div(decimal.NewFromInt(100)))
	if err != nil {
		return nil, err
	}
	if commission <= 0 {
		return nil, nil
	}
	if inviter.AffHistoryQuota > common.MaxWalletQuota-commission {
		return nil, errors.New("affiliate balance limit exceeded")
	}
	inviter.AffHistoryQuota += commission
	now := common.GetTimestamp()
	state, releasedAt := AffiliateCommissionFrozen, int64(0)
	paidAt := topUp.CompleteTime
	if paidAt <= 0 {
		paidAt = now
	}
	availableAt := paidAt + int64(GetAffiliateHoldDays())*86400
	if availableAt <= now {
		state, releasedAt = AffiliateCommissionAvailable, now
		if err := creditAvailableAffiliate(&inviter, commission); err != nil {
			return nil, err
		}
	} else {
		if inviter.AffFrozenQuota > common.MaxWalletQuota-commission {
			return nil, errors.New("affiliate balance limit exceeded")
		}
		inviter.AffFrozenQuota += commission
	}
	if err := saveAffiliateBalances(tx, &inviter); err != nil {
		return nil, err
	}
	record := &AffiliateCommissionRecord{UserId: payer.Id, InviterId: inviter.Id, TopUpId: topUp.Id, TradeNo: topUp.TradeNo,
		TopUpQuota: baseQuota, TopUpMoney: topUp.Money, CommissionQuota: commission, CommissionPercentageSnapshot: float64(percentage), CommissionKind: kind,
		State: state, AvailableAt: availableAt, ReleasedAt: releasedAt,
		OriginalPaidCents: decimal.NewFromFloat(topUp.Money).Mul(decimal.NewFromInt(100)).Round(0).IntPart()}
	if err := tx.Create(record).Error; err != nil {
		return nil, err
	}
	if topUp.RefundedCents > 0 {
		if err := reverseAffiliateCommission(tx, topUp, topUp.RefundedCents); err != nil {
			return nil, err
		}
		if err := tx.First(record, record.Id).Error; err != nil {
			return nil, err
		}
	}
	// Only a newly created commission can produce a notification after commit.
	topUp.affiliateCommissionForEmail = record
	return record, nil
}
