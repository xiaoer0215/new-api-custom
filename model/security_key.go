package model

import (
	"errors"
	"strings"
	"time"
	"unicode"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
)

var (
	ErrSecurityKeyMissing       = errors.New("security key is not configured")
	ErrSecurityKeyInvalid       = errors.New("security key must be 6-10 non-space characters")
	ErrSecurityKeyTooSimple     = errors.New("security key is too simple")
	ErrSecurityKeyIncorrect     = errors.New("security key is incorrect")
	ErrSecurityKeyLocked        = errors.New("too many incorrect security key attempts; retry in 24 hours")
	ErrSecurityKeyJustLocked    = errors.New("security key was locked for 24 hours")
	ErrSecurityKeyEmailRequired = errors.New("verified email is required")
)

type SecurityKeyCode struct {
	UserID    int    `gorm:"primaryKey"`
	Email     string `gorm:"type:varchar(255);not null"`
	CodeHash  string `gorm:"type:varchar(255);not null"`
	ExpiresAt int64  `gorm:"not null"`
	Attempts  int    `gorm:"not null"`
}

type SecurityKeyAttempt struct {
	UserID      int   `gorm:"primaryKey"`
	Failures    int   `gorm:"not null"`
	LockedUntil int64 `gorm:"not null"`
}

const maxSecurityKeyFailures = 5

type RedPacketVerificationCode struct {
	UserID     int    `gorm:"primaryKey"`
	Email      string `gorm:"type:varchar(255);not null"`
	CodeHash   string `gorm:"type:varchar(255);not null"`
	TotalQuota int    `gorm:"not null"`
	ExpiresAt  int64  `gorm:"not null"`
	Attempts   int    `gorm:"not null"`
}

func ValidateSecurityKey(value string) error {
	if strings.TrimSpace(value) != value {
		return ErrSecurityKeyInvalid
	}
	runes := []rune(value)
	if len(runes) < 6 || len(runes) > 10 {
		return ErrSecurityKeyInvalid
	}
	for _, r := range runes {
		if unicode.IsSpace(r) || unicode.IsControl(r) {
			return ErrSecurityKeyInvalid
		}
	}
	lower := strings.ToLower(value)
	commonKeys := map[string]struct{}{
		"123456": {}, "1234567": {}, "12345678": {}, "123456789": {},
		"654321": {}, "6543210": {}, "000000": {}, "111111": {},
		"112233": {}, "121212": {}, "password": {}, "qwerty": {},
		"qwertyui": {}, "abcdef": {}, "abcdefghi": {},
	}
	if _, found := commonKeys[lower]; found || allSame(runes) || isSequential(runes, 1) || isSequential(runes, -1) || isRepeatedPattern(runes) {
		return ErrSecurityKeyTooSimple
	}
	return nil
}

func allSame(value []rune) bool {
	if len(value) < 2 {
		return true
	}
	for _, r := range value[1:] {
		if r != value[0] {
			return false
		}
	}
	return true
}

func isSequential(value []rune, step rune) bool {
	if len(value) < 6 {
		return false
	}
	for i := 1; i < len(value); i++ {
		if value[i] != value[i-1]+step {
			return false
		}
	}
	return true
}

func isRepeatedPattern(value []rune) bool {
	for size := 1; size <= len(value)/2; size++ {
		if len(value)%size != 0 {
			continue
		}
		repeated := true
		for i := size; i < len(value); i++ {
			if value[i] != value[i%size] {
				repeated = false
				break
			}
		}
		if repeated {
			return true
		}
	}
	return false
}

func HasSecurityKey(userID int) (bool, error) {
	if userID <= 0 {
		return false, ErrSecurityKeyMissing
	}
	var user User
	if err := DB.Select("id", "security_key_hash").First(&user, userID).Error; err != nil {
		return false, err
	}
	return strings.TrimSpace(user.SecurityKeyHash) != "", nil
}

func SecurityKeyLockedUntil(userID int) (int64, error) {
	_, lockedUntil, err := SecurityKeyAttemptStatus(userID)
	return lockedUntil, err
}

func SecurityKeyAttemptStatus(userID int) (int, int64, error) {
	var attempt SecurityKeyAttempt
	if err := DB.Select("user_id", "failures", "locked_until").First(&attempt, "user_id = ?", userID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return maxSecurityKeyFailures, 0, nil
		}
		return 0, 0, err
	}
	if attempt.LockedUntil > time.Now().Unix() {
		return 0, attempt.LockedUntil, nil
	}
	if attempt.LockedUntil != 0 {
		return maxSecurityKeyFailures, 0, nil
	}
	return max(0, maxSecurityKeyFailures-attempt.Failures), 0, nil
}

func StoreSecurityKeyCode(userID int, email, code string) error {
	hash, err := common.Password2Hash(code)
	if err != nil {
		return err
	}
	return DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("user_id = ?", userID).Delete(&SecurityKeyCode{}).Error; err != nil {
			return err
		}
		return tx.Create(&SecurityKeyCode{UserID: userID, Email: email, CodeHash: hash, ExpiresAt: time.Now().Add(10 * time.Minute).Unix()}).Error
	})
}

func DeleteSecurityKeyCode(userID int, code string) error {
	var verification SecurityKeyCode
	if err := DB.Where("user_id = ?", userID).First(&verification).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil
		}
		return err
	}
	if !common.ValidatePasswordAndHash(code, verification.CodeHash) {
		return nil
	}
	return DB.Where("user_id = ? AND code_hash = ?", userID, verification.CodeHash).Delete(&SecurityKeyCode{}).Error
}

func StoreRedPacketVerificationCode(userID int, email, code string, totalQuota int) error {
	hash, err := common.Password2Hash(code)
	if err != nil {
		return err
	}
	return DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("user_id = ?", userID).Delete(&RedPacketVerificationCode{}).Error; err != nil {
			return err
		}
		return tx.Create(&RedPacketVerificationCode{UserID: userID, Email: email, CodeHash: hash, TotalQuota: totalQuota, ExpiresAt: time.Now().Add(10 * time.Minute).Unix()}).Error
	})
}

func ConfirmRedPacketVerificationCode(userID int, email, code string, totalQuota int) error {
	invalid := false
	err := DB.Transaction(func(tx *gorm.DB) error {
		var verification RedPacketVerificationCode
		if err := lockForUpdate(tx).First(&verification, "user_id = ?", userID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return ErrSecurityKeyIncorrect
			}
			return err
		}
		if verification.ExpiresAt <= time.Now().Unix() || verification.Attempts >= 5 || verification.TotalQuota != totalQuota || !strings.EqualFold(verification.Email, email) {
			return ErrSecurityKeyIncorrect
		}
		if !common.ValidatePasswordAndHash(strings.TrimSpace(code), verification.CodeHash) {
			invalid = true
			return tx.Model(&verification).Update("attempts", gorm.Expr("attempts + 1")).Error
		}
		return tx.Delete(&verification).Error
	})
	if err != nil {
		return err
	}
	if invalid {
		return ErrSecurityKeyIncorrect
	}
	return nil
}

func ConfirmSecurityKey(userID int, email, value, code string) error {
	if err := ValidateSecurityKey(value); err != nil {
		return err
	}
	if code == "" {
		return ErrSecurityKeyIncorrect
	}
	hash, err := common.Password2Hash(value)
	if err != nil {
		return err
	}
	invalidCode := false
	err = DB.Transaction(func(tx *gorm.DB) error {
		var user User
		if err := lockForUpdate(tx).Select("id", "email").First(&user, userID).Error; err != nil {
			return err
		}
		if email == "" || !strings.EqualFold(user.Email, email) {
			return ErrSecurityKeyEmailRequired
		}
		var attempt SecurityKeyAttempt
		if err := tx.First(&attempt, "user_id = ?", userID).Error; err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		}
		if attempt.LockedUntil > time.Now().Unix() {
			return ErrSecurityKeyLocked
		}
		var verification SecurityKeyCode
		if err := lockForUpdate(tx).First(&verification, "user_id = ?", userID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return ErrSecurityKeyIncorrect
			}
			return err
		}
		if verification.ExpiresAt <= time.Now().Unix() || verification.Attempts >= 5 || !strings.EqualFold(verification.Email, email) {
			return ErrSecurityKeyIncorrect
		}
		if !common.ValidatePasswordAndHash(code, verification.CodeHash) {
			invalidCode = true
			if err := tx.Model(&SecurityKeyCode{}).Where("user_id = ?", userID).Update("attempts", gorm.Expr("attempts + 1")).Error; err != nil {
				return err
			}
			return nil
		}
		if err := tx.Model(&User{}).Where("id = ?", userID).Update("security_key_hash", hash).Error; err != nil {
			return err
		}
		if err := tx.Where("user_id = ?", userID).Delete(&SecurityKeyAttempt{}).Error; err != nil {
			return err
		}
		return tx.Delete(&verification).Error
	})
	if err != nil {
		return err
	}
	if invalidCode {
		return ErrSecurityKeyIncorrect
	}
	return nil
}

func VerifySecurityKey(userID int, value string) error {
	result := error(nil)
	err := DB.Transaction(func(tx *gorm.DB) error {
		var user User
		if err := lockForUpdate(tx).Select("id", "security_key_hash").First(&user, userID).Error; err != nil {
			return err
		}
		if user.SecurityKeyHash == "" {
			result = ErrSecurityKeyMissing
			return nil
		}
		var attempt SecurityKeyAttempt
		err := tx.First(&attempt, "user_id = ?", userID).Error
		if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		}
		now := time.Now().Unix()
		if attempt.LockedUntil > now {
			result = ErrSecurityKeyLocked
			return nil
		}
		if common.ValidatePasswordAndHash(value, user.SecurityKeyHash) {
			if attempt.UserID != 0 {
				return tx.Delete(&attempt).Error
			}
			return nil
		}
		result = ErrSecurityKeyIncorrect
		if attempt.UserID == 0 {
			return tx.Create(&SecurityKeyAttempt{UserID: userID, Failures: 1}).Error
		}
		if attempt.LockedUntil != 0 {
			attempt.Failures = 0
		}
		attempt.Failures++
		attempt.LockedUntil = 0
		if attempt.Failures >= maxSecurityKeyFailures {
			attempt.LockedUntil = now + int64((24 * time.Hour).Seconds())
			result = ErrSecurityKeyJustLocked
		}
		return tx.Model(&attempt).Updates(map[string]any{"failures": attempt.Failures, "locked_until": attempt.LockedUntil}).Error
	})
	if err != nil {
		return err
	}
	return result
}
