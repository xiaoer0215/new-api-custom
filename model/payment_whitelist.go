package model

import (
	"errors"
	"math"
	"regexp"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/shopspring/decimal"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// Entries are unique per user/channel, including revoked and rejected entries.
// Keeping those tombstones prevents a later scan from silently re-granting access.
type PaymentWhitelistRule struct {
	Id             int    `json:"id"`
	PaymentMethod  string `json:"payment_method" gorm:"type:varchar(50);uniqueIndex"`
	Mode           string `json:"mode" gorm:"type:varchar(20)"`
	Currency       string `json:"currency" gorm:"type:varchar(3)"`
	ThresholdCents int64  `json:"threshold_cents"`
	Enabled        bool   `json:"enabled"`
	UpdatedBy      int    `json:"updated_by"`
	CreatedAt      int64  `json:"created_at"`
	UpdatedAt      int64  `json:"updated_at"`
}

type PaymentWhitelistEntry struct {
	Id             int    `json:"id"`
	UserId         int    `json:"user_id" gorm:"uniqueIndex:idx_payment_whitelist_user_method;index"`
	PaymentMethod  string `json:"payment_method" gorm:"type:varchar(50);uniqueIndex:idx_payment_whitelist_user_method"`
	RuleId         int    `json:"rule_id"`
	Status         string `json:"status" gorm:"type:varchar(16);index"`
	Source         string `json:"source" gorm:"type:varchar(16)"`
	QualifiedCents int64  `json:"qualified_cents"`
	Currency       string `json:"currency" gorm:"type:varchar(3)"`
	Mode           string `json:"mode" gorm:"type:varchar(20)"`
	ThresholdCents int64  `json:"threshold_cents"`
	CreatedAt      int64  `json:"created_at"`
	UpdatedAt      int64  `json:"updated_at"`
	ReviewedBy     int    `json:"reviewed_by"`
	Reason         string `json:"reason" gorm:"type:varchar(500)"`
}

type PaymentWhitelistEvent struct {
	Id        int    `json:"id"`
	EntryId   int    `json:"entry_id" gorm:"index"`
	RuleId    int    `json:"rule_id"`
	UserId    int    `json:"user_id"`
	ActorId   int    `json:"actor_id"`
	Action    string `json:"action" gorm:"type:varchar(32)"`
	Reason    string `json:"reason" gorm:"type:varchar(500)"`
	Snapshot  string `json:"snapshot" gorm:"type:text"`
	CreatedAt int64  `json:"created_at"`
}

var paymentCurrencyPattern = regexp.MustCompile(`^[A-Z]{3}$`)
var paymentMethodPattern = regexp.MustCompile(`^[a-z0-9_-]{1,50}$`)
var paidWhitelistProviders = []string{PaymentProviderEpay, PaymentProviderStripe, PaymentProviderCreem, PaymentProviderWaffo, PaymentProviderWaffoPancake}

type TopUpPaidReceipt struct {
	Currency string
	Amount   string
}

// Save the verified receipt with the settlement transaction, so a process exit
// between settlement and candidate scanning is repaired by the next admin scan.
func setTopUpPaidReceipt(order *TopUp, receipts []TopUpPaidReceipt) {
	if len(receipts) != 1 {
		return
	}
	currency := strings.ToUpper(strings.TrimSpace(receipts[0].Currency))
	value, err := decimal.NewFromString(receipts[0].Amount)
	if err != nil || !paymentCurrencyPattern.MatchString(currency) || !value.IsPositive() || value.GreaterThan(decimal.NewFromInt(1000000000000)) {
		common.SysError("invalid payment whitelist receipt for " + order.TradeNo)
		return
	}
	order.PaidCurrency, order.PaidAmountCents = currency, value.Mul(decimal.NewFromInt(100)).Floor().IntPart()
}

func SavePaymentWhitelistRule(rule PaymentWhitelistRule, actorID int) (*PaymentWhitelistRule, error) {
	rule.PaymentMethod = strings.ToLower(strings.TrimSpace(rule.PaymentMethod))
	rule.Currency = strings.ToUpper(strings.TrimSpace(rule.Currency))
	if !paymentMethodPattern.MatchString(rule.PaymentMethod) || rule.PaymentMethod == PaymentMethodBalance || !paymentCurrencyPattern.MatchString(rule.Currency) ||
		(rule.Mode != "single" && rule.Mode != "cumulative") || rule.ThresholdCents <= 0 || rule.ThresholdCents > 100000000000000 || actorID <= 0 {
		return nil, errors.New("Invalid payment whitelist rule")
	}
	err := DB.Transaction(func(tx *gorm.DB) error {
		now := common.GetTimestamp()
		rule.UpdatedBy, rule.UpdatedAt = actorID, now
		if rule.Id > 0 {
			var old PaymentWhitelistRule
			if err := lockForUpdate(tx).First(&old, rule.Id).Error; err != nil {
				return err
			}
			if old.PaymentMethod != rule.PaymentMethod {
				return errors.New("A rule's target channel cannot be changed")
			}
			rule.CreatedAt = old.CreatedAt
			if err := tx.Save(&rule).Error; err != nil {
				return err
			}
		} else {
			rule.CreatedAt = now
			if err := tx.Create(&rule).Error; err != nil {
				return err
			}
		}
		return tx.Create(&PaymentWhitelistEvent{RuleId: rule.Id, ActorId: actorID, Action: "rule.save", Snapshot: common.GetJsonString(rule), CreatedAt: now}).Error
	})
	return &rule, err
}

func IsPaymentMethodWhitelisted(userID int, method string) bool {
	if DB == nil || userID <= 0 || method == "" {
		return false
	}
	var count int64
	err := DB.Model(&PaymentWhitelistEntry{}).Where("user_id = ? AND payment_method = ? AND status = ?", userID, strings.ToLower(strings.TrimSpace(method)), "approved").Count(&count).Error
	// A missing migration or unavailable database must not bypass the ID range.
	return err == nil && count > 0
}

func paymentWhitelistQualifiedCents(tx *gorm.DB, userID int, rule PaymentWhitelistRule) (int64, error) {
	var orders []TopUp
	err := tx.Select("money", "paid_amount_cents", "refunded_cents").Where("user_id = ? AND status = ? AND paid_currency = ? AND payment_provider IN ? AND payment_method <> ? AND paid_amount_cents > 0", userID, common.TopUpStatusSuccess, rule.Currency, paidWhitelistProviders, PaymentMethodBalance).Find(&orders).Error
	if err != nil {
		return 0, err
	}
	var qualified int64
	for _, order := range orders {
		if order.PaidAmountCents > 100000000000000 || order.RefundedCents < 0 {
			continue
		}
		refunded := int64(0)
		if order.RefundedCents > 0 {
			if math.IsNaN(order.Money) || math.IsInf(order.Money, 0) || order.Money <= 0 || order.Money > 1e12 {
				continue
			}
			// Refunds use the legacy Money basis. Convert the refunded fraction
			// to receipt currency, rounding up so eligibility is never overstated.
			basis := decimal.NewFromFloat(order.Money).Mul(decimal.NewFromInt(100)).Round(0)
			if !basis.IsPositive() {
				continue
			}
			if decimal.NewFromInt(order.RefundedCents).GreaterThanOrEqual(basis) {
				continue
			}
			refunded = decimal.NewFromInt(order.PaidAmountCents).Mul(decimal.NewFromInt(order.RefundedCents)).Div(basis).Ceil().IntPart()
		}
		net := max(int64(0), order.PaidAmountCents-refunded)
		if rule.Mode == "single" {
			qualified = max(qualified, net)
		} else {
			qualified = min(int64(100000000000000), qualified+net)
		}
	}
	return qualified, nil
}

// Scan runs on verified payment receipt capture and explicit administrator refresh.
// It deliberately has no background scheduler. A refresh also repairs missed scans.
func ScanPaymentWhitelistCandidates(userID int) (int64, error) {
	if DB == nil {
		return 0, errors.New("Database is unavailable")
	}
	var rules []PaymentWhitelistRule
	if err := DB.Where("enabled = ?", true).Find(&rules).Error; err != nil {
		return 0, err
	}
	if len(rules) == 0 {
		return 0, nil
	}
	query := DB.Model(&TopUp{}).Distinct("user_id").Where("status = ? AND paid_amount_cents > 0 AND payment_provider IN ?", common.TopUpStatusSuccess, paidWhitelistProviders)
	if userID > 0 {
		query = query.Where("user_id = ?", userID)
	}
	var users []int
	if err := query.Pluck("user_id", &users).Error; err != nil {
		return 0, err
	}
	var created int64
	for _, id := range users {
		for _, configured := range rules {
			var inserted int64
			err := DB.Transaction(func(tx *gorm.DB) error {
				var user User
				if err := lockForUpdate(tx).Select("id", "status").First(&user, id).Error; err != nil {
					if errors.Is(err, gorm.ErrRecordNotFound) {
						return nil
					}
					return err
				}
				if user.Status != common.UserStatusEnabled {
					return nil
				}
				var existing int64
				if err := tx.Model(&PaymentWhitelistEntry{}).Where("user_id = ? AND payment_method = ?", id, configured.PaymentMethod).Count(&existing).Error; err != nil {
					return err
				}
				if existing > 0 {
					return nil
				}
				var rule PaymentWhitelistRule
				if err := tx.First(&rule, configured.Id).Error; err != nil {
					return err
				}
				if !rule.Enabled {
					return nil
				}
				qualified, err := paymentWhitelistQualifiedCents(tx, id, rule)
				if err != nil || qualified < rule.ThresholdCents {
					return err
				}
				now := common.GetTimestamp()
				entry := PaymentWhitelistEntry{UserId: id, PaymentMethod: rule.PaymentMethod, RuleId: rule.Id, Status: "pending", Source: "automatic", QualifiedCents: qualified, Currency: rule.Currency, Mode: rule.Mode, ThresholdCents: rule.ThresholdCents, CreatedAt: now, UpdatedAt: now}
				result := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&entry)
				if result.Error != nil {
					return result.Error
				}
				inserted = result.RowsAffected
				if inserted == 0 {
					return nil
				}
				return tx.Create(&PaymentWhitelistEvent{EntryId: entry.Id, RuleId: rule.Id, UserId: id, Action: "candidate.create", Snapshot: common.GetJsonString(entry), CreatedAt: now}).Error
			})
			if err != nil {
				return created, err
			}
			created += inserted
		}
	}
	return created, nil
}

func validateWhitelistOperator(user User, actorID, actorRole int, reason string) error {
	if actorID <= 0 || actorRole < common.RoleAdminUser || (actorRole != common.RoleRootUser && user.Role >= actorRole) {
		return errors.New("No permission to access users of same or higher level")
	}
	if strings.TrimSpace(reason) == "" || len([]rune(reason)) > 500 {
		return errors.New("Enter a reason of up to 500 characters")
	}
	return nil
}

func ManualPaymentWhitelist(userID int, method, reason string, actorID, actorRole int) (*PaymentWhitelistEntry, error) {
	method = strings.ToLower(strings.TrimSpace(method))
	if userID <= 0 || !paymentMethodPattern.MatchString(method) || method == PaymentMethodBalance {
		return nil, errors.New("Invalid user or payment channel")
	}
	var entry PaymentWhitelistEntry
	err := DB.Transaction(func(tx *gorm.DB) error {
		var user User
		if err := lockForUpdate(tx).First(&user, userID).Error; err != nil {
			return err
		}
		if err := validateWhitelistOperator(user, actorID, actorRole, reason); err != nil {
			return err
		}
		lookup := tx.Where("user_id = ? AND payment_method = ?", userID, method).First(&entry).Error
		if lookup != nil && !errors.Is(lookup, gorm.ErrRecordNotFound) {
			return lookup
		}
		if lookup == nil && entry.Status == "approved" {
			return nil
		}
		now := common.GetTimestamp()
		if entry.Id == 0 {
			entry.CreatedAt = now
		}
		entry.UserId, entry.PaymentMethod, entry.Status, entry.Source = userID, method, "approved", "manual"
		entry.RuleId, entry.QualifiedCents, entry.ThresholdCents, entry.Currency, entry.Mode = 0, 0, 0, "", ""
		entry.ReviewedBy, entry.UpdatedAt, entry.Reason = actorID, now, strings.TrimSpace(reason)
		if err := tx.Save(&entry).Error; err != nil {
			return err
		}
		return tx.Create(&PaymentWhitelistEvent{EntryId: entry.Id, UserId: userID, ActorId: actorID, Action: "manual.approve", Reason: entry.Reason, Snapshot: common.GetJsonString(entry), CreatedAt: now}).Error
	})
	return &entry, err
}

func ReviewPaymentWhitelistEntry(entryID int, action, reason string, actorID, actorRole int) (*PaymentWhitelistEntry, error) {
	targets := map[string]string{"approve": "approved", "reject": "rejected", "revoke": "revoked"}
	target, ok := targets[action]
	if !ok || entryID <= 0 {
		return nil, errors.New("Invalid whitelist action")
	}
	var entry PaymentWhitelistEntry
	if err := DB.First(&entry, entryID).Error; err != nil {
		return nil, err
	}
	err := DB.Transaction(func(tx *gorm.DB) error {
		var user User
		// Use the same user lock order as the scanner and manual approvals.
		if err := lockForUpdate(tx).First(&user, entry.UserId).Error; err != nil {
			return err
		}
		if err := lockForUpdate(tx).First(&entry, entryID).Error; err != nil {
			return err
		}
		if err := validateWhitelistOperator(user, actorID, actorRole, reason); err != nil {
			return err
		}
		if entry.Status == target {
			return nil
		}
		if (action == "revoke" && entry.Status != "approved") || (action != "revoke" && entry.Status != "pending") {
			return errors.New("This whitelist entry has already been reviewed")
		}
		if action == "approve" {
			if user.Status != common.UserStatusEnabled {
				return errors.New("This user is disabled")
			}
			var rule PaymentWhitelistRule
			if err := lockForUpdate(tx).First(&rule, entry.RuleId).Error; err != nil {
				return err
			}
			if !rule.Enabled || rule.PaymentMethod != entry.PaymentMethod {
				return errors.New("This whitelist rule is disabled")
			}
			qualified, err := paymentWhitelistQualifiedCents(tx, entry.UserId, rule)
			if err != nil {
				return err
			}
			if qualified < rule.ThresholdCents {
				return errors.New("The user no longer meets the paid amount threshold after refunds")
			}
			entry.QualifiedCents, entry.Currency, entry.Mode, entry.ThresholdCents = qualified, rule.Currency, rule.Mode, rule.ThresholdCents
		}
		before := entry.Status
		entry.Status, entry.ReviewedBy, entry.Reason, entry.UpdatedAt = target, actorID, strings.TrimSpace(reason), common.GetTimestamp()
		result := tx.Model(&PaymentWhitelistEntry{}).Where("id = ? AND status = ?", entry.Id, before).Select("status", "reviewed_by", "reason", "updated_at", "qualified_cents", "currency", "mode", "threshold_cents").Updates(&entry)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected != 1 {
			return errors.New("The whitelist entry changed; refresh and retry")
		}
		return tx.Create(&PaymentWhitelistEvent{EntryId: entry.Id, RuleId: entry.RuleId, UserId: entry.UserId, ActorId: actorID, Action: action, Reason: entry.Reason, Snapshot: common.GetJsonString(entry), CreatedAt: entry.UpdatedAt}).Error
	})
	return &entry, err
}

// Capture only authenticated provider receipts. Never infer historical currency
// from current settings or count wallet credits, redemption codes or gifts.
func RecordTopUpPaidReceipt(tradeNo, provider, currency, amount string) error {
	currency = strings.ToUpper(strings.TrimSpace(currency))
	value, err := decimal.NewFromString(amount)
	if err != nil || !paymentCurrencyPattern.MatchString(currency) || !value.IsPositive() || value.GreaterThan(decimal.NewFromInt(1000000000000)) {
		return errors.New("Invalid paid receipt")
	}
	cents := value.Mul(decimal.NewFromInt(100)).Floor().IntPart()
	if cents <= 0 {
		return errors.New("Invalid paid receipt")
	}
	var order TopUp
	err = DB.Transaction(func(tx *gorm.DB) error {
		if err := lockForUpdate(tx).Where("trade_no = ? AND payment_provider IN ?", tradeNo, paidWhitelistProviders).First(&order).Error; err != nil {
			return err
		}
		if order.PaymentProvider != provider || order.Status != common.TopUpStatusSuccess {
			return errors.New("Paid receipt does not match a successful order")
		}
		if order.PaidCurrency != "" {
			if order.PaidCurrency != currency || order.PaidAmountCents != cents {
				return errors.New("Paid receipt conflicts with the recorded payment")
			}
			return nil
		}
		return tx.Model(&TopUp{}).Where("id = ?", order.Id).Updates(map[string]any{"paid_currency": currency, "paid_amount_cents": cents}).Error
	})
	if err != nil {
		return err
	}
	_, err = ScanPaymentWhitelistCandidates(order.UserId)
	return err
}
