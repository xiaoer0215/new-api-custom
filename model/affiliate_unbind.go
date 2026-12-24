package model

import (
	"errors"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
)

var ErrAffiliateRelationMismatch = errors.New("invitation relationship no longer matches")

// The legacy first-payment reward can also be populated by a background sync.
// Consult the original pair before recording any new payment details there.
func invitationRewardUnbound(tx *gorm.DB, record *InvitationReward) (bool, error) {
	var closed int64
	err := tx.Model(&User{}).Unscoped().
		Where("id = ? AND inviter_id = ? AND affiliate_unbound_at > 0", record.InviteeId, record.InviterId).
		Count(&closed).Error
	return closed > 0, err
}

// UnbindAffiliateInvite closes only the selected pair. Serializing on the
// payer, as in creditTopUpWithAffiliate, also orders same-second callbacks.
func UnbindAffiliateInvite(inviterID, inviteeID int) (unboundAt int64, changed bool, err error) {
	if inviterID <= 0 || inviteeID <= 0 || inviterID == inviteeID {
		return 0, false, ErrAffiliateRelationMismatch
	}
	err = DB.Transaction(func(tx *gorm.DB) error {
		var invitee User
		err := lockForUpdate(tx).Select("id", "affiliate_unbound_at").
			Where("id = ? AND inviter_id = ?", inviteeID, inviterID).First(&invitee).Error
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return ErrAffiliateRelationMismatch
		}
		if err != nil {
			return err
		}
		if invitee.AffiliateUnboundAt > 0 {
			unboundAt = invitee.AffiliateUnboundAt
			return nil
		}

		// Snapshot paid activity even when a successful order had no commission.
		// Pending orders must not become visible to the inviter if paid later.
		var count int64
		if err := tx.Model(&TopUp{}).
			Where("user_id = ? AND status = ? AND money > 0 AND payment_method <> ?", inviteeID, common.TopUpStatusSuccess, PaymentMethodBalance).
			Count(&count).Error; err != nil {
			return err
		}
		unboundAt = common.GetTimestamp()
		result := tx.Model(&User{}).
			Where("id = ? AND inviter_id = ? AND affiliate_unbound_at = 0", inviteeID, inviterID).
			UpdateColumns(map[string]any{
				"affiliate_unbound_at":           unboundAt,
				"affiliate_paid_count_at_unbind": count,
			})
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected != 1 {
			return ErrAffiliateRelationMismatch
		}
		changed = true
		return nil
	})
	if err != nil {
		return 0, false, err
	}
	return unboundAt, changed, nil
}
