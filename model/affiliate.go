package model

import (
	"errors"
	"fmt"
	"math"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"gorm.io/gorm"
)

const (
	AffiliateWithdrawalStatusPending  = "pending"
	AffiliateWithdrawalStatusApproved = "approved"
	AffiliateWithdrawalStatusRejected = "rejected"
	AffiliateWithdrawalStatusPaid     = "paid"
	AffiliateWithdrawalStatusPartial  = "partial"

	AffiliateWithdrawalAccountTypeAlipay  = "Alipay"
	AffiliateWithdrawalAccountTypeBalance = "balance"
	AffiliateWithdrawalAccountTypeUSDT    = "usdt"
)

type AffiliateWithdrawal struct {
	Id              int    `json:"id"`
	UserId          int    `json:"user_id" gorm:"index"`
	Amount          int    `json:"amount" gorm:"type:int;not null"`
	PaidAmount      int    `json:"paid_amount" gorm:"type:bigint;not null;default:0"`
	ReturnedAmount  int    `json:"returned_amount" gorm:"-"`
	Status          string `json:"status" gorm:"type:varchar(32);index"`
	AccountType     string `json:"account_type" gorm:"type:varchar(64)"`
	AccountNo       string `json:"account_no" gorm:"type:varchar(255)"`
	AccountName     string `json:"account_name" gorm:"type:varchar(255)"`
	Note            string `json:"note" gorm:"type:text"`
	ReviewNote      string `json:"review_note" gorm:"type:text"`
	ReviewerId      int    `json:"reviewer_id" gorm:"type:int;default:0"`
	ProcessedAt     int64  `json:"processed_at" gorm:"type:bigint;default:0"`
	CreatedAt       int64  `json:"created_at" gorm:"autoCreateTime"`
	UpdatedAt       int64  `json:"updated_at" gorm:"autoUpdateTime"`
	UserUsername    string `json:"user_username" gorm:"column:user_username;->"`
	UserDisplayName string `json:"user_display_name" gorm:"column:user_display_name;->"`
}

type AffiliateCommissionRecord struct {
	State                        string  `json:"state" gorm:"type:varchar(16);not null;default:available;index"`
	AvailableAt                  int64   `json:"available_at" gorm:"not null;default:0;index"`
	ReleasedAt                   int64   `json:"released_at" gorm:"not null;default:0"`
	OriginalPaidCents            int64   `json:"original_paid_cents" gorm:"not null;default:0"`
	ReversedQuota                int     `json:"reversed_quota" gorm:"type:bigint;not null;default:0"`
	CommissionKind               string  `json:"commission_kind" gorm:"type:varchar(16)"`
	Id                           int     `json:"id"`
	UserId                       int     `json:"user_id" gorm:"index"`
	InviterId                    int     `json:"inviter_id" gorm:"index"`
	TopUpId                      int     `json:"top_up_id" gorm:"index"`
	TradeNo                      string  `json:"trade_no" gorm:"type:varchar(255);uniqueIndex"`
	TopUpQuota                   int     `json:"top_up_quota" gorm:"type:bigint;not null"`
	TopUpMoney                   float64 `json:"top_up_money" gorm:"type:decimal(18,6);not null;default:0"`
	CommissionQuota              int     `json:"commission_quota" gorm:"type:bigint;not null"`
	CommissionPercentageSnapshot float64 `json:"commission_percentage_snapshot" gorm:"type:decimal(10,4);not null"`
	CreatedAt                    int64   `json:"created_at" gorm:"autoCreateTime"`
}

type AffiliateInviteRelation struct {
	InviterId          int     `json:"inviter_id"`
	InviterUsername    string  `json:"inviter_username"`
	InviterDisplayName string  `json:"inviter_display_name"`
	InviteeId          int     `json:"invitee_id"`
	InviteeUsername    string  `json:"invitee_username"`
	InviteeDisplayName string  `json:"invitee_display_name"`
	InviteeEmail       string  `json:"invitee_email"`
	InviteeStatus      int     `json:"invitee_status"`
	UnboundAt          int64   `json:"unbound_at"`
	CreatedAt          int64   `json:"created_at"`
	TopUpMoney         float64 `json:"top_up_money"`
	CommissionQuota    int     `json:"commission_quota"`
	CommissionCount    int     `json:"commission_count"`
}

type AffiliateLeaderboardItem struct {
	InviterId          int     `json:"inviter_id"`
	InviterUsername    string  `json:"inviter_username"`
	InviterDisplayName string  `json:"inviter_display_name"`
	InviteCount        int     `json:"invite_count"`
	TopUpMoney         float64 `json:"top_up_money"`
	CommissionQuota    int     `json:"commission_quota"`
	CommissionCount    int     `json:"commission_count"`
}

type AdminAffiliateCommissionRecord struct {
	State                        string  `json:"state"`
	AvailableAt                  int64   `json:"available_at"`
	ReleasedAt                   int64   `json:"released_at"`
	OriginalPaidCents            int64   `json:"original_paid_cents"`
	ReversedQuota                int     `json:"reversed_quota"`
	Id                           int     `json:"id"`
	UserId                       int     `json:"user_id"`
	UserUsername                 string  `json:"user_username"`
	UserDisplayName              string  `json:"user_display_name"`
	InviterId                    int     `json:"inviter_id"`
	InviterUsername              string  `json:"inviter_username"`
	InviterDisplayName           string  `json:"inviter_display_name"`
	TopUpId                      int     `json:"top_up_id"`
	TradeNo                      string  `json:"trade_no"`
	TopUpQuota                   int     `json:"top_up_quota"`
	TopUpMoney                   float64 `json:"top_up_money"`
	CommissionQuota              int     `json:"commission_quota"`
	CommissionPercentageSnapshot float64 `json:"commission_percentage_snapshot"`
	CreatedAt                    int64   `json:"created_at"`
}

type AdminAffiliateTotalRankItem struct {
	Rank                  int     `json:"rank"`
	UserId                int     `json:"user_id"`
	Username              string  `json:"username"`
	DisplayName           string  `json:"display_name"`
	FirstTopupPercentage  float64 `json:"first_topup_percentage"`
	RepeatTopupPercentage float64 `json:"repeat_topup_percentage"`
	InviteCount           int     `json:"invite_count"`
	AffQuota              int     `json:"aff_quota"`
	AffHistoryQuota       int     `json:"aff_history_quota"`
	TopUpMoney            float64 `json:"top_up_money"`
	CommissionQuota       int     `json:"commission_quota"`
	CommissionCount       int     `json:"commission_count"`
	WithdrawPendingQuota  int     `json:"withdraw_pending_quota"`
	WithdrawApprovedQuota int     `json:"withdraw_approved_quota"`
	WithdrawPaidQuota     int     `json:"withdraw_paid_quota"`
	WithdrawTotalQuota    int     `json:"withdraw_total_quota"`
	TransferredQuota      int     `json:"transferred_quota"`
}

type AffiliateSummary struct {
	AffFrozenQuota                  int                              `json:"aff_frozen_quota"`
	AffDebtQuota                    int                              `json:"aff_debt_quota"`
	AffiliateHoldDays               int                              `json:"affiliate_hold_days"`
	CommissionScheme                string                           `json:"commission_scheme"`
	FirstTopupPercentage            float64                          `json:"first_topup_percentage"`
	RepeatTopupPercentage           float64                          `json:"repeat_topup_percentage"`
	MonthCommissionQuota            int64                            `json:"month_commission_quota"`
	PaidInvitees                    int64                            `json:"paid_invitees"`
	DailyCommissions                []AffiliateDailyCommission       `json:"daily_commissions"`
	AffCode                         string                           `json:"aff_code"`
	AffCount                        int                              `json:"aff_count"`
	AffQuota                        int                              `json:"aff_quota"`
	AffHistoryQuota                 int                              `json:"aff_history_quota"`
	AffiliateWithdrawingQuota       int                              `json:"affiliate_withdrawing_quota"`
	AffiliateCommissionPercentage   float64                          `json:"affiliate_commission_percentage"`
	AffiliateCommissionTiers        []common.AffiliateCommissionTier `json:"affiliate_commission_tiers"`
	CurrentAffiliateTier            common.AffiliateCommissionTier   `json:"current_affiliate_tier"`
	NextAffiliateTier               *common.AffiliateCommissionTier  `json:"next_affiliate_tier,omitempty"`
	CurrentAffiliateLevel           int                              `json:"current_affiliate_level"`
	RemainingInvitesForNextLevel    int                              `json:"remaining_invites_for_next_level"`
	AffiliateTransferEnabled        bool                             `json:"affiliate_transfer_enabled"`
	AffiliateWithdrawEnabled        bool                             `json:"affiliate_withdraw_enabled"`
	AffiliateWithdrawBalanceEnabled bool                             `json:"affiliate_withdraw_balance_enabled"`
	AffiliateWithdrawAlipayEnabled  bool                             `json:"affiliate_withdraw_alipay_enabled"`
	AffiliateWithdrawUSDTEnabled    bool                             `json:"affiliate_withdraw_usdt_enabled"`
	AffiliateMinWithdrawQuota       int                              `json:"affiliate_min_withdraw_quota"`
	AffiliateWithdrawNotice         string                           `json:"affiliate_withdraw_notice"`
	AffiliateLeaderboardEnabled     bool                             `json:"affiliate_leaderboard_enabled"`
	AffiliateCodeResetLimit         int                              `json:"affiliate_code_reset_limit"`
	AffiliateCodeResetCount         int                              `json:"affiliate_code_reset_count"`
	AffiliateCodeResetRemaining     int                              `json:"affiliate_code_reset_remaining"`
	AffiliateCodeResetBonus         int                              `json:"affiliate_code_reset_bonus"`
}

// AffiliateCommissionRates resolves an inviter's rates for display and settlement.
// Only repeat recharges accept an override. Zero selects the system default.
func AffiliateCommissionRates(repeatOverride float64) (first, repeat float64) {
	if repeatOverride > 0 && repeatOverride <= 100 {
		return 10, repeatOverride
	}
	return 10, 5
}

func getAffiliateCodeResetLimit(user *User) (int, int) {
	baseLimit := common.AffiliateCodeResetLimit
	if baseLimit < 0 {
		baseLimit = 0
	}
	if user == nil {
		return baseLimit, 0
	}
	group := strings.ToLower(strings.TrimSpace(user.Group))
	if group != "svip" && group != "pro" {
		return baseLimit, 0
	}
	const proBonus = 5
	return baseLimit + proBonus, proBonus
}

func generateUniqueAffiliateCode(tx *gorm.DB, userId int) (string, error) {
	if tx == nil {
		tx = DB
	}
	for attempt := 0; attempt < 20; attempt++ {
		candidate := common.GetRandomString(8)
		var count int64
		if err := tx.Model(&User{}).Where("aff_code = ? AND id <> ?", candidate, userId).Count(&count).Error; err != nil {
			return "", err
		}
		if count == 0 {
			return candidate, nil
		}
	}
	return "", errors.New("failed to generate a unique affiliate code")
}

func ensureAffiliateCode(user *User) error {
	if user.AffCode != "" {
		return nil
	}
	code, err := generateUniqueAffiliateCode(DB, user.Id)
	if err != nil {
		return err
	}
	user.AffCode = code
	return DB.Model(user).Update("aff_code", user.AffCode).Error
}

func ResetAffiliateCode(userId int) (string, error) {
	if userId <= 0 {
		return "", errors.New("invalid user id")
	}
	var newCode string
	err := DB.Transaction(func(tx *gorm.DB) error {
		var user User
		if err := lockForUpdate(tx).Select("id", "aff_code", "group", "setting").Where("id = ?", userId).First(&user).Error; err != nil {
			return err
		}
		resetLimit, _ := getAffiliateCodeResetLimit(&user)
		if resetLimit <= 0 {
			return errors.New("affiliate code reset is disabled")
		}
		setting := user.GetSetting()
		if setting.AffiliateCodeResetCount >= resetLimit {
			return errors.New("affiliate code reset limit reached")
		}
		candidate, err := generateUniqueAffiliateCode(tx, userId)
		if err != nil {
			return err
		}
		setting.AffiliateCodeResetCount++
		user.AffCode = candidate
		user.SetSetting(setting)
		if err := tx.Model(&User{}).Where("id = ?", userId).Updates(map[string]interface{}{
			"aff_code": candidate,
			"setting":  user.Setting,
		}).Error; err != nil {
			return err
		}
		newCode = candidate
		return nil
	})
	if err != nil {
		return "", err
	}
	if err := PublishUserAuthCache(userId); err != nil {
		common.SysLog("failed to refresh affiliate settings cache: " + err.Error())
	}
	return newCode, nil
}

func IsUserAffiliateVisible(user *User) bool {
	if user == nil {
		return false
	}
	if user.Role >= common.RoleAdminUser {
		return true
	}
	if strings.TrimSpace(user.Setting) != "" {
		var userSetting struct {
			AffiliateVisible *bool `json:"affiliate_visible"`
		}
		if err := common.UnmarshalJsonStr(user.Setting, &userSetting); err == nil && userSetting.AffiliateVisible != nil {
			return *userSetting.AffiliateVisible
		}
	}
	return common.AffiliateUserDefaultVisible
}

func getDistinctAffiliateInviteeCount(tx *gorm.DB, inviterId int) (int64, error) {
	if tx == nil {
		tx = DB
	}
	if inviterId == 0 {
		return 0, nil
	}
	if !tx.Migrator().HasTable("invitation_rewards") {
		var count int64
		err := tx.Model(&User{}).Where("inviter_id = ? AND id <> ?", inviterId, inviterId).Count(&count).Error
		return count, err
	}
	unionSQL := `
		SELECT invitee_id FROM (
			SELECT id AS invitee_id FROM users WHERE inviter_id = ?
			UNION
			SELECT invitee_id FROM invitation_rewards WHERE inviter_id = ? AND invitee_id > 0
		) AS affiliate_invitees
	`
	var count int64
	err := tx.Raw("SELECT COUNT(*) FROM ("+unionSQL+") AS counted_affiliate_invitees", inviterId, inviterId).Scan(&count).Error
	return count, err
}

func GetEffectiveAffiliateInviteCount(inviterId int) (int64, error) {
	return getDistinctAffiliateInviteeCount(DB, inviterId)
}

func GetAffiliateSummary(userId int) (*AffiliateSummary, error) {
	if err := ReleaseAffiliateCommissions(userId); err != nil {
		return nil, err
	}
	user, err := GetUserById(userId, true)
	if err != nil {
		return nil, err
	}
	if err := ensureAffiliateCode(user); err != nil {
		return nil, err
	}
	effectiveAffCount64, err := GetEffectiveAffiliateInviteCount(userId)
	if err != nil {
		return nil, err
	}
	effectiveAffCount := int(effectiveAffCount64)
	if effectiveAffCount < user.AffCount {
		effectiveAffCount = user.AffCount
	}
	withdrawingQuota, err := GetUserAffiliateWithdrawingQuota(userId)
	if err != nil {
		return nil, err
	}
	resetLimit, resetBonus := getAffiliateCodeResetLimit(user)
	resetCount := user.GetSetting().AffiliateCodeResetCount

	firstTopupPercentage, repeatTopupPercentage := AffiliateCommissionRates(user.AffiliateCommissionPercentage)
	summary := &AffiliateSummary{
		AffFrozenQuota:                  user.AffFrozenQuota,
		AffDebtQuota:                    user.AffDebtQuota,
		AffiliateHoldDays:               GetAffiliateHoldDays(),
		CommissionScheme:                "first_repeat",
		FirstTopupPercentage:            firstTopupPercentage,
		RepeatTopupPercentage:           repeatTopupPercentage,
		AffCode:                         user.AffCode,
		AffCount:                        effectiveAffCount,
		AffQuota:                        user.AffQuota,
		AffHistoryQuota:                 user.AffHistoryQuota,
		AffiliateWithdrawingQuota:       withdrawingQuota,
		AffiliateCommissionPercentage:   repeatTopupPercentage,
		AffiliateCommissionTiers:        []common.AffiliateCommissionTier{},
		AffiliateTransferEnabled:        common.AffiliateTransferEnabled,
		AffiliateWithdrawEnabled:        common.AffiliateWithdrawEnabled,
		AffiliateWithdrawBalanceEnabled: common.AffiliateWithdrawBalanceEnabled,
		AffiliateWithdrawAlipayEnabled:  common.AffiliateWithdrawAlipayEnabled,
		AffiliateWithdrawUSDTEnabled:    common.AffiliateWithdrawUSDTEnabled,
		AffiliateMinWithdrawQuota:       common.AffiliateMinWithdrawQuota,
		AffiliateWithdrawNotice:         getAffiliateWithdrawNotice(),
		AffiliateLeaderboardEnabled:     common.AffiliateLeaderboardEnabled,
		AffiliateCodeResetLimit:         resetLimit,
		AffiliateCodeResetCount:         resetCount,
		AffiliateCodeResetBonus:         resetBonus,
	}
	summary.AffiliateCodeResetRemaining = resetLimit - resetCount
	if summary.AffiliateCodeResetRemaining < 0 {
		summary.AffiliateCodeResetRemaining = 0
	}
	if err := fillAffiliateActivity(summary, userId); err != nil {
		return nil, err
	}
	return summary, nil
}

func getAffiliateWithdrawNotice() string {
	common.OptionMapRWMutex.RLock()
	defer common.OptionMapRWMutex.RUnlock()
	return strings.TrimSpace(common.OptionMap["AffiliateWithdrawNotice"])
}

func calculateTopUpQuota(topUp *TopUp) int {
	if topUp == nil {
		return 0
	}
	if topUp.PaymentProvider == PaymentProviderCrypto {
		return topUp.CreditedQuota
	}
	if topUp.PaymentProvider == PaymentProviderCreem {
		return int(topUp.Amount)
	}
	if topUp.PaymentProvider == PaymentProviderStripe {
		if topUp.Money <= 0 {
			return 0
		}
		unitPrice := setting.StripeUnitPrice
		if unitPrice <= 0 {
			unitPrice = 1
		}
		usdAmount := topUp.Money / unitPrice
		return int(math.Floor(usdAmount * common.QuotaPerUnit))
	}
	if topUp.PaymentProvider == PaymentProviderWaffo {
		if topUp.Money <= 0 {
			return 0
		}
		unitPrice := setting.WaffoUnitPrice
		if unitPrice <= 0 {
			unitPrice = 1
		}
		usdAmount := topUp.Money / unitPrice
		return int(math.Floor(usdAmount * common.QuotaPerUnit))
	}
	if topUp.PaymentProvider == PaymentProviderWaffoPancake {
		if topUp.Money <= 0 {
			return 0
		}
		unitPrice := setting.WaffoPancakeUnitPrice
		if unitPrice <= 0 {
			unitPrice = 1
		}
		usdAmount := topUp.Money / unitPrice
		return int(math.Floor(usdAmount * common.QuotaPerUnit))
	}
	if topUp.PaymentProvider == PaymentProviderEpay || topUp.PaymentProvider == "" {
		if topUp.Money > 0 {
			unitPrice := operation_setting.Price
			if unitPrice <= 0 {
				unitPrice = 1
			}
			usdAmount := topUp.Money / unitPrice
			return int(math.Floor(usdAmount * common.QuotaPerUnit))
		}
	}
	if operation_setting.GetQuotaDisplayType() == operation_setting.QuotaDisplayTypeTokens {
		return int(topUp.Amount)
	}
	return int(math.Floor(float64(topUp.Amount) * common.QuotaPerUnit))
}

func SettleAffiliateCommissionByTradeNo(tradeNo string) (*AffiliateCommissionRecord, error) {
	if strings.TrimSpace(tradeNo) == "" || !common.AffiliateEnabled {
		return nil, nil
	}
	var record *AffiliateCommissionRecord
	err := DB.Transaction(func(tx *gorm.DB) error {
		var topUp TopUp
		if err := lockForUpdate(tx).Where("trade_no = ?", tradeNo).First(&topUp).Error; err != nil {
			return err
		}
		var err error
		record, err = settlePaidAffiliateCommission(tx, &topUp)
		return err
	})
	return record, err
}

// The persisted successful payment is authoritative; callers cannot override
// its financial basis with an unrecorded callback amount.
func SettleAffiliateCommissionByTradeNoWithPayMoney(tradeNo string, _ float64) (*AffiliateCommissionRecord, error) {
	return SettleAffiliateCommissionByTradeNo(tradeNo)
}

func BackfillHistoricalAffiliateCommissions(batchSize int) (int, error) {
	if !common.AffiliateEnabled {
		return 0, nil
	}
	if !DB.Migrator().HasTable("top_ups") || !DB.Migrator().HasTable("users") || !DB.Migrator().HasTable("affiliate_commission_records") {
		return 0, nil
	}
	if batchSize <= 0 || batchSize > 500 {
		batchSize = 200
	}

	backfilled := 0
	lastId := 0
	for {
		topUps := make([]TopUp, 0, batchSize)
		err := DB.Model(&TopUp{}).
			Select("top_ups.*").
			Joins("JOIN users ON users.id = top_ups.user_id").
			Where("users.deleted_at IS NULL").
			Where("top_ups.id > ?", lastId).
			Where("top_ups.status = ?", common.TopUpStatusSuccess).
			Where("top_ups.trade_no <> ''").
			Where("COALESCE(users.inviter_id, 0) > 0").
			Where("users.affiliate_unbound_at = 0").
			Where("users.inviter_id <> top_ups.user_id").
			Where("NOT EXISTS (SELECT 1 FROM affiliate_commission_records AS acr WHERE acr.trade_no = top_ups.trade_no)").
			Order("top_ups.id ASC").
			Limit(batchSize).
			Find(&topUps).Error
		if err != nil {
			return backfilled, err
		}
		if len(topUps) == 0 {
			break
		}
		for i := range topUps {
			if topUps[i].Id > lastId {
				lastId = topUps[i].Id
			}
			record, err := SettleAffiliateCommissionByTradeNo(topUps[i].TradeNo)
			if err != nil {
				return backfilled, err
			}
			if record != nil && record.Id != 0 {
				backfilled++
			}
		}
		if len(topUps) < batchSize {
			break
		}
	}
	return backfilled, nil
}

func GetUserAffiliateCommissionRecords(userId int, pageInfo *common.PageInfo, filters ...AffiliateRecordFilter) ([]*AffiliateCommissionRecord, int64, error) {
	if err := ReleaseAffiliateCommissions(userId); err != nil {
		return nil, 0, err
	}
	var items []*AffiliateCommissionRecord
	var total int64
	tx := DB.Model(&AffiliateCommissionRecord{}).Where("inviter_id = ?", userId)
	if len(filters) > 0 {
		var err error
		tx, err = filters[0].Apply(tx)
		if err != nil {
			return nil, 0, err
		}
	}
	if err := tx.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	if err := tx.Order("id desc").Limit(pageInfo.GetPageSize()).Offset(pageInfo.GetStartIdx()).Find(&items).Error; err != nil {
		return nil, 0, err
	}
	return items, total, nil
}

func GetAffiliateInvitees(userId int, pageInfo *common.PageInfo, keywords ...string) ([]*AffiliateInviteRelation, int64, error) {
	var items []*AffiliateInviteRelation
	var total int64

	tx := DB.Table("users AS invitee").
		Select(`
			invitee.id AS invitee_id,
			invitee.username AS invitee_username,
			invitee.display_name AS invitee_display_name,
			invitee.email AS invitee_email,
			invitee.status AS invitee_status,
			invitee.affiliate_unbound_at AS unbound_at,
			invitee.created_at AS created_at,
			inviter.id AS inviter_id,
			inviter.username AS inviter_username,
			inviter.display_name AS inviter_display_name,
			(SELECT COALESCE(SUM(acr.commission_quota-acr.reversed_quota),0) FROM affiliate_commission_records acr WHERE acr.user_id=invitee.id AND acr.inviter_id=invitee.inviter_id) AS commission_quota,
			CASE WHEN invitee.affiliate_unbound_at > 0 THEN invitee.affiliate_paid_count_at_unbind
			ELSE (SELECT COUNT(*) FROM top_ups t WHERE t.user_id=invitee.id AND t.status='success' AND t.money>0 AND t.payment_method<>'balance')
			END AS commission_count
		`).
		Joins("LEFT JOIN users AS inviter ON inviter.id = invitee.inviter_id").
		Where("invitee.inviter_id = ?", userId)
	if len(keywords) > 0 {
		tx = affiliateInviteeSearch(tx, strings.TrimSpace(keywords[0]))
	}

	if err := tx.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	if err := tx.Order("invitee.id desc").Limit(pageInfo.GetPageSize()).Offset(pageInfo.GetStartIdx()).Scan(&items).Error; err != nil {
		return nil, 0, err
	}
	return items, total, nil
}

func GetAdminAffiliateInviteRelations(pageInfo *common.PageInfo, keyword string) ([]*AffiliateInviteRelation, int64, error) {
	var items []*AffiliateInviteRelation
	var total int64

	tx := DB.Table("users AS invitee").
		Select(`
			invitee.id AS invitee_id,
			invitee.username AS invitee_username,
			invitee.display_name AS invitee_display_name,
			invitee.email AS invitee_email,
			invitee.status AS invitee_status,
			invitee.affiliate_unbound_at AS unbound_at,
			invitee.created_at AS created_at,
			inviter.id AS inviter_id,
			inviter.username AS inviter_username,
			inviter.display_name AS inviter_display_name
		`).
		Joins("LEFT JOIN users AS inviter ON inviter.id = invitee.inviter_id").
		Where("invitee.inviter_id > 0")

	if strings.TrimSpace(keyword) != "" {
		pattern := "%" + strings.TrimSpace(keyword) + "%"
		tx = tx.Where(
			"invitee.username LIKE ? OR invitee.display_name LIKE ? OR invitee.email LIKE ? OR inviter.username LIKE ? OR inviter.display_name LIKE ?",
			pattern, pattern, pattern, pattern, pattern,
		)
	}

	if err := tx.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	if err := tx.Order("invitee.id desc").Limit(pageInfo.GetPageSize()).Offset(pageInfo.GetStartIdx()).Scan(&items).Error; err != nil {
		return nil, 0, err
	}
	return items, total, nil
}

func GetAdminAffiliateCommissionRecords(pageInfo *common.PageInfo, keyword string) ([]*AdminAffiliateCommissionRecord, int64, error) {
	if err := ReleaseDueAffiliateCommissions(); err != nil {
		return nil, 0, err
	}
	var items []*AdminAffiliateCommissionRecord
	var total int64

	tx := DB.Table("affiliate_commission_records AS record").
		Select(`
			record.id AS id,
			record.state, record.available_at, record.released_at, record.original_paid_cents, record.reversed_quota,
			record.user_id AS user_id,
			invitee.username AS user_username,
			invitee.display_name AS user_display_name,
			record.inviter_id AS inviter_id,
			inviter.username AS inviter_username,
			inviter.display_name AS inviter_display_name,
			record.top_up_id AS top_up_id,
			record.trade_no AS trade_no,
			record.top_up_quota AS top_up_quota,
			record.top_up_money AS top_up_money,
			record.commission_quota AS commission_quota,
			record.commission_percentage_snapshot AS commission_percentage_snapshot,
			record.created_at AS created_at
		`).
		Joins("LEFT JOIN users AS invitee ON invitee.id = record.user_id").
		Joins("LEFT JOIN users AS inviter ON inviter.id = record.inviter_id")

	if strings.TrimSpace(keyword) != "" {
		pattern := "%" + strings.TrimSpace(keyword) + "%"
		tx = tx.Where(
			"record.trade_no LIKE ? OR invitee.username LIKE ? OR invitee.display_name LIKE ? OR inviter.username LIKE ? OR inviter.display_name LIKE ?",
			pattern, pattern, pattern, pattern, pattern,
		)
	}

	if err := tx.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	if err := tx.Order("record.id desc").Limit(pageInfo.GetPageSize()).Offset(pageInfo.GetStartIdx()).Scan(&items).Error; err != nil {
		return nil, 0, err
	}
	return items, total, nil
}

func GetAffiliateLeaderboard(limit int) ([]*AffiliateLeaderboardItem, error) {
	items := make([]*AffiliateLeaderboardItem, 0)
	if !common.AffiliateLeaderboardEnabled {
		return items, nil
	}
	if limit <= 0 || limit > 50 {
		limit = 10
	}

	relationSQL := `
		SELECT inviter_id, COUNT(*) AS invite_count FROM (
			SELECT inviter_id, id AS invitee_id FROM users WHERE inviter_id > 0 AND id <> inviter_id
			UNION
			SELECT inviter_id, invitee_id FROM invitation_rewards WHERE inviter_id > 0 AND invitee_id > 0 AND invitee_id <> inviter_id
		) AS leaderboard_relations
		GROUP BY inviter_id
	`
	if !DB.Migrator().HasTable("invitation_rewards") {
		relationSQL = `
			SELECT inviter_id, COUNT(*) AS invite_count
			FROM users
			WHERE inviter_id > 0 AND id <> inviter_id
			GROUP BY inviter_id
		`
	}
	commissionSQL := `
		SELECT inviter_id, COALESCE(SUM(top_up_money), 0) AS top_up_money,
			COALESCE(SUM(commission_quota - reversed_quota), 0) AS commission_quota,
			COUNT(*) AS commission_count
		FROM affiliate_commission_records
		GROUP BY inviter_id
	`
	err := DB.Table("(" + relationSQL + ") AS rel").
		Select(`
			inviter.id AS inviter_id,
			inviter.username AS inviter_username,
			inviter.display_name AS inviter_display_name,
			COALESCE(rel.invite_count, 0) AS invite_count,
			COALESCE(commission.top_up_money, 0) AS top_up_money,
			COALESCE(commission.commission_quota, 0) AS commission_quota,
			COALESCE(commission.commission_count, 0) AS commission_count
		`).
		Joins("JOIN users AS inviter ON inviter.id = rel.inviter_id").
		Joins("LEFT JOIN (" + commissionSQL + ") AS commission ON commission.inviter_id = rel.inviter_id").
		Order("commission_quota DESC, invite_count DESC, inviter_id ASC").
		Limit(limit).
		Scan(&items).Error
	return items, err
}

func GetAdminAffiliateTotalRanking(pageInfo *common.PageInfo, keyword string) ([]*AdminAffiliateTotalRankItem, int64, error) {
	if err := ReleaseDueAffiliateCommissions(); err != nil {
		return nil, 0, err
	}
	var items []*AdminAffiliateTotalRankItem
	var total int64

	relationSQL := `
		SELECT inviter_id, COUNT(*) AS invite_count FROM (
			SELECT inviter_id, id AS invitee_id FROM users WHERE inviter_id > 0 AND id <> inviter_id
			UNION
			SELECT inviter_id, invitee_id FROM invitation_rewards WHERE inviter_id > 0 AND invitee_id > 0 AND invitee_id <> inviter_id
		) AS relations
		GROUP BY inviter_id
	`
	if !DB.Migrator().HasTable("invitation_rewards") {
		relationSQL = `
			SELECT inviter_id, COUNT(*) AS invite_count
			FROM users
			WHERE inviter_id > 0 AND id <> inviter_id
			GROUP BY inviter_id
		`
	}
	commissionSQL := `
		SELECT inviter_id, COALESCE(SUM(top_up_money), 0) AS top_up_money,
			COALESCE(SUM(commission_quota - reversed_quota), 0) AS commission_quota,
			COUNT(*) AS commission_count
		FROM affiliate_commission_records
		GROUP BY inviter_id
	`
	withdrawSQL := fmt.Sprintf(`
		SELECT user_id,
			COALESCE(SUM(CASE WHEN status = '%s' THEN amount ELSE 0 END), 0) AS withdraw_pending_quota,
			COALESCE(SUM(CASE WHEN status = '%s' THEN amount ELSE 0 END), 0) AS withdraw_approved_quota,
			COALESCE(SUM(CASE WHEN status = '%s' THEN amount WHEN status = '%s' THEN paid_amount ELSE 0 END), 0) AS withdraw_paid_quota,
			COALESCE(SUM(CASE WHEN status IN ('%s', '%s', '%s') THEN amount WHEN status = '%s' THEN paid_amount ELSE 0 END), 0) AS withdraw_total_quota
		FROM affiliate_withdrawals
		GROUP BY user_id
	`, AffiliateWithdrawalStatusPending, AffiliateWithdrawalStatusApproved, AffiliateWithdrawalStatusPaid, AffiliateWithdrawalStatusPartial,
		AffiliateWithdrawalStatusPending, AffiliateWithdrawalStatusApproved, AffiliateWithdrawalStatusPaid, AffiliateWithdrawalStatusPartial)

	tx := DB.Table("users AS u").
		Select(`
			u.id AS user_id, u.username AS username, u.display_name AS display_name,
			COALESCE(u.affiliate_commission_percentage, 0) AS repeat_topup_percentage,
			COALESCE(rel.invite_count, 0) AS invite_count,
			COALESCE(u.aff_quota, 0) AS aff_quota,
			COALESCE(u.aff_history, 0) AS aff_history_quota,
			COALESCE(commission.top_up_money, 0) AS top_up_money,
			COALESCE(commission.commission_quota, 0) AS commission_quota,
			COALESCE(commission.commission_count, 0) AS commission_count,
			COALESCE(wd.withdraw_pending_quota, 0) AS withdraw_pending_quota,
			COALESCE(wd.withdraw_approved_quota, 0) AS withdraw_approved_quota,
			COALESCE(wd.withdraw_paid_quota, 0) AS withdraw_paid_quota,
			COALESCE(wd.withdraw_total_quota, 0) AS withdraw_total_quota,
			CASE WHEN COALESCE(u.aff_history, 0) + COALESCE(u.aff_debt_quota, 0) - COALESCE(u.aff_frozen_quota, 0) - COALESCE(u.aff_quota, 0) -
				COALESCE(wd.withdraw_total_quota, 0) > 0
				THEN COALESCE(u.aff_history, 0) + COALESCE(u.aff_debt_quota, 0) - COALESCE(u.aff_frozen_quota, 0) - COALESCE(u.aff_quota, 0) -
					COALESCE(wd.withdraw_total_quota, 0)
				ELSE 0 END AS transferred_quota
		`).
		Joins("LEFT JOIN (" + relationSQL + ") AS rel ON rel.inviter_id = u.id").
		Joins("LEFT JOIN (" + commissionSQL + ") AS commission ON commission.inviter_id = u.id").
		Joins("LEFT JOIN (" + withdrawSQL + ") AS wd ON wd.user_id = u.id").
		Where(`COALESCE(u.aff_history, 0) > 0 OR COALESCE(u.aff_quota, 0) > 0 OR
			COALESCE(rel.invite_count, 0) > 0 OR COALESCE(commission.commission_count, 0) > 0 OR
			COALESCE(wd.withdraw_total_quota, 0) > 0`)

	keyword = strings.TrimSpace(keyword)
	if keyword != "" {
		pattern := "%" + keyword + "%"
		if userId, err := strconv.Atoi(keyword); err == nil && userId > 0 {
			tx = tx.Where("u.id = ? OR u.username LIKE ? OR u.display_name LIKE ? OR u.email LIKE ?",
				userId, pattern, pattern, pattern)
		} else {
			tx = tx.Where("u.username LIKE ? OR u.display_name LIKE ? OR u.email LIKE ?",
				pattern, pattern, pattern)
		}
	}
	if err := tx.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	if err := tx.Order("aff_history_quota DESC, withdraw_total_quota DESC, invite_count DESC, user_id ASC").
		Limit(pageInfo.GetPageSize()).Offset(pageInfo.GetStartIdx()).Scan(&items).Error; err != nil {
		return nil, 0, err
	}
	for i, item := range items {
		if item != nil {
			item.Rank = pageInfo.GetStartIdx() + i + 1
			item.FirstTopupPercentage, item.RepeatTopupPercentage = AffiliateCommissionRates(item.RepeatTopupPercentage)
		}
	}
	return items, total, nil
}

func CreateAffiliateWithdrawal(userId int, amount int, accountType string, accountNo string, accountName string, note string) (*AffiliateWithdrawal, error) {
	if !common.AffiliateWithdrawEnabled {
		return nil, errors.New("affiliate withdrawal is disabled")
	}
	if amount <= 0 {
		return nil, errors.New("withdrawal amount must be greater than zero")
	}
	if amount < common.AffiliateMinWithdrawQuota {
		return nil, fmt.Errorf("minimum withdrawal is %s", logger.LogQuota(common.AffiliateMinWithdrawQuota))
	}
	normalizedAccountType, err := normalizeAffiliateWithdrawalAccountType(accountType)
	if err != nil {
		return nil, err
	}
	switch normalizedAccountType {
	case AffiliateWithdrawalAccountTypeBalance:
		if !common.AffiliateWithdrawBalanceEnabled {
			return nil, errors.New("withdrawal channel is under maintenance")
		}
	case AffiliateWithdrawalAccountTypeAlipay:
		if !common.AffiliateWithdrawAlipayEnabled {
			return nil, errors.New("withdrawal channel is under maintenance")
		}
	case AffiliateWithdrawalAccountTypeUSDT:
		if !common.AffiliateWithdrawUSDTEnabled {
			return nil, errors.New("withdrawal channel is under maintenance")
		}
	}
	accountNo = strings.TrimSpace(accountNo)
	accountName = strings.TrimSpace(accountName)
	note = strings.TrimSpace(note)
	if normalizedAccountType == AffiliateWithdrawalAccountTypeBalance {
		accountNo = ""
		accountName = ""
	}
	if normalizedAccountType != AffiliateWithdrawalAccountTypeBalance && accountNo == "" {
		return nil, errors.New("withdrawal account is required")
	}

	withdrawal := &AffiliateWithdrawal{}
	err = DB.Transaction(func(tx *gorm.DB) error {
		user := &User{}
		if err := lockForUpdate(tx).First(user, userId).Error; err != nil {
			return err
		}
		if err := releaseAffiliateCommissions(tx, user, common.GetTimestamp()); err != nil {
			return err
		}
		if user.AffDebtQuota > 0 {
			return errors.New("affiliate refund debt must be settled before withdrawal")
		}
		if user.AffQuota < amount {
			return errors.New("affiliate quota is insufficient")
		}

		user.AffQuota -= amount
		if err := tx.Save(user).Error; err != nil {
			return err
		}

		withdrawal.UserId = userId
		withdrawal.Amount = amount
		withdrawal.Status = AffiliateWithdrawalStatusPending
		withdrawal.AccountType = normalizedAccountType
		if normalizedAccountType == AffiliateWithdrawalAccountTypeBalance {
			withdrawal.AccountNo = strings.TrimSpace(user.Username)
			if withdrawal.AccountNo == "" {
				withdrawal.AccountNo = fmt.Sprintf("User #%d", userId)
			}
		} else {
			withdrawal.AccountNo = accountNo
		}
		withdrawal.AccountName = accountName
		withdrawal.Note = note
		return tx.Create(withdrawal).Error
	})
	if err != nil {
		return nil, err
	}

	RecordLog(userId, LogTypeSystem, fmt.Sprintf("affiliate withdrawal requested: %s", logger.LogQuota(amount)))
	return withdrawal, nil
}

func normalizeAffiliateWithdrawalAccountType(accountType string) (string, error) {
	trimmed := strings.TrimSpace(accountType)
	normalized := strings.ToLower(trimmed)
	switch normalized {
	case "alipay":
		return AffiliateWithdrawalAccountTypeAlipay, nil
	case "balance":
		return AffiliateWithdrawalAccountTypeBalance, nil
	case "usdt":
		return AffiliateWithdrawalAccountTypeUSDT, nil
	}
	return "", errors.New("unsupported withdrawal account type")
}

// Full payments made before paid_amount was added are still worth their
// original amount. Derive the return from the final decision, never from a
// missing payment on a pending or approved application.
func (w *AffiliateWithdrawal) fillSettlementAmounts() {
	switch w.Status {
	case AffiliateWithdrawalStatusPaid:
		w.PaidAmount = w.Amount
	case AffiliateWithdrawalStatusPartial:
		w.ReturnedAmount = w.Amount - w.PaidAmount
	case AffiliateWithdrawalStatusRejected:
		w.ReturnedAmount = w.Amount
	}
}

func GetUserAffiliateWithdrawals(userId int, pageInfo *common.PageInfo) ([]*AffiliateWithdrawal, int64, error) {
	var withdrawals []*AffiliateWithdrawal
	var total int64
	tx := DB.Model(&AffiliateWithdrawal{}).Where("user_id = ?", userId)
	if err := tx.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	if err := tx.Order("id desc").Limit(pageInfo.GetPageSize()).Offset(pageInfo.GetStartIdx()).Find(&withdrawals).Error; err != nil {
		return nil, 0, err
	}
	for _, withdrawal := range withdrawals {
		withdrawal.fillSettlementAmounts()
	}
	return withdrawals, total, nil
}

func GetUserAffiliateWithdrawingQuota(userId int) (int, error) {
	var total int64
	err := DB.Model(&AffiliateWithdrawal{}).
		Where("user_id = ? AND status IN ?", userId,
			[]string{AffiliateWithdrawalStatusPending, AffiliateWithdrawalStatusApproved}).
		Select("COALESCE(SUM(amount), 0)").Scan(&total).Error
	return int(total), err
}

func GetAffiliateWithdrawals(pageInfo *common.PageInfo, status string, keyword string) ([]*AffiliateWithdrawal, int64, error) {
	var withdrawals []*AffiliateWithdrawal
	var total int64

	tx := DB.Table("affiliate_withdrawals AS withdrawal").
		Select(`withdrawal.*, u.username AS user_username, u.display_name AS user_display_name`).
		Joins("LEFT JOIN users AS u ON u.id = withdrawal.user_id")
	if strings.TrimSpace(status) != "" {
		tx = tx.Where("withdrawal.status = ?", strings.TrimSpace(status))
	}
	if strings.TrimSpace(keyword) != "" {
		pattern := "%" + strings.TrimSpace(keyword) + "%"
		tx = tx.Where("withdrawal.account_type LIKE ? OR withdrawal.account_no LIKE ? OR withdrawal.account_name LIKE ? OR u.username LIKE ? OR u.display_name LIKE ?", pattern, pattern, pattern, pattern, pattern)
	}

	if err := tx.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	if err := tx.Order("withdrawal.id desc").Limit(pageInfo.GetPageSize()).Offset(pageInfo.GetStartIdx()).Scan(&withdrawals).Error; err != nil {
		return nil, 0, err
	}
	for _, withdrawal := range withdrawals {
		withdrawal.fillSettlementAmounts()
	}
	return withdrawals, total, nil
}

func ReviewAffiliateWithdrawal(withdrawalId int, reviewerId int, status string, reviewNote string) (*AffiliateWithdrawal, error) {
	return ReviewAffiliateWithdrawalWithAmount(withdrawalId, reviewerId, status, reviewNote, nil)
}

// A nil payment preserves full settlement for older dashboard clients.
func ReviewAffiliateWithdrawalWithAmount(withdrawalId, reviewerId int, status, reviewNote string, paidAmount *int) (*AffiliateWithdrawal, error) {
	status = strings.TrimSpace(status)
	reviewNote = strings.TrimSpace(reviewNote)
	switch status {
	case AffiliateWithdrawalStatusApproved, AffiliateWithdrawalStatusRejected, AffiliateWithdrawalStatusPaid, AffiliateWithdrawalStatusPartial:
	default:
		return nil, errors.New("invalid withdrawal status")
	}
	if status == AffiliateWithdrawalStatusRejected && reviewNote == "" {
		return nil, errors.New("review note is required when rejecting a withdrawal")
	}
	payment := status == AffiliateWithdrawalStatusPaid || status == AffiliateWithdrawalStatusPartial
	if paidAmount != nil && (!payment || *paidAmount <= 0 || *paidAmount > common.MaxWalletQuota) {
		return nil, common.NewMessage("Enter a valid amount")
	}

	var withdrawal AffiliateWithdrawal
	var walletCredit int
	err := DB.Transaction(func(tx *gorm.DB) error {
		if err := lockForUpdate(tx).First(&withdrawal, withdrawalId).Error; err != nil {
			return err
		}
		if withdrawal.Status != AffiliateWithdrawalStatusPending && withdrawal.Status != AffiliateWithdrawalStatusApproved {
			return errors.New("withdrawal already finalized")
		}
		if withdrawal.Amount <= 0 || withdrawal.Amount > common.MaxWalletQuota || withdrawal.PaidAmount != 0 ||
			(paidAmount != nil && *paidAmount > withdrawal.Amount) {
			return common.NewMessage("Enter a valid amount")
		}
		if status == AffiliateWithdrawalStatusPartial && (paidAmount == nil || *paidAmount >= withdrawal.Amount) {
			return common.NewMessage("Enter a valid amount")
		}
		if payment {
			withdrawal.PaidAmount = withdrawal.Amount
			if paidAmount != nil && *paidAmount < withdrawal.Amount {
				withdrawal.PaidAmount = *paidAmount
				status = AffiliateWithdrawalStatusPartial
			}
		}
		withdrawal.Status = status
		withdrawal.fillSettlementAmounts()
		var user User
		if err := lockForUpdate(tx).First(&user, withdrawal.UserId).Error; err != nil {
			return err
		}
		if err := releaseAffiliateCommissions(tx, &user, common.GetTimestamp()); err != nil {
			return err
		}
		if status != AffiliateWithdrawalStatusRejected && user.AffDebtQuota > 0 {
			return errors.New("affiliate refund debt must be settled before withdrawal")
		}

		if withdrawal.ReturnedAmount > 0 {
			if err := creditAvailableAffiliate(&user, withdrawal.ReturnedAmount); err != nil {
				return err
			}
			if err := saveAffiliateBalances(tx, &user); err != nil {
				return err
			}
		}
		if withdrawal.PaidAmount > 0 {
			normalizedAccountType, err := normalizeAffiliateWithdrawalAccountType(withdrawal.AccountType)
			if err != nil {
				return err
			}
			if normalizedAccountType == AffiliateWithdrawalAccountTypeBalance {
				walletCredit = withdrawal.PaidAmount
				if err := creditTopUpQuota(tx, withdrawal.UserId, walletCredit, nil); err != nil {
					return err
				}
			}
		}

		withdrawal.ReviewerId = reviewerId
		// A later payment without a new note keeps the approval message.
		if reviewNote != "" {
			withdrawal.ReviewNote = reviewNote
		}
		withdrawal.ProcessedAt = common.GetTimestamp()
		return tx.Save(&withdrawal).Error
	})
	if err != nil {
		return nil, err
	}

	if walletCredit > 0 {
		syncCreditUserQuotaCache(withdrawal.UserId, walletCredit, "affiliate withdrawal")
		common.NotifyConsoleUser(withdrawal.UserId, common.ConsoleBalance)
	}
	RecordLog(withdrawal.UserId, LogTypeSystem, fmt.Sprintf("affiliate withdrawal #%d: %s, requested %s, paid %s, returned %s",
		withdrawal.Id, withdrawal.Status, logger.LogQuota(withdrawal.Amount), logger.LogQuota(withdrawal.PaidAmount), logger.LogQuota(withdrawal.ReturnedAmount)))
	return &withdrawal, nil
}
