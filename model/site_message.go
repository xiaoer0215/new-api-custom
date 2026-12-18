package model

import (
	"crypto/rand"
	"errors"
	"math/big"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
)

type SiteMessage struct {
	Id            int    `json:"id" gorm:"primaryKey"`
	PublicId      string `json:"public_id" gorm:"type:varchar(64);index"`
	BatchId       string `json:"batch_id" gorm:"type:varchar(64);index"`
	Source        string `json:"source" gorm:"type:varchar(32);index"`
	Category      string `json:"category" gorm:"type:varchar(24)"`
	UserId        int    `json:"user_id" gorm:"index;not null"`
	TitleZh       string `json:"title_zh" gorm:"type:text"`
	ContentZh     string `json:"content_zh" gorm:"type:text"`
	TitleEn       string `json:"title_en" gorm:"type:text"`
	ContentEn     string `json:"content_en" gorm:"type:text"`
	IsRead        bool   `json:"is_read" gorm:"default:false;index"`
	CreatedAt     int64  `json:"created_at" gorm:"index"`
	UpdatedAt     int64  `json:"updated_at" gorm:"index"`
	UpdateHistory string `json:"update_history" gorm:"type:text"`
	ReadAt        int64  `json:"read_at"`
}

func randomSiteMessagePublicID() string {
	const alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
	var b strings.Builder
	b.Grow(30)
	for i := 0; i < 30; i++ {
		n, err := rand.Int(rand.Reader, big.NewInt(int64(len(alphabet))))
		if err != nil {
			b.WriteByte('x')
			continue
		}
		b.WriteByte(alphabet[n.Int64()])
	}
	return b.String()
}

func newUniqueSiteMessagePublicID(db *gorm.DB) (string, error) {
	for i := 0; i < 10; i++ {
		publicId := randomSiteMessagePublicID()
		var count int64
		if err := db.Model(&SiteMessage{}).Where("public_id = ?", publicId).Count(&count).Error; err != nil {
			return "", err
		}
		if count == 0 {
			return publicId, nil
		}
	}
	return randomSiteMessagePublicID(), nil
}

func CreateSiteMessage(userId int, titleZh, contentZh, titleEn, contentEn string, now int64) error {
	return CreateSiteMessageWithMeta(userId, titleZh, contentZh, titleEn, contentEn, now, "", "")
}

func CreateSiteMessageWithMeta(userId int, titleZh, contentZh, titleEn, contentEn string, now int64, batchId string, source string) error {
	return CreateCategorizedSiteMessage(SiteMessage{
		UserId: userId, TitleZh: titleZh, ContentZh: contentZh, TitleEn: titleEn, ContentEn: contentEn,
		CreatedAt: now, BatchId: batchId, Source: source,
	})
}

func ValidSiteMessageCategory(category string) bool {
	switch category {
	case "announcement", "feature", "billing", "security", "service":
		return true
	default:
		return false
	}
}

func CreateCategorizedSiteMessage(message SiteMessage) error {
	if err := insertSiteMessage(DB, &message); err != nil {
		return err
	}
	common.NotifyConsoleUser(message.UserId, common.ConsoleMessages)
	return nil
}

func insertSiteMessage(db *gorm.DB, message *SiteMessage) error {
	if message.UserId <= 0 || (message.Category != "" && !ValidSiteMessageCategory(message.Category)) {
		return errors.New("invalid site message recipient or category")
	}
	publicID, err := newUniqueSiteMessagePublicID(db)
	if err != nil {
		return err
	}
	message.PublicId = publicID
	return db.Create(message).Error
}

func GetUserSiteMessages(userId int, page int, pageSize int) ([]SiteMessage, int64, error) {
	if page < 1 {
		page = 1
	}
	if pageSize < 1 {
		pageSize = 10
	}
	if pageSize > 100 {
		pageSize = 100
	}

	var total int64
	query := DB.Model(&SiteMessage{}).Where("user_id = ?", userId)
	if err := query.Count(&total).Error; err != nil {
		return nil, 0, err
	}

	var messages []SiteMessage
	err := DB.Where("user_id = ?", userId).
		Order("id desc").
		Limit(pageSize).
		Offset((page - 1) * pageSize).
		Find(&messages).Error
	for i := range messages {
		messages[i].formatLegacyTopUp()
	}
	formatSubscriptionReceipts(userId, messages)
	return messages, total, err
}

func GetUserSiteMessage(userId int, identifier string) (*SiteMessage, error) {
	var message SiteMessage
	query := DB.Where("user_id = ? AND public_id = ?", userId, identifier)
	if numericID, err := strconv.Atoi(identifier); err == nil {
		query = query.Or("user_id = ? AND id = ?", userId, numericID)
	}
	err := query.First(&message).Error
	if err != nil {
		return nil, err
	}
	message.formatLegacyTopUp()
	messages := []SiteMessage{message}
	formatSubscriptionReceipts(userId, messages)
	return &messages[0], nil
}

func CountUnreadSiteMessages(userId int) (int64, error) {
	var count int64
	err := DB.Model(&SiteMessage{}).Where("user_id = ? AND is_read = ?", userId, false).Count(&count).Error
	return count, err
}

func EnsureSiteMessagePublicIDs() error {
	var messages []SiteMessage
	if err := DB.Where("public_id = '' OR public_id IS NULL").Find(&messages).Error; err != nil {
		return err
	}
	for _, message := range messages {
		publicId, err := newUniqueSiteMessagePublicID(DB)
		if err != nil {
			return err
		}
		if err := DB.Model(&SiteMessage{}).Where("id = ?", message.Id).Update("public_id", publicId).Error; err != nil {
			return err
		}
	}
	return nil
}
