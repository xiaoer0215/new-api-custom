package model

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"math/big"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/logger"
	"gorm.io/gorm"
)

const (
	RedPacketStatusPending   = "pending"
	RedPacketStatusActive    = "active"
	RedPacketStatusCompleted = "completed"
	RedPacketStatusExpired   = "expired"
	RedPacketStatusCanceled  = "canceled"
)

var (
	ErrRedPacketNotFound       = errors.New("red packet not found")
	ErrRedPacketUnavailable    = errors.New("red packet is not available")
	ErrRedPacketAlreadyClaimed = errors.New("red packet already claimed")
	ErrRedPacketInvalid        = errors.New("invalid red packet")
	ErrRedPacketInsufficient   = errors.New("insufficient wallet balance")
)

type RedPacketEligibilityError struct {
	Reasons []string
}

func (e *RedPacketEligibilityError) Error() string {
	return "red packet eligibility requirements not met"
}

type RedPacket struct {
	Id                        int      `json:"id" gorm:"primaryKey"`
	Title                     string   `json:"title" gorm:"type:varchar(200);not null"`
	Description               string   `json:"description" gorm:"type:text"`
	TitleI18n                 string   `json:"title_i18n" gorm:"type:text"`
	DescriptionI18n           string   `json:"description_i18n" gorm:"type:text"`
	TotalQuota                int      `json:"total_quota" gorm:"not null"`
	PacketCount               int      `json:"packet_count" gorm:"not null"`
	RemainingQuota            int      `json:"remaining_quota" gorm:"not null"`
	RemainingCount            int      `json:"remaining_count" gorm:"not null"`
	StartAt                   int64    `json:"start_at" gorm:"index"`
	ExpireAt                  int64    `json:"expire_at" gorm:"index"`
	Status                    string   `json:"status" gorm:"type:varchar(24);index"`
	Template                  int      `json:"template" gorm:"index"`
	MinRegistrationDays       int      `json:"min_registration_days" gorm:"default:0"`
	MinConsumedQuota          int      `json:"min_consumed_quota" gorm:"default:0"`
	EligibilityMode           string   `json:"eligibility_mode" gorm:"type:varchar(8)"`
	AllowedGroups             string   `json:"allowed_groups" gorm:"type:text"`
	WhitelistUserIds          string   `json:"whitelist_user_ids" gorm:"type:text"`
	BlacklistUserIds          string   `json:"blacklist_user_ids" gorm:"type:text"`
	PreventDuplicateIP        bool     `json:"prevent_duplicate_ip"`
	PreventDuplicateDevice    bool     `json:"prevent_duplicate_device"`
	PreventAssociatedAccounts bool     `json:"prevent_associated_accounts"`
	CreatedBy                 int      `json:"created_by" gorm:"index;not null"`
	SenderName                string   `json:"sender_name" gorm:"-"`
	Claimed                   bool     `json:"claimed" gorm:"-"`
	ClaimedQuota              int      `json:"claimed_quota" gorm:"-"`
	ClaimedAt                 int64    `json:"claimed_at" gorm:"-"`
	Eligible                  bool     `json:"eligible" gorm:"-"`
	EligibilityReasons        []string `json:"eligibility_reasons,omitempty" gorm:"-"`
	CreatedAt                 int64    `json:"created_at" gorm:"index"`
	UpdatedAt                 int64    `json:"updated_at"`
}

type RedPacketClaim struct {
	Id          int    `json:"id" gorm:"primaryKey"`
	RedPacketId int    `json:"red_packet_id" gorm:"uniqueIndex:idx_red_packet_claim_user;not null"`
	UserId      int    `json:"user_id" gorm:"uniqueIndex:idx_red_packet_claim_user;not null"`
	Quota       int    `json:"quota" gorm:"not null"`
	ClaimedAt   int64  `json:"claimed_at" gorm:"index"`
	ClaimIPHash string `json:"-" gorm:"type:char(64);index"`
	DeviceHash  string `json:"-" gorm:"type:char(64);index"`
	AccountHash string `json:"-" gorm:"type:char(64);index"`
}

func redPacketHash(value string) string {
	value = strings.TrimSpace(strings.ToLower(value))
	if value == "" {
		return ""
	}
	digest := sha256.Sum256([]byte(value))
	return hex.EncodeToString(digest[:])
}

func splitRedPacketList(value string) []string {
	parts := strings.FieldsFunc(value, func(r rune) bool {
		return r == ',' || r == '\n' || r == '\r' || r == ';'
	})
	result := make([]string, 0, len(parts))
	for _, part := range parts {
		part = strings.TrimSpace(part)
		if part != "" {
			result = append(result, part)
		}
	}
	return result
}

func redPacketListContains(value string, target string) bool {
	target = strings.TrimSpace(target)
	for _, item := range splitRedPacketList(value) {
		if strings.EqualFold(item, target) {
			return true
		}
	}
	return false
}

func userAccountFingerprint(user *User) string {
	if user == nil {
		return ""
	}
	identities := []string{user.Email, user.GitHubId, user.GoogleId, user.DiscordId, user.OidcId, user.WeChatId, user.TelegramId, user.LinuxDOId}
	parts := make([]string, 0, len(identities))
	for _, identity := range identities {
		identity = strings.TrimSpace(strings.ToLower(identity))
		if identity != "" {
			parts = append(parts, identity)
		}
	}
	if len(parts) == 0 {
		return ""
	}
	return redPacketHash(strings.Join(parts, "|"))
}

func (packet *RedPacket) eligibilityReasons(user *User, now int64, claimIP, deviceFingerprint string, tx *gorm.DB) []string {
	if packet == nil || user == nil {
		return []string{"user information unavailable"}
	}
	reasons := make([]string, 0, 6)
	if user.AccessRestricted || user.BlockRedPackets {
		return []string{"Red packets are turned off for your account. Contact support if you need help."}
	}
	if redPacketListContains(packet.BlacklistUserIds, strconv.Itoa(user.Id)) {
		reasons = append(reasons, "account is blacklisted")
	}
	whitelist := splitRedPacketList(packet.WhitelistUserIds)
	if len(whitelist) > 0 && !redPacketListContains(packet.WhitelistUserIds, strconv.Itoa(user.Id)) {
		reasons = append(reasons, "account is not on the whitelist")
	}
	if groups := splitRedPacketList(packet.AllowedGroups); len(groups) > 0 {
		matched := false
		for _, group := range groups {
			if strings.EqualFold(strings.TrimSpace(user.Group), group) {
				matched = true
				break
			}
		}
		if !matched {
			reasons = append(reasons, "user group is not eligible")
		}
	}
	conditions := make([]bool, 0, 2)
	conditionReasons := make([]string, 0, 2)
	if packet.MinRegistrationDays > 0 {
		registrationDays := int((now - user.CreatedAt) / 86400)
		if registrationDays < packet.MinRegistrationDays {
			conditionReasons = append(conditionReasons, fmt.Sprintf("registration is less than %d days", packet.MinRegistrationDays))
			conditions = append(conditions, false)
		} else {
			conditions = append(conditions, true)
		}
	}
	if packet.MinConsumedQuota > 0 {
		if user.UsedQuota < packet.MinConsumedQuota {
			conditionReasons = append(conditionReasons, fmt.Sprintf("consumed quota is below %d", packet.MinConsumedQuota))
			conditions = append(conditions, false)
		} else {
			conditions = append(conditions, true)
		}
	}
	if len(conditions) > 1 {
		matched := false
		if strings.EqualFold(packet.EligibilityMode, "all") {
			matched = conditions[0] && conditions[1]
		} else {
			matched = conditions[0] || conditions[1]
		}
		if !matched {
			reasons = append(reasons, conditionReasons...)
		}
	} else {
		reasons = append(reasons, conditionReasons...)
	}
	if tx != nil {
		ipHash := redPacketHash(claimIP)
		deviceHash := redPacketHash(deviceFingerprint)
		accountHash := userAccountFingerprint(user)
		var count int64
		if packet.PreventDuplicateIP && ipHash != "" {
			tx.Model(&RedPacketClaim{}).Where("red_packet_id = ? AND claim_ip_hash = ?", packet.Id, ipHash).Count(&count)
			if count > 0 {
				reasons = append(reasons, "another account from this IP already claimed")
			}
		}
		if packet.PreventDuplicateDevice && deviceHash != "" {
			count = 0
			tx.Model(&RedPacketClaim{}).Where("red_packet_id = ? AND device_hash = ?", packet.Id, deviceHash).Count(&count)
			if count > 0 {
				reasons = append(reasons, "this device already claimed")
			}
		}
		if packet.PreventAssociatedAccounts && accountHash != "" {
			count = 0
			tx.Model(&RedPacketClaim{}).Where("red_packet_id = ? AND account_hash = ?", packet.Id, accountHash).Count(&count)
			if count > 0 {
				reasons = append(reasons, "an associated account already claimed")
			}
		}
	}
	return reasons
}

func redPacketEligibility(packet *RedPacket, userID int, now int64) ([]string, error) {
	if packet == nil || userID <= 0 {
		return []string{"user information unavailable"}, nil
	}
	var user User
	if err := DB.First(&user, userID).Error; err != nil {
		return nil, err
	}
	return packet.eligibilityReasons(&user, now, "", "", nil), nil
}

func redPacketCentQuota() int {
	centQuota := common.QuotaRound(common.QuotaPerUnit / 100)
	if centQuota < 1 {
		return 1
	}
	return centQuota
}

func randomRedPacketQuota(remainingQuota, remainingCount int) (int, error) {
	centQuota := redPacketCentQuota()
	if remainingQuota <= 0 || remainingCount <= 0 || remainingQuota%centQuota != 0 ||
		remainingQuota < remainingCount*centQuota {
		return 0, ErrRedPacketInvalid
	}
	if remainingCount == 1 {
		return remainingQuota, nil
	}
	remainingCents := remainingQuota / centQuota
	maxCents := (remainingCents / remainingCount) * 2
	if maxCents < 1 {
		maxCents = 1
	}
	maxAllowed := remainingCents - (remainingCount - 1)
	if maxCents > maxAllowed {
		maxCents = maxAllowed
	}
	n, err := rand.Int(rand.Reader, big.NewInt(int64(maxCents)))
	if err != nil {
		return 0, err
	}
	return (int(n.Int64()) + 1) * centQuota, nil
}

func CreateRedPacket(packet *RedPacket) error {
	if packet == nil || packet.CreatedBy <= 0 || packet.Title == "" || packet.TotalQuota <= 0 ||
		packet.PacketCount <= 0 || packet.TotalQuota < packet.PacketCount || packet.ExpireAt <= packet.StartAt {
		return ErrRedPacketInvalid
	}
	if packet.TotalQuota > common.MaxWalletQuota || packet.PacketCount > 200 {
		return ErrRedPacketInvalid
	}
	centQuota := redPacketCentQuota()
	if packet.TotalQuota%centQuota != 0 || packet.TotalQuota < packet.PacketCount*centQuota {
		return ErrRedPacketInvalid
	}
	if packet.Template < 1 || packet.Template > 6 {
		packet.Template = 1
	}
	if !strings.EqualFold(packet.EligibilityMode, "all") {
		packet.EligibilityMode = "any"
	}
	if packet.PacketCount > 200 || packet.TotalQuota > common.QuotaFromFloat(1000*common.QuotaPerUnit) {
		return ErrRedPacketInvalid
	}
	now := common.GetTimestamp()
	if packet.StartAt <= 0 {
		packet.StartAt = now
	}
	if packet.ExpireAt <= packet.StartAt {
		return ErrRedPacketInvalid
	}
	packet.RemainingQuota = packet.TotalQuota
	packet.RemainingCount = packet.PacketCount
	packet.Status = RedPacketStatusActive
	if packet.StartAt > now {
		packet.Status = RedPacketStatusPending
	}
	packet.CreatedAt = now
	packet.UpdatedAt = now

	err := DB.Transaction(func(tx *gorm.DB) error {
		var creator User
		if err := lockForUpdate(tx).First(&creator, packet.CreatedBy).Error; err != nil {
			return err
		}
		if creator.Quota < packet.TotalQuota {
			return ErrRedPacketInsufficient
		}
		if creator.AccessRestricted || creator.BlockRedPackets {
			return errors.New("Red packets are turned off for your account. Contact support if you need help.")
		}
		result := tx.Model(&User{}).Where("id = ? AND quota >= ?", creator.Id, packet.TotalQuota).
			Update("quota", gorm.Expr("quota - ?", packet.TotalQuota))
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected != 1 {
			return ErrRedPacketInsufficient
		}
		return tx.Create(packet).Error
	})
	if err == nil {
		if cacheErr := cacheDecrUserQuota(packet.CreatedBy, int64(packet.TotalQuota)); cacheErr != nil {
			common.SysError("failed to sync red packet creator quota: " + cacheErr.Error())
		}
		common.NotifyConsoleUser(packet.CreatedBy, common.ConsoleBalance)
		common.NotifyRedPackets()
		RecordLog(packet.CreatedBy, LogTypeSystem, fmt.Sprintf("红包发放：%s（ID: %d），总额 %s，%d 个红包", packet.Title, packet.Id, logger.LogQuota(packet.TotalQuota), packet.PacketCount))
	}
	return err
}

func ListActiveRedPackets(now int64) ([]RedPacket, error) {
	return ListActiveRedPacketsForUser(now, 0)
}

func ListActiveRedPacketsForUser(now int64, userID int) ([]RedPacket, error) {
	return listRedPacketsForDisplay(now, userID, false, false)
}

func ListActiveRedPacketsForDisplay(now int64, userID int) ([]RedPacket, error) {
	return listRedPacketsForDisplay(now, userID, true, false)
}

func ListRedPacketsForDisplay(now int64, userID int) ([]RedPacket, error) {
	return listRedPacketsForDisplay(now, userID, true, true)
}

func listRedPacketsForDisplay(now int64, userID int, includeClaimed, includeHistory bool) ([]RedPacket, error) {
	if now <= 0 {
		now = common.GetTimestamp()
	}
	if err := ActivateDueRedPackets(now); err != nil {
		return nil, err
	}
	if includeHistory {
		if _, err := ExpireDueRedPackets(now); err != nil {
			return nil, err
		}
	}
	query := DB
	if includeHistory {
		query = query.Where("status IN ?", []string{RedPacketStatusPending, RedPacketStatusActive, RedPacketStatusCompleted, RedPacketStatusExpired, RedPacketStatusCanceled}).
			Order("created_at desc, id desc").Limit(200)
	} else {
		query = query.Where("status = ? AND start_at <= ? AND expire_at > ? AND remaining_count > 0", RedPacketStatusActive, now, now).
			Order("start_at asc, id desc")
	}
	if userID > 0 && !includeClaimed {
		claimed := DB.Model(&RedPacketClaim{}).Select("red_packet_id").Where("user_id = ?", userID)
		query = query.Where("id NOT IN (?)", claimed)
	}
	var packets []RedPacket
	err := query.Find(&packets).Error
	if err != nil || len(packets) == 0 {
		return packets, err
	}
	creatorIDs := make([]int, 0, len(packets))
	seen := make(map[int]struct{}, len(packets))
	for _, packet := range packets {
		if _, ok := seen[packet.CreatedBy]; !ok {
			creatorIDs = append(creatorIDs, packet.CreatedBy)
			seen[packet.CreatedBy] = struct{}{}
		}
	}
	var creators []User
	if err := DB.Select("id, username, display_name").Where("id IN ?", creatorIDs).Find(&creators).Error; err != nil {
		return nil, err
	}
	senders := make(map[int]string, len(creators))
	for _, creator := range creators {
		senders[creator.Id] = creator.DisplayName
		if senders[creator.Id] == "" {
			senders[creator.Id] = creator.Username
		}
		if senders[creator.Id] == "" {
			senders[creator.Id] = "Admin"
		}
	}
	for i := range packets {
		packets[i].SenderName = senders[packets[i].CreatedBy]
		if packets[i].SenderName == "" {
			packets[i].SenderName = "Admin"
		}
		if userID > 0 {
			reasons, eligibilityErr := redPacketEligibility(&packets[i], userID, now)
			if eligibilityErr != nil {
				return nil, eligibilityErr
			}
			packets[i].EligibilityReasons = reasons
			packets[i].Eligible = len(reasons) == 0
		}
	}
	if userID > 0 && includeClaimed {
		packetIDs := make([]int, 0, len(packets))
		for _, packet := range packets {
			packetIDs = append(packetIDs, packet.Id)
		}
		var claims []RedPacketClaim
		if err := DB.Where("user_id = ? AND red_packet_id IN ?", userID, packetIDs).Find(&claims).Error; err != nil {
			return nil, err
		}
		for _, claim := range claims {
			for i := range packets {
				if packets[i].Id == claim.RedPacketId {
					packets[i].Claimed = true
					packets[i].ClaimedQuota = claim.Quota
					packets[i].ClaimedAt = claim.ClaimedAt
					break
				}
			}
		}
	}
	return packets, nil
}

func ListRedPackets(page, pageSize int) ([]RedPacket, int64, error) {
	if page < 1 {
		page = 1
	}
	if pageSize < 1 {
		pageSize = 20
	}
	if pageSize > 100 {
		pageSize = 100
	}
	var total int64
	if err := DB.Model(&RedPacket{}).Count(&total).Error; err != nil {
		return nil, 0, err
	}
	var packets []RedPacket
	err := DB.Order("id desc").Offset((page - 1) * pageSize).Limit(pageSize).Find(&packets).Error
	return packets, total, err
}

func ActivateDueRedPackets(now int64) error {
	result := DB.Model(&RedPacket{}).Where("status = ? AND start_at <= ? AND expire_at > ?", RedPacketStatusPending, now, now).
		Updates(map[string]any{"status": RedPacketStatusActive, "updated_at": now})
	if result.Error == nil && result.RowsAffected > 0 {
		common.NotifyRedPackets()
	}
	return result.Error
}

func ClaimRedPacket(packetID, userID int, claimIP, deviceFingerprint string) (*RedPacketClaim, error) {
	if packetID <= 0 || userID <= 0 {
		return nil, ErrRedPacketInvalid
	}
	now := common.GetTimestamp()
	claim := &RedPacketClaim{}
	expired := false
	completed := false
	var creatorID int
	var expiredRefund int
	var expiredCreatorID int
	err := DB.Transaction(func(tx *gorm.DB) error {
		var packet RedPacket
		if err := lockForUpdate(tx).First(&packet, packetID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return ErrRedPacketNotFound
			}
			return err
		}
		if packet.Status == RedPacketStatusPending && packet.StartAt <= now {
			packet.Status = RedPacketStatusActive
		}
		if packet.ExpireAt <= now && (packet.Status == RedPacketStatusPending || packet.Status == RedPacketStatusActive) {
			expired = true
			expiredRefund = packet.RemainingQuota
			expiredCreatorID = packet.CreatedBy
			return refundRedPacketTx(tx, &packet, RedPacketStatusExpired, now)
		}
		if packet.Status != RedPacketStatusActive || packet.StartAt > now || packet.RemainingCount <= 0 {
			return ErrRedPacketUnavailable
		}
		var existing RedPacketClaim
		if err := tx.Where("red_packet_id = ? AND user_id = ?", packetID, userID).First(&existing).Error; err == nil {
			return ErrRedPacketAlreadyClaimed
		} else if !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		}
		amount, err := randomRedPacketQuota(packet.RemainingQuota, packet.RemainingCount)
		if err != nil {
			return err
		}
		var user User
		if err := lockForUpdate(tx).First(&user, userID).Error; err != nil {
			return err
		}
		if reasons := packet.eligibilityReasons(&user, now, claimIP, deviceFingerprint, tx); len(reasons) > 0 {
			return &RedPacketEligibilityError{Reasons: reasons}
		}
		if user.Quota > common.MaxWalletQuota-amount {
			return ErrWalletQuotaLimitExceeded
		}
		result := tx.Model(&User{}).Where("id = ?", userID).Update("quota", gorm.Expr("quota + ?", amount))
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected != 1 {
			return gorm.ErrRecordNotFound
		}
		claim = &RedPacketClaim{
			RedPacketId: packetID,
			UserId:      userID,
			Quota:       amount,
			ClaimedAt:   now,
			ClaimIPHash: redPacketHash(claimIP),
			DeviceHash:  redPacketHash(deviceFingerprint),
			AccountHash: userAccountFingerprint(&user),
		}
		if err := tx.Create(claim).Error; err != nil {
			return err
		}
		packet.RemainingQuota -= amount
		packet.RemainingCount--
		creatorID = packet.CreatedBy
		packet.Status = RedPacketStatusActive
		if packet.RemainingCount == 0 {
			completed = true
			packet.Status = RedPacketStatusCompleted
		}
		return tx.Model(&RedPacket{}).Where("id = ?", packet.Id).Updates(map[string]any{
			"remaining_quota": packet.RemainingQuota, "remaining_count": packet.RemainingCount,
			"status": packet.Status, "updated_at": now,
		}).Error
	})
	if err == nil && expired {
		common.NotifyRedPackets()
		if expiredRefund > 0 {
			if cacheErr := cacheIncrUserQuota(expiredCreatorID, int64(expiredRefund)); cacheErr != nil {
				common.SysError("failed to sync expired red packet refund: " + cacheErr.Error())
			}
			common.NotifyConsoleUser(expiredCreatorID, common.ConsoleBalance)
		}
		return nil, ErrRedPacketUnavailable
	}
	if err == nil {
		if cacheErr := cacheIncrUserQuota(userID, int64(claim.Quota)); cacheErr != nil {
			common.SysError("failed to sync red packet claim quota: " + cacheErr.Error())
		}
		common.NotifyConsoleUser(userID, common.ConsoleBalance)
		if completed {
			common.NotifyRedPackets()
		} else {
			common.NotifyConsoleUser(userID, common.ConsolePackets)
			if creatorID != userID {
				common.NotifyConsoleUser(creatorID, common.ConsolePackets)
			}
		}
		RecordLog(userID, LogTypeSystem, fmt.Sprintf("红包领取：红包 ID %d，获得 %s", packetID, logger.LogQuota(claim.Quota)))
	}
	return claim, err
}

func refundRedPacketTx(tx *gorm.DB, packet *RedPacket, status string, now int64) error {
	if packet.RemainingQuota > 0 {
		result := tx.Model(&User{}).Where("id = ? AND quota <= ?", packet.CreatedBy, common.MaxWalletQuota-packet.RemainingQuota).
			Update("quota", gorm.Expr("quota + ?", packet.RemainingQuota))
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected != 1 {
			return ErrWalletQuotaLimitExceeded
		}
	}
	return tx.Model(&RedPacket{}).Where("id = ?", packet.Id).Updates(map[string]any{
		"remaining_quota": 0, "remaining_count": 0, "status": status, "updated_at": now,
	}).Error
}

func ExpireDueRedPackets(now int64) (int, error) {
	if now <= 0 {
		now = common.GetTimestamp()
	}
	var packets []RedPacket
	if err := DB.Where("status IN ? AND expire_at <= ?", []string{RedPacketStatusPending, RedPacketStatusActive}, now).
		Limit(100).Find(&packets).Error; err != nil {
		return 0, err
	}
	count := 0
	for i := range packets {
		packet := packets[i]
		var refund int
		err := DB.Transaction(func(tx *gorm.DB) error {
			var locked RedPacket
			if err := lockForUpdate(tx).First(&locked, packet.Id).Error; err != nil {
				return err
			}
			if locked.Status != RedPacketStatusPending && locked.Status != RedPacketStatusActive || locked.ExpireAt > now {
				return nil
			}
			refund = locked.RemainingQuota
			return refundRedPacketTx(tx, &locked, RedPacketStatusExpired, now)
		})
		if err != nil {
			return count, err
		}
		if refund > 0 {
			if cacheErr := cacheIncrUserQuota(packet.CreatedBy, int64(refund)); cacheErr != nil {
				common.SysError("failed to sync expired red packet refund: " + cacheErr.Error())
			}
			common.NotifyConsoleUser(packet.CreatedBy, common.ConsoleBalance)
		}
		if refund > 0 {
			RecordLog(packet.CreatedBy, LogTypeSystem, fmt.Sprintf("红包到期自动退款：红包 ID %d，退回 %s", packet.Id, logger.LogQuota(refund)))
		}
		count++
	}
	if count > 0 {
		common.NotifyRedPackets()
	}
	return count, nil
}
