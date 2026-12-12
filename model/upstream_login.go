package model

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"io"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type UpstreamLogin struct {
	OwnerID    int    `gorm:"primaryKey;autoIncrement:false"`
	ChannelID  int    `gorm:"primaryKey;autoIncrement:false"`
	Ciphertext string `gorm:"type:text" json:"-"`
}

var ErrInvalidUpstreamSession = errors.New("invalid upstream session")

func upstreamSessionCipher() (cipher.AEAD, error) {
	key := sha256.Sum256([]byte("upstream-management-v1:" + common.CryptoSecret))
	block, err := aes.NewCipher(key[:])
	if err != nil {
		return nil, err
	}
	return cipher.NewGCM(block)
}

func SaveUpstreamLogin(ctx context.Context, owner, channel int, binding string, session any) error {
	return saveUpstreamLogin(DB.WithContext(ctx), owner, channel, binding, session)
}

func saveUpstreamLogin(db *gorm.DB, owner, channel int, binding string, session any) error {
	aead, err := upstreamSessionCipher()
	if err != nil {
		return err
	}
	nonce := make([]byte, aead.NonceSize())
	if _, err = io.ReadFull(rand.Reader, nonce); err != nil {
		return err
	}
	plain, err := common.Marshal(session)
	if err != nil {
		return err
	}
	raw := aead.Seal(nonce, nonce, plain, []byte(fmt.Sprintf("%d:%d:%s", owner, channel, binding)))
	login := UpstreamLogin{OwnerID: owner, ChannelID: channel, Ciphertext: base64.StdEncoding.EncodeToString(raw)}
	return db.Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "owner_id"}, {Name: "channel_id"}}, DoUpdates: clause.AssignmentColumns([]string{"ciphertext"})}).Create(&login).Error
}

func ReadUpstreamLogin(ctx context.Context, owner, channel int, binding string, session any) error {
	return readUpstreamLogin(DB.WithContext(ctx), owner, channel, binding, session)
}

func readUpstreamLogin(db *gorm.DB, owner, channel int, binding string, session any) error {
	var login UpstreamLogin
	if err := db.Where("owner_id = ? AND channel_id = ?", owner, channel).First(&login).Error; err != nil {
		return err
	}
	aead, err := upstreamSessionCipher()
	if err != nil {
		return err
	}
	raw, err := base64.StdEncoding.DecodeString(login.Ciphertext)
	if err != nil || len(raw) < aead.NonceSize() {
		return ErrInvalidUpstreamSession
	}
	plain, err := aead.Open(nil, raw[:aead.NonceSize()], raw[aead.NonceSize():], []byte(fmt.Sprintf("%d:%d:%s", owner, channel, binding)))
	if err != nil {
		return ErrInvalidUpstreamSession
	}
	return common.Unmarshal(plain, session)
}

// RenewUpstreamLogin serializes rotation of a single-use refresh credential with
// other refreshes, reconnects and disconnects. The caller rechecks expiry under lock.
func RenewUpstreamLogin(ctx context.Context, owner, channel int, binding string, session any, renew func() (bool, error)) error {
	return DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if tx.Dialector.Name() == "sqlite" {
			// SQLite needs a write reservation before the remote credential is consumed.
			if err := tx.Model(&UpstreamLogin{}).Where("owner_id = ? AND channel_id = ?", owner, channel).
				UpdateColumn("ciphertext", gorm.Expr("ciphertext")).Error; err != nil {
				return err
			}
		}
		if err := readUpstreamLogin(lockForUpdate(tx), owner, channel, binding, session); err != nil {
			return err
		}
		changed, err := renew()
		if err != nil || !changed {
			return err
		}
		return saveUpstreamLogin(tx, owner, channel, binding, session)
	})
}
