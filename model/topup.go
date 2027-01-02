package model

import (
	"errors"
	"fmt"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/shopspring/decimal"
	"gorm.io/gorm"
)

type TopUp struct {
	Id                int     `json:"id"`
	UserId            int     `json:"user_id" gorm:"index"`
	Username          string  `json:"username,omitempty" gorm:"-:all"`
	DisplayName       string  `json:"display_name,omitempty" gorm:"-:all"`
	Email             string  `json:"email,omitempty" gorm:"-:all"`
	UserGroup         string  `json:"user_group,omitempty" gorm:"-:all"`
	Amount            int64   `json:"amount"`
	Money             float64 `json:"money"`
	PaidCurrency      string  `json:"paid_currency" gorm:"type:varchar(3);default:''"`
	PaidAmountCents   int64   `json:"paid_amount_cents" gorm:"default:0"`
	TradeNo           string  `json:"trade_no" gorm:"unique;type:varchar(255);index"`
	PaymentOrderNo    string  `json:"payment_order_no" gorm:"type:varchar(255);default:'';index"`
	PaymentMethod     string  `json:"payment_method" gorm:"type:varchar(50)"`
	PaymentProvider   string  `json:"payment_provider" gorm:"type:varchar(50);default:''"`
	GroupSnapshot     string  `json:"group_snapshot" gorm:"type:varchar(64);default:'';index"`
	ClientIP          string  `json:"client_ip" gorm:"type:varchar(64);default:''"`
	DeviceFingerprint string  `json:"device_fingerprint" gorm:"type:varchar(128);default:'';index"`
	GiftAmount        int64   `json:"gift_amount" gorm:"default:0"`
	CreditAmount      int64   `json:"credit_amount" gorm:"default:0"`
	CreditedQuota     int     `json:"credited_quota" gorm:"default:0"`
	RefundedCents     int64   `json:"refunded_cents" gorm:"default:0"`
	RefundedQuota     int     `json:"refunded_quota" gorm:"default:0"`
	FeeDeductMode     bool    `json:"fee_deduct_mode"`
	CreateTime        int64   `json:"create_time"`
	CompleteTime      int64   `json:"complete_time"`
	Status            string  `json:"status"`

	affiliateCommissionForEmail *AffiliateCommissionRecord `gorm:"-"`
}

const (
	PaymentMethodStripe       = "stripe"
	PaymentMethodCreem        = "creem"
	PaymentMethodWaffo        = "waffo"
	PaymentMethodWaffoPancake = "waffo_pancake"
	PaymentMethodBalance      = "balance"
)

const (
	PaymentProviderEpay         = "epay"
	PaymentProviderStripe       = "stripe"
	PaymentProviderCreem        = "creem"
	PaymentProviderWaffo        = "waffo"
	PaymentProviderWaffoPancake = "waffo_pancake"
	PaymentProviderCrypto       = "crypto"
	PaymentProviderBalance      = "balance"
)

var (
	ErrPaymentMethodMismatch    = errors.New("payment method mismatch")
	ErrTopUpNotFound            = errors.New("topup not found")
	ErrTopUpStatusInvalid       = errors.New("topup status invalid")
	ErrInvalidTopUpQuota        = errors.New("invalid topup quota")
	ErrTopUpQuotaLimitExceeded  = errors.New("top-up quota limit exceeded")
	ErrWalletQuotaLimitExceeded = errors.New("wallet quota limit exceeded")
)

func topUpQuotaMaxCurrent(creditedQuota int) (int, error) {
	if creditedQuota <= 0 || creditedQuota > common.MaxWalletQuota {
		return 0, ErrInvalidTopUpQuota
	}
	return common.MaxWalletQuota - creditedQuota, nil
}

// ValidateTopUpQuotaCapacity is the pre-payment check. Settlement repeats the
// same condition atomically because the wallet can change after checkout.
func ValidateTopUpQuotaCapacity(userID int, creditedQuota int) error {
	maxCurrentQuota, err := topUpQuotaMaxCurrent(creditedQuota)
	if err != nil {
		return err
	}

	var user User
	if err := DB.Select("quota").Where("id = ?", userID).First(&user).Error; err != nil {
		return err
	}
	if user.Quota > maxCurrentQuota {
		return ErrTopUpQuotaLimitExceeded
	}
	return nil
}

func creditTopUpQuota(tx *gorm.DB, userID int, quota int, fields map[string]interface{}) error {
	maxCurrentQuota, err := topUpQuotaMaxCurrent(quota)
	if err != nil {
		return err
	}
	updates := make(map[string]interface{}, len(fields)+1)
	for key, value := range fields {
		updates[key] = value
	}
	updates["quota"] = gorm.Expr("quota + ?", quota)
	result := tx.Model(&User{}).
		Where("id = ? AND quota <= ?", userID, maxCurrentQuota).
		Updates(updates)
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 1 {
		return nil
	}

	var count int64
	if err := tx.Model(&User{}).Where("id = ?", userID).Count(&count).Error; err != nil {
		return err
	}
	if count == 0 {
		return gorm.ErrRecordNotFound
	}
	return ErrTopUpQuotaLimitExceeded
}

func (topUp *TopUp) Insert() error {
	var err error
	err = DB.Create(topUp).Error
	return err
}

func (topUp *TopUp) Update() error {
	var err error
	err = DB.Save(topUp).Error
	return err
}

func GetTopUpById(id int) *TopUp {
	var topUp *TopUp
	var err error
	err = DB.Where("id = ?", id).First(&topUp).Error
	if err != nil {
		return nil
	}
	return topUp
}

func GetTopUpByTradeNo(tradeNo string) *TopUp {
	var topUp *TopUp
	var err error
	err = DB.Where("trade_no = ?", tradeNo).First(&topUp).Error
	if err != nil {
		return nil
	}
	return topUp
}

func GetTopUpByPaymentOrderNo(paymentOrderNo string) *TopUp {
	paymentOrderNo = strings.TrimSpace(paymentOrderNo)
	if paymentOrderNo == "" {
		return nil
	}
	var topUp TopUp
	if err := DB.Where("payment_order_no = ?", paymentOrderNo).First(&topUp).Error; err != nil {
		return nil
	}
	return &topUp
}

func (topUp *TopUp) GetCreditDisplayAmount() int64 {
	if topUp == nil {
		return 0
	}
	if topUp.CreditAmount > 0 {
		return topUp.CreditAmount
	}
	if topUp.GiftAmount > 0 {
		return topUp.Amount + topUp.GiftAmount
	}
	return topUp.Amount
}

func (topUp *TopUp) GetQuotaToAdd() int {
	if topUp == nil {
		return 0
	}
	if topUp.PaymentProvider == PaymentProviderCrypto {
		return topUp.CreditedQuota
	}
	var credit decimal.Decimal
	if topUp.PaymentMethod == PaymentMethodCreem {
		credit = decimal.NewFromInt(topUp.GetCreditDisplayAmount())
	} else if topUp.CreditAmount > 0 {
		credit = decimal.NewFromInt(topUp.CreditAmount).Mul(decimal.NewFromFloat(common.QuotaPerUnit))
	} else if topUp.PaymentMethod == PaymentMethodStripe {
		credit = decimal.NewFromFloat(topUp.Money).Mul(decimal.NewFromFloat(common.QuotaPerUnit))
	} else {
		credit = decimal.NewFromInt(topUp.Amount).Mul(decimal.NewFromFloat(common.QuotaPerUnit))
	}
	// Preserve the existing truncation convention, but reject oversized credit
	// instead of wrapping or silently granting a smaller, saturated amount.
	quota, err := common.WalletQuotaFromDecimalStrict(credit.Truncate(0))
	if err != nil || quota <= 0 {
		return 0
	}
	return quota
}

func BuildTopUpStoredCredit(amount int64, group string) (int64, int64, int64) {
	storedAmount := normalizeTopUpStoredAmount(amount)
	if storedAmount <= 0 {
		return 0, 0, 0
	}
	giftAmount := getStoredGiftAmount(amount, normalizeTopUpGroup(group))
	if giftAmount < 0 || storedAmount > common.MaxWalletQuota || giftAmount > common.MaxWalletQuota-storedAmount {
		return 0, 0, 0
	}
	return storedAmount, giftAmount, storedAmount + giftAmount
}

func UpdatePendingTopUpStatus(tradeNo string, expectedPaymentProvider string, targetStatus string) error {
	if tradeNo == "" {
		return errors.New("payment order number not provided")
	}

	refCol := "`trade_no`"
	if common.UsingMainDatabase(common.DatabaseTypePostgreSQL) {
		refCol = `"trade_no"`
	}

	return DB.Transaction(func(tx *gorm.DB) error {
		topUp := &TopUp{}
		if err := lockForUpdate(tx).Where(refCol+" = ?", tradeNo).First(topUp).Error; err != nil {
			return ErrTopUpNotFound
		}
		if expectedPaymentProvider != "" && topUp.PaymentProvider != expectedPaymentProvider {
			return ErrPaymentMethodMismatch
		}
		if topUp.Status != common.TopUpStatusPending {
			return ErrTopUpStatusInvalid
		}

		topUp.Status = targetStatus
		return tx.Save(topUp).Error
	})
}

func Recharge(referenceId string, customerId string, callerIp string, receipts ...TopUpPaidReceipt) (err error) {
	if referenceId == "" {
		return errors.New("未提供支付单号")
	}

	var quotaToAdd int
	topUp := &TopUp{}

	refCol := "`trade_no`"
	if common.UsingMainDatabase(common.DatabaseTypePostgreSQL) {
		refCol = `"trade_no"`
	}

	err = DB.Transaction(func(tx *gorm.DB) error {
		err := lockForUpdate(tx).Where(refCol+" = ?", referenceId).First(topUp).Error
		if err != nil {
			return errors.New("充值订单不存在")
		}

		if topUp.PaymentProvider != PaymentProviderStripe {
			return ErrPaymentMethodMismatch
		}
		setTopUpPaidReceipt(topUp, receipts)

		if topUp.Status != common.TopUpStatusPending {
			return errors.New("充值订单状态错误")
		}

		quotaToAdd, err = applyCurrentGroupTopUpCredit(tx, topUp, "")
		if err != nil || quotaToAdd <= 0 {
			if err == nil {
				err = errors.New("invalid topup quota")
			}
			return err
		}

		topUp.CompleteTime = common.GetTimestamp()
		topUp.Status = common.TopUpStatusSuccess
		err = tx.Save(topUp).Error
		if err != nil {
			return err
		}

		err = creditTopUpWithAffiliate(tx, topUp, quotaToAdd, map[string]interface{}{"stripe_customer": customerId})
		if err != nil {
			return err
		}

		return nil
	})

	if err != nil {
		common.SysError("topup failed: " + err.Error())
		return errors.New("充值失败，请稍后重试")
	}
	notifyTopUpEmailAfterCommit(topUp, quotaToAdd)

	content := fmt.Sprintf("使用在线充值成功，充值金额: %v，支付金额：%d", logger.FormatQuota(quotaToAdd), topUp.Amount)
	syncCreditUserQuotaCache(topUp.UserId, quotaToAdd, "top-up")
	common.NotifyConsoleUser(topUp.UserId, common.ConsoleBalance, common.ConsoleMessages)
	RecordTopupOperationLog(topUp.UserId, content, callerIp, topUp.PaymentMethod, PaymentMethodStripe, "topup.success", map[string]interface{}{
		"quota":  logger.FormatQuota(quotaToAdd),
		"amount": fmt.Sprintf("%d", topUp.Amount),
		"method": topUp.PaymentMethod,
	})

	return nil
}

// RechargeEpay completes an EasyPay top-up atomically. The order's stored
// amount is converted from the checkout group to the current user group at
// settlement, so changing group cannot recalculate the order from paid money.
func RechargeEpay(tradeNo string, actualPaymentMethod string, callerIP string, receipts ...TopUpPaidReceipt) (int, error) {
	return rechargeOnlineProvider(tradeNo, actualPaymentMethod, callerIP, PaymentProviderEpay, receipts...)
}

func rechargeOnlineProvider(tradeNo string, actualPaymentMethod string, callerIP string, provider string, receipts ...TopUpPaidReceipt) (int, error) {
	if strings.TrimSpace(tradeNo) == "" {
		return 0, errors.New("未提供支付单号")
	}

	var quotaToAdd int
	var userID int
	var payMoney float64
	var paymentMethod string
	var completedTopUp *TopUp
	refCol := "`trade_no`"
	if common.UsingMainDatabase(common.DatabaseTypePostgreSQL) {
		refCol = `"trade_no"`
	}

	err := DB.Transaction(func(tx *gorm.DB) error {
		topUp := &TopUp{}
		if err := lockForUpdate(tx).Where(refCol+" = ?", tradeNo).First(topUp).Error; err != nil {
			return ErrTopUpNotFound
		}
		if topUp.PaymentProvider != provider {
			return ErrPaymentMethodMismatch
		}
		setTopUpPaidReceipt(topUp, receipts)
		if topUp.Status != common.TopUpStatusPending {
			return ErrTopUpStatusInvalid
		}
		if method := strings.TrimSpace(actualPaymentMethod); method != "" {
			topUp.PaymentMethod = method
		}
		var creditErr error
		quotaToAdd, creditErr = applyCurrentGroupTopUpCredit(tx, topUp, "")
		if creditErr != nil {
			return creditErr
		}
		if quotaToAdd <= 0 {
			return ErrInvalidTopUpQuota
		}
		topUp.CompleteTime = common.GetTimestamp()
		topUp.Status = common.TopUpStatusSuccess
		if err := tx.Save(topUp).Error; err != nil {
			return err
		}
		if err := creditTopUpWithAffiliate(tx, topUp, quotaToAdd, nil); err != nil {
			return err
		}
		completedTopUp = topUp
		userID = topUp.UserId
		payMoney = topUp.Money
		paymentMethod = topUp.PaymentMethod
		return nil
	})
	if err != nil {
		return 0, err
	}
	notifyTopUpEmailAfterCommit(completedTopUp, quotaToAdd)

	content := fmt.Sprintf("使用在线充值成功，充值金额: %v，支付金额：%f", logger.LogQuota(quotaToAdd), payMoney)
	syncCreditUserQuotaCache(userID, quotaToAdd, "top-up")
	common.NotifyConsoleUser(userID, common.ConsoleBalance, common.ConsoleMessages)
	RecordTopupOperationLog(userID, content, callerIP, paymentMethod, provider, "topup.success", map[string]interface{}{
		"quota":  logger.LogQuota(quotaToAdd),
		"amount": fmt.Sprintf("%.2f", payMoney),
		"method": paymentMethod,
	})
	return quotaToAdd, nil
}

// topUpQueryWindowSeconds 限制充值记录查询的时间窗口（秒）。
const topUpQueryWindowSeconds int64 = 30 * 24 * 60 * 60

// topUpQueryCutoff 返回允许查询的最早 create_time（秒级 Unix 时间戳）。
func topUpQueryCutoff() int64 {
	return common.GetTimestamp() - topUpQueryWindowSeconds
}

func fillTopUpUsernames(tx *gorm.DB, topups []*TopUp) error {
	if len(topups) == 0 {
		return nil
	}
	userIdMap := make(map[int]struct{}, len(topups))
	userIds := make([]int, 0, len(topups))
	for _, topUp := range topups {
		if topUp == nil || topUp.UserId <= 0 {
			continue
		}
		if _, ok := userIdMap[topUp.UserId]; ok {
			continue
		}
		userIdMap[topUp.UserId] = struct{}{}
		userIds = append(userIds, topUp.UserId)
	}
	if len(userIds) == 0 {
		return nil
	}
	type userNameRow struct {
		Id          int
		Username    string
		DisplayName string
		Email       string
		Group       string
	}
	var rows []userNameRow
	if err := tx.Unscoped().Model(&User{}).
		Select("id", "username", "display_name", "email", commonGroupCol).
		Where("id IN ?", userIds).
		Find(&rows).Error; err != nil {
		return err
	}
	userMap := make(map[int]userNameRow, len(rows))
	for _, row := range rows {
		userMap[row.Id] = row
	}
	for _, topUp := range topups {
		if topUp == nil {
			continue
		}
		if row, ok := userMap[topUp.UserId]; ok {
			topUp.Username = row.Username
			topUp.DisplayName = row.DisplayName
			topUp.Email = row.Email
			topUp.UserGroup = normalizeTopUpGroup(row.Group)
		}
	}
	return nil
}

func GetUserTopUps(userId int, pageInfo *common.PageInfo) (topups []*TopUp, total int64, err error) {
	// Start transaction
	tx := DB.Begin()
	if tx.Error != nil {
		return nil, 0, tx.Error
	}
	defer func() {
		if r := recover(); r != nil {
			tx.Rollback()
		}
	}()

	// Get total count within transaction
	err = tx.Model(&TopUp{}).Where("user_id = ?", userId).Count(&total).Error
	if err != nil {
		tx.Rollback()
		return nil, 0, err
	}

	// Get paginated topups within same transaction
	err = tx.Where("user_id = ?", userId).Order("id desc").Limit(pageInfo.GetPageSize()).Offset(pageInfo.GetStartIdx()).Find(&topups).Error
	if err != nil {
		tx.Rollback()
		return nil, 0, err
	}
	if err = fillTopUpUsernames(tx, topups); err != nil {
		tx.Rollback()
		return nil, 0, err
	}

	// Commit transaction
	if err = tx.Commit().Error; err != nil {
		return nil, 0, err
	}

	return topups, total, nil
}

// GetAllTopUps 获取全平台的充值记录（管理员使用，不限制时间窗口）
func GetAllTopUps(pageInfo *common.PageInfo) (topups []*TopUp, total int64, err error) {
	tx := DB.Begin()
	if tx.Error != nil {
		return nil, 0, tx.Error
	}
	defer func() {
		if r := recover(); r != nil {
			tx.Rollback()
		}
	}()

	if err = tx.Model(&TopUp{}).Count(&total).Error; err != nil {
		tx.Rollback()
		return nil, 0, err
	}

	if err = tx.Order("id desc").Limit(pageInfo.GetPageSize()).Offset(pageInfo.GetStartIdx()).Find(&topups).Error; err != nil {
		tx.Rollback()
		return nil, 0, err
	}
	if err = fillTopUpUsernames(tx, topups); err != nil {
		tx.Rollback()
		return nil, 0, err
	}

	if err = tx.Commit().Error; err != nil {
		return nil, 0, err
	}

	return topups, total, nil
}

// searchTopUpCountHardLimit 搜索充值记录时 COUNT 的安全上限，
// 防止对超大表执行无界 COUNT 触发 DoS。
const searchTopUpCountHardLimit = 10000

// SearchUserTopUps 按订单号搜索某用户的充值记录
func SearchUserTopUps(userId int, keyword string, pageInfo *common.PageInfo) (topups []*TopUp, total int64, err error) {
	tx := DB.Begin()
	if tx.Error != nil {
		return nil, 0, tx.Error
	}
	defer func() {
		if r := recover(); r != nil {
			tx.Rollback()
		}
	}()

	query := tx.Model(&TopUp{}).Where("user_id = ?", userId)
	if keyword != "" {
		pattern, perr := sanitizeLikePattern(keyword)
		if perr != nil {
			tx.Rollback()
			return nil, 0, perr
		}
		query = query.Where("trade_no LIKE ? ESCAPE '!'", pattern)
	}

	if err = query.Limit(searchTopUpCountHardLimit).Count(&total).Error; err != nil {
		tx.Rollback()
		common.SysError("failed to count search topups: " + err.Error())
		return nil, 0, errors.New("搜索充值记录失败")
	}

	if err = query.Order("id desc").Limit(pageInfo.GetPageSize()).Offset(pageInfo.GetStartIdx()).Find(&topups).Error; err != nil {
		tx.Rollback()
		common.SysError("failed to search topups: " + err.Error())
		return nil, 0, errors.New("搜索充值记录失败")
	}
	if err = fillTopUpUsernames(tx, topups); err != nil {
		tx.Rollback()
		return nil, 0, err
	}

	if err = tx.Commit().Error; err != nil {
		return nil, 0, err
	}
	return topups, total, nil
}

// SearchAllTopUps 按订单号搜索全平台充值记录（管理员使用，不限制时间窗口）
func SearchAllTopUps(keyword string, pageInfo *common.PageInfo) (topups []*TopUp, total int64, err error) {
	tx := DB.Begin()
	if tx.Error != nil {
		return nil, 0, tx.Error
	}
	defer func() {
		if r := recover(); r != nil {
			tx.Rollback()
		}
	}()

	query := tx.Model(&TopUp{})
	if keyword != "" {
		pattern, perr := sanitizeLikePattern(keyword)
		if perr != nil {
			tx.Rollback()
			return nil, 0, perr
		}
		matchingUsers := tx.Unscoped().Model(&User{}).
			Select("id").
			Where("username LIKE ? ESCAPE '!' OR display_name LIKE ? ESCAPE '!' OR email LIKE ? ESCAPE '!'", pattern, pattern, pattern)
		searchQuery := "trade_no LIKE ? ESCAPE '!' OR user_id IN (?)"
		searchArgs := []any{pattern, matchingUsers}
		if userID, parseErr := strconv.Atoi(strings.TrimSpace(keyword)); parseErr == nil && userID > 0 {
			searchQuery += " OR user_id = ?"
			searchArgs = append(searchArgs, userID)
		}
		query = query.Where(searchQuery, searchArgs...)
	}

	if err = query.Limit(searchTopUpCountHardLimit).Count(&total).Error; err != nil {
		tx.Rollback()
		common.SysError("failed to count search topups: " + err.Error())
		return nil, 0, errors.New("搜索充值记录失败")
	}

	if err = query.Order("id desc").Limit(pageInfo.GetPageSize()).Offset(pageInfo.GetStartIdx()).Find(&topups).Error; err != nil {
		tx.Rollback()
		common.SysError("failed to search topups: " + err.Error())
		return nil, 0, errors.New("搜索充值记录失败")
	}
	if err = fillTopUpUsernames(tx, topups); err != nil {
		tx.Rollback()
		return nil, 0, err
	}

	if err = tx.Commit().Error; err != nil {
		return nil, 0, err
	}
	return topups, total, nil
}

func DeleteOldPendingTopUps(userId int, beforeTime int64) (int64, error) {
	if beforeTime <= 0 {
		return 0, errors.New("invalid cleanup time")
	}
	query := DB.Where("status != ? AND create_time < ?", common.TopUpStatusSuccess, beforeTime)
	if userId > 0 {
		query = query.Where("user_id = ?", userId)
	}
	result := query.Delete(&TopUp{})
	if result.Error != nil {
		return 0, result.Error
	}
	return result.RowsAffected, nil
}

// ManualCompleteTopUp 管理员手动完成订单并给用户充值
func applyPaymentOrderNo(topUp *TopUp, paymentOrderNo string) {
	if topUp == nil {
		return
	}
	if paymentOrderNo = strings.TrimSpace(paymentOrderNo); paymentOrderNo != "" {
		topUp.PaymentOrderNo = paymentOrderNo
	}
}

func normalizeTopUpGroup(group string) string {
	if group = strings.TrimSpace(group); group != "" {
		return group
	}
	return "default"
}

func getTopUpCurrentUserGroup(tx *gorm.DB, userID int) (string, error) {
	if tx == nil || userID <= 0 {
		return "default", nil
	}
	user := &User{}
	if err := lockForUpdate(tx).Model(&User{}).Select(commonGroupCol).Where("id = ?", userID).Take(user).Error; err != nil {
		return "", err
	}
	return normalizeTopUpGroup(user.Group), nil
}

func normalizeTopUpStoredAmount(amount int64) int64 {
	if amount <= 0 {
		return 0
	}
	if operation_setting.GetQuotaDisplayType() == operation_setting.QuotaDisplayTypeTokens {
		return decimal.NewFromInt(amount).Div(decimal.NewFromFloat(common.QuotaPerUnit)).Round(0).IntPart()
	}
	return amount
}

func normalizeTopUpPayAmount(amount decimal.Decimal) decimal.Decimal {
	if operation_setting.GetQuotaDisplayType() == operation_setting.QuotaDisplayTypeTokens {
		return amount.Div(decimal.NewFromFloat(common.QuotaPerUnit))
	}
	return amount
}

func getEffectiveTopUpGroupRatio(group string) float64 {
	ratio := common.GetTopupGroupRatio(group)
	if ratio <= 0 {
		return 1
	}
	return ratio
}

func getConfiguredTopUpPayMoney(amount int64, group string) (decimal.Decimal, bool) {
	paymentSetting := operation_setting.GetPaymentSetting()
	_, _, override, hasOverride := paymentSetting.ResolveTopUpAmount(amount, group)
	if hasOverride && override.DiscountedPrice != nil && *override.DiscountedPrice > 0 {
		return normalizeTopUpPayAmount(decimal.NewFromFloat(*override.DiscountedPrice)), true
	}
	return decimal.Zero, false
}

func getTopUpPayMoney(amount int64, group string) decimal.Decimal {
	paymentSetting := operation_setting.GetPaymentSetting()
	baseAmount, effectiveAmount, _, _ := paymentSetting.ResolveTopUpAmount(amount, group)
	if payMoney, ok := getConfiguredTopUpPayMoney(amount, group); ok {
		return payMoney
	}
	dAmount := decimal.NewFromInt(effectiveAmount)
	if operation_setting.GetQuotaDisplayType() == operation_setting.QuotaDisplayTypeTokens {
		dAmount = dAmount.Div(decimal.NewFromFloat(common.QuotaPerUnit))
	}
	return dAmount.
		Mul(decimal.NewFromFloat(operation_setting.Price)).
		Mul(decimal.NewFromFloat(getEffectiveTopUpGroupRatio(group))).
		Mul(decimal.NewFromFloat(paymentSetting.GetTopUpDiscount(baseAmount, group)))
}

func getStoredGiftAmount(amount int64, group string) int64 {
	return normalizeTopUpStoredAmount(operation_setting.GetPaymentSetting().GetGiftForGroup(amount, group))
}

func getCurrentGroupPresetTopUpCreditByMoney(paidMoney decimal.Decimal, group string) (amount int64, giftAmount int64, creditAmount int64, ok bool) {
	paymentSetting := operation_setting.GetPaymentSetting()
	candidates := make(map[int64]struct{}, len(paymentSetting.AmountOptions))
	for _, amountOption := range paymentSetting.AmountOptions {
		if amountOption <= 0 {
			continue
		}
		effectiveAmount := paymentSetting.GetAmountForGroup(int64(amountOption), group)
		if effectiveAmount > 0 {
			candidates[effectiveAmount] = struct{}{}
		}
	}
	for baseAmount, override := range paymentSetting.GroupAmountOverrides[strings.TrimSpace(group)] {
		if baseAmount <= 0 {
			continue
		}
		effectiveAmount := int64(baseAmount)
		if override.Amount != nil && *override.Amount > 0 {
			effectiveAmount = *override.Amount
		}
		if effectiveAmount > 0 {
			candidates[effectiveAmount] = struct{}{}
		}
	}
	for effectiveAmount := range candidates {
		if !getTopUpPayMoney(effectiveAmount, group).Round(2).Equal(paidMoney.Round(2)) {
			continue
		}
		storedAmount := normalizeTopUpStoredAmount(effectiveAmount)
		storedGift := getStoredGiftAmount(effectiveAmount, group)
		storedCredit := storedAmount + storedGift
		if storedCredit <= 0 || (ok && storedCredit >= creditAmount) {
			continue
		}
		amount, giftAmount, creditAmount, ok = storedAmount, storedGift, storedCredit, true
	}
	return
}

func getCurrentGroupCustomTopUpCreditByMoney(paidMoney decimal.Decimal, group string) (int64, error) {
	if operation_setting.Price <= 0 {
		return 0, errors.New("invalid topup price")
	}
	creditAmount := paidMoney.Div(decimal.NewFromFloat(operation_setting.Price)).Div(decimal.NewFromFloat(getEffectiveTopUpGroupRatio(group))).Round(0).IntPart()
	if creditAmount <= 0 {
		return 0, errors.New("invalid topup quota")
	}
	return creditAmount, nil
}

func applyCurrentGroupTopUpCredit(tx *gorm.DB, topUp *TopUp, paidMoneyOverride string) (int, error) {
	if topUp == nil {
		return 0, errors.New("topup order not found")
	}
	currentGroup, err := getTopUpCurrentUserGroup(tx, topUp.UserId)
	if err != nil {
		return 0, err
	}
	// Fixed-quota products preserve the credit selected at checkout. If the
	// user changes group before payment, translate the stored credit with the
	// configured top-up group ratio. Ordinary gateway orders are recalculated
	// from paid money below using the user's current group.
	if topUp.PaymentMethod == PaymentMethodCreem || topUp.PaymentMethod == PaymentMethodWaffoPancake || topUp.FeeDeductMode {
		orderGroup := normalizeTopUpGroup(topUp.GroupSnapshot)
		creditedAmount, err := common.ScaleAmountByTopupGroupPayRatio(
			topUp.GetCreditDisplayAmount(), orderGroup, currentGroup,
		)
		if err != nil {
			return 0, err
		}
		if creditedAmount <= 0 {
			return 0, errors.New("invalid topup quota")
		}
		topUp.GroupSnapshot = orderGroup
		topUp.CreditAmount = creditedAmount
		if creditedAmount > topUp.Amount {
			topUp.GiftAmount = creditedAmount - topUp.Amount
		} else {
			topUp.GiftAmount = 0
		}
		quotaToAdd := topUp.GetQuotaToAdd()
		if quotaToAdd <= 0 {
			return 0, errors.New("invalid topup quota")
		}
		topUp.CreditedQuota = quotaToAdd
		return quotaToAdd, nil
	}
	paidMoney := decimal.NewFromFloat(topUp.Money)
	if strings.TrimSpace(paidMoneyOverride) != "" {
		paidMoney, err = decimal.NewFromString(strings.TrimSpace(paidMoneyOverride))
		if err != nil {
			return 0, errors.New("invalid paid money")
		}
	}
	amount, giftAmount, creditAmount, ok := getCurrentGroupPresetTopUpCreditByMoney(paidMoney, currentGroup)
	if !ok {
		creditAmount, err = getCurrentGroupCustomTopUpCreditByMoney(paidMoney, currentGroup)
		if err != nil {
			return 0, err
		}
		amount = creditAmount
		giftAmount = 0
	}
	topUp.GroupSnapshot = normalizeTopUpGroup(topUp.GroupSnapshot)
	topUp.Amount = amount
	topUp.GiftAmount = giftAmount
	topUp.CreditAmount = creditAmount
	quotaToAdd := topUp.GetQuotaToAdd()
	if quotaToAdd <= 0 {
		return 0, errors.New("invalid topup quota")
	}
	topUp.CreditedQuota = quotaToAdd
	return quotaToAdd, nil
}

func ManualCompleteTopUp(tradeNo string, callerIp string) error {
	if tradeNo == "" {
		return errors.New("未提供订单号")
	}

	refCol := "`trade_no`"
	if common.UsingMainDatabase(common.DatabaseTypePostgreSQL) {
		refCol = `"trade_no"`
	}

	var userId int
	var quotaToAdd int
	var payMoney float64
	var paymentMethod string
	var completedTopUp *TopUp

	err := DB.Transaction(func(tx *gorm.DB) error {
		topUp := &TopUp{}
		// 行级锁，避免并发补单
		if err := lockForUpdate(tx).Where(refCol+" = ?", tradeNo).First(topUp).Error; err != nil {
			return errors.New("充值订单不存在")
		}

		// 幂等处理：已成功直接返回
		if topUp.Status == common.TopUpStatusSuccess {
			return nil
		}

		if topUp.Status != common.TopUpStatusPending {
			return errors.New("订单状态不是待支付，无法补单")
		}

		// 计算应充值额度：
		// - Stripe 订单：Money 代表经分组倍率换算后的美元数量，直接 * QuotaPerUnit
		// - 其他订单（如易支付）：Amount 为美元数量，* QuotaPerUnit
		var creditErr error
		quotaToAdd, creditErr = applyCurrentGroupTopUpCredit(tx, topUp, "")
		if creditErr != nil {
			return creditErr
		}
		if quotaToAdd <= 0 {
			return errors.New("无效的充值额度")
		}

		// 标记完成
		topUp.CompleteTime = common.GetTimestamp()
		topUp.Status = common.TopUpStatusSuccess
		if err := tx.Save(topUp).Error; err != nil {
			return err
		}

		// 增加用户额度（立即写库，保持一致性）
		if err := creditTopUpWithAffiliate(tx, topUp, quotaToAdd, nil); err != nil {
			return err
		}
		completedTopUp = topUp

		userId = topUp.UserId
		payMoney = topUp.Money
		paymentMethod = topUp.PaymentMethod
		return nil
	})

	if err != nil {
		return err
	}
	if completedTopUp == nil {
		// An earlier callback already settled this order.
		return nil
	}
	notifyTopUpEmailAfterCommit(completedTopUp, quotaToAdd)

	// 事务外记录日志，避免阻塞
	content := fmt.Sprintf("管理员补单成功，充值金额: %v，支付金额：%f", logger.FormatQuota(quotaToAdd), payMoney)
	syncCreditUserQuotaCache(userId, quotaToAdd, "top-up")
	common.NotifyConsoleUser(userId, common.ConsoleBalance, common.ConsoleMessages)
	RecordTopupOperationLog(userId, content, callerIp, paymentMethod, "admin", "topup.manual", map[string]interface{}{
		"quota":  logger.FormatQuota(quotaToAdd),
		"amount": fmt.Sprintf("%.2f", payMoney),
		"method": paymentMethod,
	})
	return nil
}
func RechargeCreem(referenceId string, customerEmail string, customerName string, callerIp string, receipts ...TopUpPaidReceipt) (err error) {
	if referenceId == "" {
		return errors.New("未提供支付单号")
	}

	var quotaToAdd int
	topUp := &TopUp{}

	refCol := "`trade_no`"
	if common.UsingMainDatabase(common.DatabaseTypePostgreSQL) {
		refCol = `"trade_no"`
	}

	err = DB.Transaction(func(tx *gorm.DB) error {
		err := lockForUpdate(tx).Where(refCol+" = ?", referenceId).First(topUp).Error
		if err != nil {
			return errors.New("充值订单不存在")
		}

		if topUp.PaymentProvider != PaymentProviderCreem {
			return ErrPaymentMethodMismatch
		}
		setTopUpPaidReceipt(topUp, receipts)

		if topUp.Status != common.TopUpStatusPending {
			return errors.New("充值订单状态错误")
		}

		topUp.CompleteTime = common.GetTimestamp()
		topUp.Status = common.TopUpStatusSuccess
		err = tx.Save(topUp).Error
		if err != nil {
			return err
		}

		// Creem 直接使用 Amount 作为充值额度（整数）

		// 构建更新字段，优先使用邮箱，如果邮箱为空则使用用户名
		quotaToAdd, err = applyCurrentGroupTopUpCredit(tx, topUp, "")
		if err != nil || quotaToAdd <= 0 {
			if err == nil {
				err = errors.New("invalid topup quota")
			}
			return err
		}

		updateFields := map[string]interface{}{}

		// 如果有客户邮箱，尝试更新用户邮箱（仅当用户邮箱为空时）
		if customerEmail != "" {
			// 先检查用户当前邮箱是否为空
			var user User
			err = tx.Where("id = ?", topUp.UserId).First(&user).Error
			if err != nil {
				return err
			}

			// 如果用户邮箱为空，则更新为支付时使用的邮箱
			if user.Email == "" {
				updateFields["email"] = customerEmail
			}
		}

		err = creditTopUpWithAffiliate(tx, topUp, quotaToAdd, updateFields)
		if err != nil {
			return err
		}

		return nil
	})

	if err != nil {
		common.SysError("creem topup failed: " + err.Error())
		return errors.New("充值失败，请稍后重试")
	}
	notifyTopUpEmailAfterCommit(topUp, quotaToAdd)

	content := fmt.Sprintf("使用Creem充值成功，充值额度: %v，支付金额：%.2f", quotaToAdd, topUp.Money)
	syncCreditUserQuotaCache(topUp.UserId, quotaToAdd, "top-up")
	common.NotifyConsoleUser(topUp.UserId, common.ConsoleBalance, common.ConsoleMessages)
	RecordTopupOperationLog(topUp.UserId, content, callerIp, topUp.PaymentMethod, PaymentMethodCreem, "topup.success", map[string]interface{}{
		"quota":  logger.FormatQuota(quotaToAdd),
		"amount": fmt.Sprintf("%.2f", topUp.Money),
		"method": topUp.PaymentMethod,
	})

	return nil
}

func RechargeWaffo(tradeNo string, callerIp string, receipts ...TopUpPaidReceipt) (err error) {
	if tradeNo == "" {
		return errors.New("未提供支付单号")
	}

	var quotaToAdd int
	topUp := &TopUp{}

	refCol := "`trade_no`"
	if common.UsingMainDatabase(common.DatabaseTypePostgreSQL) {
		refCol = `"trade_no"`
	}

	err = DB.Transaction(func(tx *gorm.DB) error {
		err := lockForUpdate(tx).Where(refCol+" = ?", tradeNo).First(topUp).Error
		if err != nil {
			return errors.New("充值订单不存在")
		}

		if topUp.PaymentProvider != PaymentProviderWaffo {
			return ErrPaymentMethodMismatch
		}
		setTopUpPaidReceipt(topUp, receipts)

		if topUp.Status == common.TopUpStatusSuccess {
			return nil // 幂等：已成功直接返回
		}

		if topUp.Status != common.TopUpStatusPending {
			return errors.New("充值订单状态错误")
		}

		var creditErr error
		quotaToAdd, creditErr = applyCurrentGroupTopUpCredit(tx, topUp, "")
		if creditErr != nil {
			return creditErr
		}
		if quotaToAdd <= 0 {
			return errors.New("无效的充值额度")
		}

		topUp.CompleteTime = common.GetTimestamp()
		topUp.Status = common.TopUpStatusSuccess
		if err := tx.Save(topUp).Error; err != nil {
			return err
		}

		if err := creditTopUpWithAffiliate(tx, topUp, quotaToAdd, nil); err != nil {
			return err
		}

		return nil
	})

	if err != nil {
		common.SysError("waffo topup failed: " + err.Error())
		return errors.New("充值失败，请稍后重试")
	}

	if quotaToAdd > 0 {
		notifyTopUpEmailAfterCommit(topUp, quotaToAdd)
		content := fmt.Sprintf("Waffo充值成功，充值额度: %v，支付金额: %.2f", logger.FormatQuota(quotaToAdd), topUp.Money)
		syncCreditUserQuotaCache(topUp.UserId, quotaToAdd, "top-up")
		common.NotifyConsoleUser(topUp.UserId, common.ConsoleBalance, common.ConsoleMessages)
		RecordTopupOperationLog(topUp.UserId, content, callerIp, topUp.PaymentMethod, PaymentMethodWaffo, "topup.success", map[string]interface{}{
			"quota":  logger.FormatQuota(quotaToAdd),
			"amount": fmt.Sprintf("%.2f", topUp.Money),
			"method": topUp.PaymentMethod,
		})
	}

	return nil
}

func RechargeWaffoPancake(tradeNo string, receipts ...TopUpPaidReceipt) (err error) {
	if tradeNo == "" {
		return errors.New("未提供支付单号")
	}

	var quotaToAdd int
	topUp := &TopUp{}

	refCol := "`trade_no`"
	if common.UsingMainDatabase(common.DatabaseTypePostgreSQL) {
		refCol = `"trade_no"`
	}

	err = DB.Transaction(func(tx *gorm.DB) error {
		err := lockForUpdate(tx).Where(refCol+" = ?", tradeNo).First(topUp).Error
		if err != nil {
			return errors.New("充值订单不存在")
		}

		if topUp.PaymentProvider != PaymentProviderWaffoPancake {
			return ErrPaymentMethodMismatch
		}
		setTopUpPaidReceipt(topUp, receipts)

		if topUp.Status == common.TopUpStatusSuccess {
			return nil
		}

		if topUp.Status != common.TopUpStatusPending {
			return errors.New("充值订单状态错误")
		}

		var creditErr error
		quotaToAdd, creditErr = applyCurrentGroupTopUpCredit(tx, topUp, "")
		if creditErr != nil {
			return creditErr
		}
		if quotaToAdd <= 0 {
			return errors.New("无效的充值额度")
		}

		topUp.CompleteTime = common.GetTimestamp()
		topUp.Status = common.TopUpStatusSuccess
		if err := tx.Save(topUp).Error; err != nil {
			return err
		}

		if err := creditTopUpWithAffiliate(tx, topUp, quotaToAdd, nil); err != nil {
			return err
		}

		return nil
	})

	if err != nil {
		common.SysError("waffo pancake topup failed: " + err.Error())
		return errors.New("充值失败，请稍后重试")
	}

	if quotaToAdd > 0 {
		notifyTopUpEmailAfterCommit(topUp, quotaToAdd)
		content := fmt.Sprintf("Waffo Pancake充值成功，充值额度: %v，支付金额: %.2f", logger.FormatQuota(quotaToAdd), topUp.Money)
		syncCreditUserQuotaCache(topUp.UserId, quotaToAdd, "top-up")
		common.NotifyConsoleUser(topUp.UserId, common.ConsoleBalance, common.ConsoleMessages)
		RecordTopupOperationLog(topUp.UserId, content, "", topUp.PaymentMethod, PaymentMethodWaffoPancake, "topup.success", map[string]interface{}{
			"quota":  logger.FormatQuota(quotaToAdd),
			"amount": fmt.Sprintf("%.2f", topUp.Money),
			"method": topUp.PaymentMethod,
		})
	}

	return nil
}
