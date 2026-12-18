package model

import (
	"bytes"
	"context"
	"encoding/csv"
	"errors"
	"fmt"
	"sort"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/logger"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type Redemption struct {
	Id              int            `json:"id"`
	UserId          int            `json:"user_id"`
	Key             string         `json:"key" gorm:"type:char(32);uniqueIndex"`
	Status          int            `json:"status" gorm:"default:1"`
	Name            string         `json:"name" gorm:"index"`
	Quota           int            `json:"quota" gorm:"default:100"`
	CreditedQuota   int            `json:"credited_quota" gorm:"default:0"`
	CreatedTime     int64          `json:"created_time" gorm:"bigint"`
	RedeemedTime    int64          `json:"redeemed_time" gorm:"bigint"`
	Count           int            `json:"count" gorm:"-:all"` // only for api request
	UsedUserId      int            `json:"used_user_id"`
	DeletedAt       gorm.DeletedAt `gorm:"index"`
	ExpiredTime     int64          `json:"expired_time" gorm:"bigint"`              // 过期时间，0 表示不过期
	RestrictionType int            `json:"restriction_type" gorm:"default:0;index"` // 0: unrestricted, 1: campaign limit
	Campaign        string         `json:"campaign" gorm:"type:varchar(80);default:'';index"`
	LimitDays       int            `json:"limit_days" gorm:"default:0"`
	BatchId         string         `json:"batch_id" gorm:"type:char(32);index"`
	StartsTime      int64          `json:"starts_time" gorm:"bigint;default:0"`
	BatchNote       string         `json:"batch_note" gorm:"type:varchar(255);default:''"`
	AllowedGroups   string         `json:"allowed_groups" gorm:"type:varchar(512);default:''"`
	MinCreatedTime  int64          `json:"min_created_time" gorm:"bigint;default:0"`
	MinBalance      int            `json:"min_balance" gorm:"default:0"`
	MinConsumption  int            `json:"min_consumption" gorm:"default:0"`
	AccountLimit    int            `json:"account_limit" gorm:"default:1"`
	IPLimit         int            `json:"ip_limit" gorm:"default:1"`
	DeviceLimit     int            `json:"device_limit" gorm:"default:1"`
	RiskReason      string         `json:"risk_reason" gorm:"type:varchar(255);default:''"`
	RevokedAt       int64          `json:"revoked_at" gorm:"bigint;default:0"`
	RevokedBy       int            `json:"revoked_by" gorm:"default:0"`
}

type RedemptionBatch struct {
	BatchId     string `json:"batch_id"`
	Name        string `json:"name"`
	Note        string `json:"note"`
	CreatorId   int    `json:"creator_id"`
	CreatedTime int64  `json:"created_time"`
	Total       int64  `json:"total"`
	Unused      int64  `json:"unused"`
	Used        int64  `json:"used"`
	Disabled    int64  `json:"disabled"`
	Expired     int64  `json:"expired"`
	RiskBlocked int64  `json:"risk_blocked"`
}

func GetRedemptionBatches() ([]RedemptionBatch, error) {
	now := common.GetTimestamp()
	var batches []RedemptionBatch
	err := DB.Model(&Redemption{}).
		Select("batch_id, MAX(name) AS name, MAX(batch_note) AS note, MAX(user_id) AS creator_id, MAX(created_time) AS created_time, COUNT(*) AS total, SUM(CASE WHEN status = ? AND (expired_time = 0 OR expired_time >= ?) THEN 1 ELSE 0 END) AS unused, SUM(CASE WHEN status = ? THEN 1 ELSE 0 END) AS used, SUM(CASE WHEN status = ? THEN 1 ELSE 0 END) AS disabled, SUM(CASE WHEN status = ? THEN 1 ELSE 0 END) AS risk_blocked, SUM(CASE WHEN status = ? AND expired_time != 0 AND expired_time < ? THEN 1 ELSE 0 END) AS expired",
			common.RedemptionCodeStatusEnabled, now, common.RedemptionCodeStatusUsed, common.RedemptionCodeStatusDisabled, common.RedemptionCodeStatusRiskBlocked, common.RedemptionCodeStatusEnabled, now).
		Where("batch_id <> ''").
		Group("batch_id").Order("MAX(created_time) DESC").Scan(&batches).Error
	return batches, err
}

func ExportRedemptionBatch(batchID string) ([]byte, error) {
	batchID = strings.TrimSpace(batchID)
	if len(batchID) != 32 {
		return nil, errors.New("invalid redemption batch")
	}
	var codes []Redemption
	if err := DB.Where("batch_id = ?", batchID).Order("id ASC").Limit(10001).Find(&codes).Error; err != nil {
		return nil, err
	}
	if len(codes) == 0 {
		return nil, gorm.ErrRecordNotFound
	}
	if len(codes) > 10000 {
		return nil, errors.New("redemption batch exceeds export limit")
	}
	var output bytes.Buffer
	writer := csv.NewWriter(&output)
	if err := writer.Write([]string{"id", "name", "code", "quota", "status", "created_time", "expired_time", "used_user_id", "redeemed_time"}); err != nil {
		return nil, err
	}
	for _, code := range codes {
		if err := writer.Write([]string{
			strconv.Itoa(code.Id), safeRedemptionCSVCell(code.Name), safeRedemptionCSVCell(code.Key), strconv.Itoa(code.Quota),
			strconv.Itoa(code.Status), strconv.FormatInt(code.CreatedTime, 10),
			strconv.FormatInt(code.ExpiredTime, 10), strconv.Itoa(code.UsedUserId),
			strconv.FormatInt(code.RedeemedTime, 10),
		}); err != nil {
			return nil, err
		}
	}
	writer.Flush()
	if err := writer.Error(); err != nil {
		return nil, err
	}
	return output.Bytes(), nil
}

func safeRedemptionCSVCell(value string) string {
	if value != "" && strings.ContainsRune("=+-@\t\r", rune(value[0])) {
		return "'" + value
	}
	return value
}

type RedemptionRestriction struct {
	ID        string `json:"id" gorm:"primaryKey;size:64"`
	ExpiresAt int64  `json:"expires_at" gorm:"bigint;index"`
	UsedCount int    `json:"used_count" gorm:"default:0"`
}

type RedemptionRiskEvent struct {
	ID                int    `json:"id" gorm:"primaryKey"`
	CreatedAt         int64  `json:"created_at" gorm:"bigint;index"`
	RedemptionID      int    `json:"redemption_id" gorm:"index"`
	BatchID           string `json:"batch_id" gorm:"type:char(32);index"`
	UserID            int    `json:"user_id" gorm:"index"`
	IPHash            string `json:"ip_hash" gorm:"type:varchar(128);index"`
	BrowserHash       string `json:"browser_hash" gorm:"type:varchar(128);index"`
	DeviceHash        string `json:"device_hash" gorm:"type:varchar(128);index"`
	Reason            string `json:"reason" gorm:"type:varchar(255)"`
	Successful        bool   `json:"successful" gorm:"default:false;index"`
	Allowed           bool   `json:"allowed" gorm:"default:false;index"`
	ReviewedBy        int    `json:"reviewed_by" gorm:"default:0"`
	ReviewedAt        int64  `json:"reviewed_at" gorm:"bigint;default:0"`
	AssociatedUserIDs []int  `json:"associated_user_ids" gorm:"-"`
}

type RedemptionWhitelist struct {
	ID           int    `json:"id" gorm:"primaryKey"`
	Campaign     string `json:"campaign" gorm:"type:varchar(80);uniqueIndex:idx_redemption_whitelist_identity,priority:1"`
	Kind         string `json:"kind" gorm:"type:varchar(16);uniqueIndex:idx_redemption_whitelist_identity,priority:2"`
	IdentityHash string `json:"identity_hash" gorm:"type:varchar(128);uniqueIndex:idx_redemption_whitelist_identity,priority:3"`
	Reason       string `json:"reason" gorm:"type:varchar(255)"`
	CreatedBy    int    `json:"created_by"`
	CreatedAt    int64  `json:"created_at" gorm:"bigint"`
}

type RedemptionIdentity struct {
	BrowserID         string
	IP                string
	DeviceFingerprint string
}

var ErrRedemptionCampaignLimit = errors.New("redemption campaign limit reached")
var ErrRedemptionIdentityRequired = errors.New("redemption device identity is required")

type RedemptionCampaignLimitError struct {
	Campaign string
	Account  bool
}

func (e *RedemptionCampaignLimitError) Error() string { return ErrRedemptionCampaignLimit.Error() }
func (e *RedemptionCampaignLimitError) Unwrap() error { return ErrRedemptionCampaignLimit }

func GetAllRedemptions(startIdx int, num int) (redemptions []*Redemption, total int64, err error) {
	// 开始事务
	tx := DB.Begin()
	if tx.Error != nil {
		return nil, 0, tx.Error
	}
	defer func() {
		if r := recover(); r != nil {
			tx.Rollback()
		}
	}()

	// 获取总数
	err = tx.Model(&Redemption{}).Count(&total).Error
	if err != nil {
		tx.Rollback()
		return nil, 0, err
	}

	// 获取分页数据
	err = tx.Order("id desc").Limit(num).Offset(startIdx).Find(&redemptions).Error
	if err != nil {
		tx.Rollback()
		return nil, 0, err
	}

	// 提交事务
	if err = tx.Commit().Error; err != nil {
		return nil, 0, err
	}

	return redemptions, total, nil
}

func SearchRedemptions(keyword string, status string, batchID string, startIdx int, num int) (redemptions []*Redemption, total int64, err error) {
	tx := DB.Begin()
	if tx.Error != nil {
		return nil, 0, tx.Error
	}
	defer func() {
		if r := recover(); r != nil {
			tx.Rollback()
		}
	}()

	query := tx.Model(&Redemption{})

	if keyword != "" {
		if id, err := strconv.Atoi(keyword); err == nil {
			query = query.Where("id = ? OR name LIKE ?", id, keyword+"%")
		} else {
			query = query.Where("name LIKE ?", keyword+"%")
		}
	}

	if status != "" {
		now := common.GetTimestamp()
		switch status {
		case "expired":
			query = query.Where(
				"status = ? AND expired_time != 0 AND expired_time < ?",
				common.RedemptionCodeStatusEnabled,
				now,
			)
		case strconv.Itoa(common.RedemptionCodeStatusEnabled):
			query = query.Where(
				"status = ? AND (expired_time = 0 OR expired_time >= ?)",
				common.RedemptionCodeStatusEnabled,
				now,
			)
		case strconv.Itoa(common.RedemptionCodeStatusDisabled):
			query = query.Where("status = ?", common.RedemptionCodeStatusDisabled)
		case strconv.Itoa(common.RedemptionCodeStatusUsed):
			query = query.Where("status = ?", common.RedemptionCodeStatusUsed)
		case strconv.Itoa(common.RedemptionCodeStatusRiskBlocked):
			query = query.Where("status = ?", common.RedemptionCodeStatusRiskBlocked)
		}
	}
	if batchID != "" {
		query = query.Where("batch_id = ?", batchID)
	}

	// Get total count
	err = query.Count(&total).Error
	if err != nil {
		tx.Rollback()
		return nil, 0, err
	}

	// Get paginated data
	err = query.Order("id desc").Limit(num).Offset(startIdx).Find(&redemptions).Error
	if err != nil {
		tx.Rollback()
		return nil, 0, err
	}

	if err = tx.Commit().Error; err != nil {
		return nil, 0, err
	}

	return redemptions, total, nil
}

func GetRedemptionById(id int) (*Redemption, error) {
	if id == 0 {
		return nil, common.NewMessage("ID is empty")
	}
	redemption := Redemption{Id: id}
	var err error = nil
	err = DB.First(&redemption, "id = ?", id).Error
	return &redemption, err
}

func GetRedemptionByKey(key string) (*Redemption, error) {
	keyCol := "`key`"
	if common.UsingMainDatabase(common.DatabaseTypePostgreSQL) {
		keyCol = `"key"`
	}
	var redemption Redemption
	err := DB.Where(keyCol+" = ?", strings.TrimSpace(key)).First(&redemption).Error
	return &redemption, err
}

func getEffectiveRedemptionQuota(baseQuota int, userGroup string) int {
	return common.ScaleQuotaByTopupGroupCreditRatio(baseQuota, "default", userGroup)
}

func Redeem(key string, userId int) (quota int, err error) {
	return RedeemWithIdentity(key, userId, RedemptionIdentity{})
}

func RedeemWithIdentity(key string, userId int, identity RedemptionIdentity) (quota int, err error) {
	if key == "" {
		return 0, errors.New("未提供兑换码")
	}
	if userId == 0 {
		return 0, errors.New("无效的 user id")
	}
	redemption := &Redemption{}
	creditedQuota := 0

	keyCol := "`key`"
	if common.UsingMainDatabase(common.DatabaseTypePostgreSQL) {
		keyCol = `"key"`
	}
	if err := DB.Where(keyCol+" = ?", key).First(redemption).Error; err != nil {
		return 0, errors.New("无效的兑换码")
	}
	if err := validateRedemptionRestriction(redemption, identity); err != nil {
		return 0, err
	}
	secret := ""
	if redemption.RestrictionType == 1 {
		secret, err = BotProtectionSigningSecret(context.Background())
		if err != nil {
			return 0, err
		}
	}
	common.RandomSleep()
	err = DB.Transaction(func(tx *gorm.DB) error {
		err := lockForUpdate(tx).Where(keyCol+" = ?", key).First(redemption).Error
		if err != nil {
			return errors.New("无效的兑换码")
		}
		if redemption.Status == common.RedemptionCodeStatusUsed {
			return errors.New("This code has already been used.")
		}
		if redemption.Status != common.RedemptionCodeStatusEnabled {
			return errors.New("This code has been deactivated.")
		}
		if redemption.ExpiredTime != 0 && redemption.ExpiredTime < common.GetTimestamp() {
			return errors.New("该兑换码已过期")
		}
		if err := validateRedemptionRestriction(redemption, identity); err != nil {
			return err
		}
		if err := validateRedemptionEligibility(tx, redemption, userId, common.GetTimestamp()); err != nil {
			return err
		}
		if redemption.RestrictionType == 1 {
			if secret == "" {
				return errors.New("redemption identity signing secret unavailable")
			}
			if err := reserveRedemptionCampaign(tx, redemption, userId, identity, secret, common.GetTimestamp()); err != nil {
				return err
			}
		}
		var userGroup string
		if err := lockForUpdate(tx).Model(&User{}).Where("id = ?", userId).Select(commonGroupCol).Take(&userGroup).Error; err != nil {
			return err
		}
		creditedQuota = getEffectiveRedemptionQuota(redemption.Quota, userGroup)
		if creditedQuota <= 0 {
			return errors.New("invalid redemption quota after group conversion")
		}
		// Compare-and-swap on status: only the transaction that flips
		// enabled -> used may credit quota, so a concurrent redeem of the
		// same code loses here even without a row lock (e.g. on SQLite).
		result := tx.Model(&Redemption{}).
			Where("id = ? AND status = ?", redemption.Id, common.RedemptionCodeStatusEnabled).
			Updates(map[string]any{
				"redeemed_time":  common.GetTimestamp(),
				"status":         common.RedemptionCodeStatusUsed,
				"used_user_id":   userId,
				"credited_quota": creditedQuota,
			})
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 {
			return errors.New("该兑换码已被使用")
		}
		if err := creditTopUpQuota(tx, userId, creditedQuota, nil); err != nil {
			return err
		}
		value := inboxQuota(creditedQuota)
		notifyAccountEvent(tx, userId, "billing", "wallet.redeem", "兑换成功", "Redemption successful",
			"兑换额度已到账，本次增加 "+value+"。", "Your wallet was credited "+value+" from a redemption.")
		return nil
	})
	if err != nil {
		if errors.Is(err, ErrRedemptionCampaignLimit) || errors.Is(err, ErrRedemptionIdentityRequired) {
			return 0, err
		}
		common.SysError("redemption failed: " + err.Error())
		return 0, ErrRedeemFailed
	}
	content := fmt.Sprintf("通过兑换码充值 %s，兑换码ID %d", logger.LogQuota(creditedQuota), redemption.Id)
	syncCreditUserQuotaCache(userId, creditedQuota, "redemption")
	common.NotifyConsoleUser(userId, common.ConsoleBalance, common.ConsoleMessages)
	RecordTopupOperationLog(userId, content, "", "redemption", "redemption", "topup.redemption", map[string]interface{}{
		"quota":  logger.LogQuota(creditedQuota),
		"codeId": redemption.Id,
	})
	return creditedQuota, nil
}

func reserveRedemptionCampaign(tx *gorm.DB, redemption *Redemption, userID int, identity RedemptionIdentity, secret string, now int64) error {
	campaign := strings.ToLower(strings.TrimSpace(redemption.Campaign))
	var permitted int64
	userHash := common.GenerateHMACWithKey([]byte(secret), "redemption:user:"+strconv.Itoa(userID))
	if err := tx.Model(&RedemptionWhitelist{}).Where("campaign = ? AND kind = ? AND identity_hash = ?", campaign, "user", userHash).Count(&permitted).Error; err != nil {
		return err
	}
	if permitted > 0 {
		return nil
	}
	identities := []struct{ kind, value string }{
		{"user", strconv.Itoa(userID)},
		{"ip", identity.IP},
		{"browser", identity.BrowserID},
		{"device", identity.DeviceFingerprint},
	}
	type identityState struct {
		id, kind, value, hash string
		account               bool
		state                 RedemptionRestriction
	}
	states := make([]identityState, 0, len(identities))
	for _, item := range identities {
		hash := common.GenerateHMACWithKey([]byte(secret), "redemption:"+item.kind+":"+item.value)
		id := common.GenerateHMACWithKey([]byte(secret), "redemption-campaign:"+campaign+":"+hash)
		states = append(states, identityState{id: id, kind: item.kind, value: item.value, hash: hash, account: item.kind == "user", state: RedemptionRestriction{ID: id}})
	}
	sort.Slice(states, func(i, j int) bool { return states[i].id < states[j].id })
	accountBlocked, environmentBlocked := false, false
	for i := range states {
		entry := &states[i]
		if err := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&entry.state).Error; err != nil {
			return err
		}
		if err := lockForUpdate(tx).Where("id = ?", entry.id).First(&entry.state).Error; err != nil {
			return err
		}
		limit := redemption.AccountLimit
		kind := "user"
		if entry.kind == "ip" {
			limit = redemption.IPLimit
			kind = "ip"
		}
		if entry.kind == "browser" || entry.kind == "device" {
			limit = redemption.DeviceLimit
			kind = entry.kind
		}
		if limit < 1 {
			limit = 1
		}
		var allowlisted int64
		if entry.kind == "user" && entry.value != "" {
			if err := tx.Model(&RedemptionWhitelist{}).Where("campaign = ? AND kind = ? AND identity_hash = ?", campaign, kind, entry.hash).Count(&allowlisted).Error; err != nil {
				return err
			}
		}
		usedCount := entry.state.UsedCount
		if usedCount == 0 && entry.state.ExpiresAt > now {
			usedCount = 1
		}
		if allowlisted == 0 && entry.state.ExpiresAt > now && usedCount >= limit {
			if entry.account {
				accountBlocked = true
			} else {
				environmentBlocked = true
			}
		}
	}
	if accountBlocked || environmentBlocked {
		return &RedemptionCampaignLimitError{Campaign: redemption.Campaign, Account: accountBlocked}
	}
	expiresAt := now + int64(redemption.LimitDays)*24*60*60
	for _, entry := range states {
		usedCount := 1
		if entry.state.ExpiresAt > now {
			usedCount = max(1, entry.state.UsedCount) + 1
		}
		if err := tx.Model(&RedemptionRestriction{}).Where("id = ?", entry.id).Updates(map[string]any{"expires_at": expiresAt, "used_count": usedCount}).Error; err != nil {
			return err
		}
	}
	return nil
}

func validateRedemptionRestriction(redemption *Redemption, identity RedemptionIdentity) error {
	if redemption.RestrictionType == 0 {
		return nil
	}
	if redemption.RestrictionType != 1 || strings.TrimSpace(redemption.Campaign) == "" || redemption.LimitDays < 1 || redemption.LimitDays > 365 {
		return errors.New("invalid redemption campaign restriction")
	}
	if strings.TrimSpace(identity.BrowserID) == "" || strings.TrimSpace(identity.IP) == "" || strings.TrimSpace(identity.DeviceFingerprint) == "" {
		return ErrRedemptionIdentityRequired
	}
	return nil
}

func validateRedemptionEligibility(tx *gorm.DB, redemption *Redemption, userID int, now int64) error {
	if redemption.StartsTime > 0 && redemption.StartsTime > now {
		return errors.New("redemption code is not active yet")
	}
	var user User
	if err := tx.Select("id", "group", "quota", "used_quota", "created_at").First(&user, userID).Error; err != nil {
		return err
	}
	if redemption.MinCreatedTime > 0 && user.CreatedAt < redemption.MinCreatedTime {
		return errors.New("account does not meet minimum age")
	}
	if redemption.MinBalance > 0 && user.Quota < redemption.MinBalance {
		return errors.New("account balance is below the minimum")
	}
	if redemption.MinConsumption > 0 && user.UsedQuota < redemption.MinConsumption {
		return errors.New("account consumption is below the minimum")
	}
	if groups := splitRedemptionGroups(redemption.AllowedGroups); len(groups) > 0 && !containsRedemptionGroup(groups, user.Group) {
		return errors.New("account group is not eligible")
	}
	return nil
}

func (redemption *Redemption) Insert() error {
	var err error
	err = DB.Create(redemption).Error
	return err
}

func (redemption *Redemption) SelectUpdate() error {
	// This can update zero values
	return DB.Model(redemption).Select("redeemed_time", "status").Updates(redemption).Error
}

// Update Make sure your token's fields is completed, because this will update non-zero values
func (redemption *Redemption) Update() error {
	result := DB.Model(redemption).Where("status <> ?", common.RedemptionCodeStatusUsed).Select("name", "status", "quota", "expired_time", "starts_time", "batch_note", "allowed_groups", "min_created_time", "min_balance", "min_consumption", "account_limit", "ip_limit", "device_limit", "risk_reason", "revoked_at", "revoked_by").Updates(redemption)
	return result.Error
}

func ValidateRedemptionSettings(code *Redemption) error {
	if code.Quota <= 0 || int64(code.Quota) > 2147483647 || code.MinBalance < 0 || code.MinConsumption < 0 || int64(code.MinBalance) > 2147483647 || int64(code.MinConsumption) > 2147483647 {
		return errors.New("Invalid quota")
	}
	if code.StartsTime < 0 || code.ExpiredTime < 0 || code.MinCreatedTime < 0 || (code.ExpiredTime > 0 && code.StartsTime >= code.ExpiredTime) {
		return errors.New("Invalid parameters")
	}
	if len([]rune(code.BatchNote)) > 255 || len([]rune(code.AllowedGroups)) > 512 {
		return errors.New("Invalid parameters")
	}
	for _, limit := range []int{code.AccountLimit, code.IPLimit, code.DeviceLimit} {
		if limit < 0 || limit > 1000 {
			return errors.New("Invalid parameters")
		}
	}
	return nil
}

func (redemption *Redemption) Delete() error {
	var err error
	err = DB.Delete(redemption).Error
	return err
}

func DeleteRedemptionById(id int) (err error) {
	if id == 0 {
		return common.NewMessage("ID is empty")
	}
	redemption := Redemption{Id: id}
	err = DB.Where(redemption).First(&redemption).Error
	if err != nil {
		return err
	}
	return redemption.Delete()
}

func DeleteInvalidRedemptions() (int64, error) {
	now := common.GetTimestamp()
	result := DB.Where("status IN ? OR (status = ? AND expired_time != 0 AND expired_time < ?)", []int{common.RedemptionCodeStatusUsed, common.RedemptionCodeStatusDisabled}, common.RedemptionCodeStatusEnabled, now).Delete(&Redemption{})
	return result.RowsAffected, result.Error
}

// BatchDeleteRedemptions soft-deletes the selected codes in one statement.
func BatchDeleteRedemptions(ids []int) (int64, error) {
	if len(ids) == 0 || len(ids) > 1000 {
		return 0, errors.New("select between 1 and 1000 redemption codes")
	}
	for _, id := range ids {
		if id <= 0 {
			return 0, errors.New("redemption IDs must be positive")
		}
	}
	result := DB.Where("id IN ?", ids).Delete(&Redemption{})
	return result.RowsAffected, result.Error
}

func SetRedemptionBatchStatus(batchID string, status int, actorID int, reason string) (int64, error) {
	if len(strings.TrimSpace(batchID)) != 32 {
		return 0, errors.New("invalid redemption batch")
	}
	if status != common.RedemptionCodeStatusEnabled && status != common.RedemptionCodeStatusDisabled && status != common.RedemptionCodeStatusRiskBlocked {
		return 0, errors.New("invalid redemption status")
	}
	updates := map[string]any{"status": status}
	if status == common.RedemptionCodeStatusRiskBlocked {
		updates["risk_reason"] = strings.TrimSpace(reason)
		updates["revoked_at"] = common.GetTimestamp()
		updates["revoked_by"] = actorID
	}
	result := DB.Model(&Redemption{}).Where("batch_id = ? AND status <> ?", batchID, common.RedemptionCodeStatusUsed).Updates(updates)
	return result.RowsAffected, result.Error
}

func DeleteRedemptionBatchByID(batchID string) (int64, error) {
	if len(strings.TrimSpace(batchID)) != 32 {
		return 0, errors.New("invalid redemption batch")
	}
	result := DB.Where("batch_id = ?", batchID).Delete(&Redemption{})
	return result.RowsAffected, result.Error
}

type RedemptionPreview struct {
	Eligible        bool   `json:"eligible"`
	Reason          string `json:"reason,omitempty"`
	Quota           int    `json:"quota"`
	ExpiresAt       int64  `json:"expires_at"`
	StartsAt        int64  `json:"starts_at"`
	Campaign        string `json:"campaign"`
	RestrictionType int    `json:"restriction_type"`
}

func PreviewRedemption(key string, userID int, identities ...RedemptionIdentity) (*RedemptionPreview, error) {
	var code Redemption
	keyCol := "`key`"
	if common.UsingMainDatabase(common.DatabaseTypePostgreSQL) {
		keyCol = `"key"`
	}
	if err := DB.Where(keyCol+" = ?", strings.TrimSpace(key)).First(&code).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("invalid redemption code")
		}
		return nil, err
	}
	preview := &RedemptionPreview{Eligible: true, Quota: code.Quota, ExpiresAt: code.ExpiredTime, StartsAt: code.StartsTime, Campaign: code.Campaign, RestrictionType: code.RestrictionType}
	now := common.GetTimestamp()
	if code.Status != common.RedemptionCodeStatusEnabled {
		preview.Eligible = false
		preview.Reason = "redemption code is not available"
		if code.Status == common.RedemptionCodeStatusUsed {
			preview.Reason = "This code has already been used."
		} else if code.Status == common.RedemptionCodeStatusDisabled || code.Status == common.RedemptionCodeStatusRiskBlocked {
			preview.Reason = "This code has been deactivated."
		}
		return preview, nil
	}
	if code.StartsTime > 0 && code.StartsTime > now {
		preview.Eligible = false
		preview.Reason = "redemption code is not active yet"
		return preview, nil
	}
	if code.ExpiredTime > 0 && code.ExpiredTime < now {
		preview.Eligible = false
		preview.Reason = "redemption code has expired"
		return preview, nil
	}
	if userID > 0 {
		var user User
		if err := DB.Select("id", "group", "quota", "used_quota", "created_at").First(&user, userID).Error; err == nil {
			preview.Quota = getEffectiveRedemptionQuota(code.Quota, user.Group)
			if code.MinCreatedTime > 0 && user.CreatedAt < code.MinCreatedTime {
				preview.Eligible = false
				preview.Reason = "account does not meet minimum age"
			}
			if code.MinBalance > 0 && user.Quota < code.MinBalance {
				preview.Eligible = false
				preview.Reason = "account balance is below the minimum"
			}
			if code.MinConsumption > 0 && user.UsedQuota < code.MinConsumption {
				preview.Eligible = false
				preview.Reason = "account consumption is below the minimum"
			}
			if groups := splitRedemptionGroups(code.AllowedGroups); len(groups) > 0 && !containsRedemptionGroup(groups, user.Group) {
				preview.Eligible = false
				preview.Reason = "account group is not eligible"
			}
		} else {
			return nil, err
		}
	}
	if preview.Eligible && code.RestrictionType == 1 && userID > 0 {
		identity := RedemptionIdentity{}
		if len(identities) > 0 {
			identity = identities[0]
		}
		if err := CheckRedemptionCampaignEligibility(&code, userID, identity, now); err != nil {
			preview.Eligible = false
			preview.Reason = err.Error()
		}
	}
	return preview, nil
}

func CheckRedemptionCampaignEligibility(redemption *Redemption, userID int, identity RedemptionIdentity, now int64) error {
	if err := validateRedemptionRestriction(redemption, identity); err != nil {
		return err
	}
	secret, err := BotProtectionSigningSecret(context.Background())
	if err != nil {
		return err
	}
	campaign := strings.ToLower(strings.TrimSpace(redemption.Campaign))
	var permitted int64
	userHash := common.GenerateHMACWithKey([]byte(secret), "redemption:user:"+strconv.Itoa(userID))
	if err := DB.Model(&RedemptionWhitelist{}).Where("campaign = ? AND kind = ? AND identity_hash = ?", campaign, "user", userHash).Count(&permitted).Error; err != nil {
		return err
	}
	if permitted > 0 {
		return nil
	}
	items := []struct {
		kind, value string
		limit       int
	}{{"user", strconv.Itoa(userID), redemption.AccountLimit}, {"ip", identity.IP, redemption.IPLimit}, {"browser", identity.BrowserID, redemption.DeviceLimit}, {"device", identity.DeviceFingerprint, redemption.DeviceLimit}}
	for _, item := range items {
		hash := common.GenerateHMACWithKey([]byte(secret), "redemption:"+item.kind+":"+item.value)
		kind := item.kind
		if kind == "user" {
			kind = "user"
		}
		var allowlisted int64
		if err := DB.Model(&RedemptionWhitelist{}).Where("campaign = ? AND kind = ? AND identity_hash = ?", campaign, kind, hash).Count(&allowlisted).Error; err != nil {
			return err
		}
		if allowlisted > 0 && item.kind == "user" {
			continue
		}
		stateID := common.GenerateHMACWithKey([]byte(secret), "redemption-campaign:"+campaign+":"+hash)
		var state RedemptionRestriction
		if err := DB.First(&state, "id = ?", stateID).Error; errors.Is(err, gorm.ErrRecordNotFound) {
			continue
		} else if err != nil {
			return err
		}
		usedCount := state.UsedCount
		if usedCount == 0 && state.ExpiresAt > now {
			usedCount = 1
		}
		if state.ExpiresAt > now && usedCount >= max(1, item.limit) {
			return &RedemptionCampaignLimitError{Campaign: redemption.Campaign, Account: item.kind == "user"}
		}
	}
	return nil
}

func splitRedemptionGroups(value string) []string {
	parts := strings.FieldsFunc(value, func(r rune) bool { return r == ',' || r == '\n' || r == ' ' })
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		if p != "" {
			out = append(out, strings.ToLower(strings.TrimSpace(p)))
		}
	}
	return out
}
func containsRedemptionGroup(groups []string, group string) bool {
	group = strings.ToLower(strings.TrimSpace(group))
	for _, item := range groups {
		if item == group {
			return true
		}
	}
	return false
}

func RecordRedemptionRiskAttempt(key string, userID int, identity RedemptionIdentity, reason string) error {
	keyCol := "`key`"
	if common.UsingMainDatabase(common.DatabaseTypePostgreSQL) {
		keyCol = `"key"`
	}
	var code Redemption
	if err := DB.Select("id", "batch_id").Where(keyCol+" = ?", strings.TrimSpace(key)).First(&code).Error; err != nil {
		return err
	}
	return DB.Create(&RedemptionRiskEvent{CreatedAt: common.GetTimestamp(), RedemptionID: code.Id, BatchID: code.BatchId, UserID: userID, IPHash: identity.IP, BrowserHash: identity.BrowserID, DeviceHash: identity.DeviceFingerprint, Reason: truncateRedemptionReason(reason), Successful: reason == "redeemed"}).Error
}

func truncateRedemptionReason(reason string) string {
	r := []rune(strings.TrimSpace(reason))
	if len(r) > 255 {
		return string(r[:255])
	}
	return string(r)
}

func GetRedemptionRiskEvents(keyword, batchID string, start, limit int) ([]RedemptionRiskEvent, int64, error) {
	query := DB.Model(&RedemptionRiskEvent{}).Where("successful = ?", false)
	if batchID != "" {
		query = query.Where("batch_id = ?", batchID)
	}
	if keyword != "" {
		if userID, err := strconv.Atoi(keyword); err == nil {
			query = query.Where("user_id = ? OR redemption_id = ?", userID, userID)
		} else {
			query = query.Where("ip_hash LIKE ? OR browser_hash LIKE ? OR device_hash LIKE ? OR reason LIKE ? OR batch_id LIKE ?", keyword+"%", keyword+"%", keyword+"%", "%"+keyword+"%", keyword+"%")
		}
	}
	var total int64
	if err := query.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	var rows []RedemptionRiskEvent
	err := query.Order("id DESC").Offset(start).Limit(limit).Find(&rows).Error
	if err == nil {
		for i := range rows {
			rows[i].AssociatedUserIDs = make([]int, 0)
			var associated []int
			if rows[i].IPHash != "" || rows[i].BrowserHash != "" || rows[i].DeviceHash != "" {
				_ = DB.Model(&RedemptionRiskEvent{}).Where("id <> ? AND ((ip_hash <> '' AND ip_hash = ?) OR (browser_hash <> '' AND browser_hash = ?) OR (device_hash <> '' AND device_hash = ?))", rows[i].ID, rows[i].IPHash, rows[i].BrowserHash, rows[i].DeviceHash).Distinct("user_id").Pluck("user_id", &associated).Error
			}
			seen := map[int]bool{rows[i].UserID: true}
			for _, userID := range associated {
				if !seen[userID] {
					rows[i].AssociatedUserIDs = append(rows[i].AssociatedUserIDs, userID)
					seen[userID] = true
				}
			}
		}
	}
	return rows, total, err
}

func GetRedemptionAuditLogs(userID int, keyword string, start, limit int) ([]AuditLog, int64, error) {
	if LOG_DB == nil {
		return nil, 0, errors.New("audit log database is unavailable")
	}
	query := LOG_DB.Model(&AuditLog{}).Where("action LIKE ?", "redemption.%")
	if userID > 0 {
		query = query.Where("user_id = ?", userID)
	}
	if keyword != "" {
		like := "%" + keyword + "%"
		if userID, err := strconv.Atoi(keyword); err == nil {
			query = query.Where("(user_id = ? OR content LIKE ? OR ip LIKE ? OR username LIKE ? OR action LIKE ?)", userID, like, like, like, like)
		} else {
			query = query.Where("(content LIKE ? OR ip LIKE ? OR username LIKE ? OR action LIKE ?)", like, like, like, like)
		}
	}
	var total int64
	if err := query.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	rows := make([]AuditLog, 0)
	err := query.Order("created_at DESC").Offset(start).Limit(limit).Find(&rows).Error
	return rows, total, err
}

func ReviewRedemptionRiskEvent(id, actorID int, allow bool, reason string) error {
	var event RedemptionRiskEvent
	if err := DB.First(&event, id).Error; err != nil {
		return err
	}
	secret, err := BotProtectionSigningSecret(context.Background())
	if err != nil {
		return err
	}
	wasAllowed := event.Allowed
	err = DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Model(&event).Updates(map[string]any{"allowed": allow, "reviewed_by": actorID, "reviewed_at": common.GetTimestamp()}).Error; err != nil {
			return err
		}
		if !allow {
			if wasAllowed {
				var code Redemption
				if err := tx.Unscoped().First(&code, event.RedemptionID).Error; err != nil {
					return err
				}
				hash := common.GenerateHMACWithKey([]byte(secret), "redemption:user:"+strconv.Itoa(event.UserID))
				return tx.Where("campaign = ? AND kind = ? AND identity_hash = ?", strings.ToLower(strings.TrimSpace(code.Campaign)), "user", hash).Delete(&RedemptionWhitelist{}).Error
			}
			return nil
		}
		var code Redemption
		if err := tx.First(&code, event.RedemptionID).Error; err != nil {
			return err
		}
		// A review only exempts this account, never every account sharing its IP/device.
		items := []struct{ kind, value string }{{"user", strconv.Itoa(event.UserID)}}
		for _, item := range items {
			if item.value == "" {
				continue
			}
			hash := common.GenerateHMACWithKey([]byte(secret), "redemption:"+item.kind+":"+item.value)
			row := RedemptionWhitelist{Campaign: strings.ToLower(strings.TrimSpace(code.Campaign)), Kind: item.kind, IdentityHash: hash, Reason: truncateRedemptionReason(reason), CreatedBy: actorID, CreatedAt: common.GetTimestamp()}
			if err := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&row).Error; err != nil {
				return err
			}
		}
		return nil
	})
	return err
}

func BulkUpdateRedemptions(ids []int, action string, value int64, campaign string, days int, reason string, actorID int) (int64, error) {
	if len(ids) == 0 || len(ids) > 1000 {
		return 0, errors.New("select between 1 and 1000 redemption codes")
	}
	updates := map[string]any{}
	switch action {
	case "disable":
		updates["status"] = common.RedemptionCodeStatusDisabled
	case "enable":
		updates["status"] = common.RedemptionCodeStatusEnabled
	case "risk_block":
		reason = truncateRedemptionReason(reason)
		if reason == "" {
			return 0, errors.New("a risk block reason is required")
		}
		updates["status"] = common.RedemptionCodeStatusRiskBlocked
		updates["risk_reason"] = reason
		updates["revoked_at"] = common.GetTimestamp()
		updates["revoked_by"] = actorID
	case "extend_expiry":
		if value <= 0 || value > 3650 {
			return 0, errors.New("extension days must be between 1 and 3650")
		}
		updates["expired_time"] = gorm.Expr("CASE WHEN expired_time = 0 THEN 0 ELSE expired_time + ? END", value*86400)
	case "campaign":
		if value < 0 || value > 1 {
			return 0, errors.New("invalid redemption type")
		}
		updates["restriction_type"] = int(value)
		if value == 0 {
			updates["campaign"] = ""
			updates["limit_days"] = 0
		} else {
			campaign = strings.TrimSpace(campaign)
			if campaign == "" || len([]rune(campaign)) > 80 || days < 1 || days > 365 {
				return 0, errors.New("campaign name and restriction period are required")
			}
			updates["campaign"] = campaign
			updates["limit_days"] = days
		}
	default:
		return 0, errors.New("unsupported redemption bulk action")
	}
	result := DB.Model(&Redemption{}).Where("id IN ? AND status <> ?", ids, common.RedemptionCodeStatusUsed).Updates(updates)
	return result.RowsAffected, result.Error
}
