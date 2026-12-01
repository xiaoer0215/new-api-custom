package model

import (
	"errors"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestSecurityKeyPolicy(t *testing.T) {
	for _, input := range []string{"123456", "987654", "12345678", "abcdefgh", "000000", "qwerty", "112233", "123123", "abcabc"} {
		assert.ErrorIs(t, ValidateSecurityKey(input), ErrSecurityKeyTooSimple, input)
	}
	for _, input := range []string{"abc", "12345678901", " 8Gz!5k ", "a b1234"} {
		assert.ErrorIs(t, ValidateSecurityKey(input), ErrSecurityKeyInvalid, input)
	}
	assert.NoError(t, ValidateSecurityKey("8Gz!5k"))
}

func TestSecurityKeyCodeIsOneTimeAndBoundToEmail(t *testing.T) {
	truncateTables(t)
	require.NoError(t, DB.AutoMigrate(&SecurityKeyCode{}, &SecurityKeyAttempt{}, &RedPacketVerificationCode{}))
	t.Cleanup(func() {
		DB.Exec("DELETE FROM security_key_codes")
		DB.Exec("DELETE FROM security_key_attempts")
		DB.Exec("DELETE FROM red_packet_verification_codes")
	})
	user := &User{Username: "key-owner", Password: "password", Email: "owner@example.com"}
	require.NoError(t, DB.Create(user).Error)
	require.NoError(t, StoreSecurityKeyCode(user.Id, user.Email, "a1b2c3"))
	assert.ErrorIs(t, ConfirmSecurityKey(user.Id, "changed@example.com", "8Gz!5k", "a1b2c3"), ErrSecurityKeyEmailRequired)
	for range 5 {
		assert.ErrorIs(t, ConfirmSecurityKey(user.Id, user.Email, "8Gz!5k", "wrong"), ErrSecurityKeyIncorrect)
	}
	assert.ErrorIs(t, ConfirmSecurityKey(user.Id, user.Email, "8Gz!5k", "a1b2c3"), ErrSecurityKeyIncorrect)
	require.NoError(t, StoreSecurityKeyCode(user.Id, user.Email, "d4e5f6"))
	require.NoError(t, ConfirmSecurityKey(user.Id, user.Email, "8Gz!5k", "d4e5f6"))
	assert.ErrorIs(t, ConfirmSecurityKey(user.Id, user.Email, "8Gz!5k", "d4e5f6"), ErrSecurityKeyIncorrect)
	assert.NoError(t, VerifySecurityKey(user.Id, "8Gz!5k"))
	assert.ErrorIs(t, VerifySecurityKey(user.Id, "wrong"), ErrSecurityKeyIncorrect)
	remaining, activeLock, err := SecurityKeyAttemptStatus(user.Id)
	require.NoError(t, err)
	assert.Equal(t, 4, remaining)
	assert.Zero(t, activeLock)
	for range 3 {
		assert.ErrorIs(t, VerifySecurityKey(user.Id, "wrong"), ErrSecurityKeyIncorrect)
	}
	remaining, activeLock, err = SecurityKeyAttemptStatus(user.Id)
	require.NoError(t, err)
	assert.Equal(t, 1, remaining)
	assert.Zero(t, activeLock)
	assert.ErrorIs(t, VerifySecurityKey(user.Id, "wrong"), ErrSecurityKeyJustLocked)
	assert.ErrorIs(t, VerifySecurityKey(user.Id, "8Gz!5k"), ErrSecurityKeyLocked)
	remaining, activeLock, err = SecurityKeyAttemptStatus(user.Id)
	require.NoError(t, err)
	assert.Zero(t, remaining)
	assert.Positive(t, activeLock)
	require.NoError(t, DB.Model(&SecurityKeyAttempt{}).Where("user_id = ?", user.Id).Update("locked_until", time.Now().Add(-time.Minute).Unix()).Error)
	remaining, activeLock, err = SecurityKeyAttemptStatus(user.Id)
	require.NoError(t, err)
	assert.Equal(t, 5, remaining)
	assert.Zero(t, activeLock)
	require.NoError(t, DB.Model(&SecurityKeyAttempt{}).Where("user_id = ?", user.Id).Update("locked_until", time.Now().Add(24*time.Hour).Unix()).Error)
	lockedUntil, err := SecurityKeyLockedUntil(user.Id)
	require.NoError(t, err)
	assert.GreaterOrEqual(t, lockedUntil-time.Now().Unix(), int64(23*time.Hour/time.Second))
	require.NoError(t, StoreSecurityKeyCode(user.Id, user.Email, "z9y8x7"))
	assert.ErrorIs(t, ConfirmSecurityKey(user.Id, user.Email, "New8!key", "z9y8x7"), ErrSecurityKeyLocked)
	var saved User
	require.NoError(t, DB.First(&saved, user.Id).Error)
	assert.NotEqual(t, "8Gz!5k", saved.SecurityKeyHash)
	assert.True(t, common.ValidatePasswordAndHash("8Gz!5k", saved.SecurityKeyHash))
	assert.False(t, errors.Is(VerifySecurityKey(user.Id, "8Gz!5k"), ErrSecurityKeyMissing))
}

func TestRedPacketVerificationCodeIsBoundToAmountAndOneTime(t *testing.T) {
	truncateTables(t)
	require.NoError(t, DB.AutoMigrate(&RedPacketVerificationCode{}))
	t.Cleanup(func() { DB.Exec("DELETE FROM red_packet_verification_codes") })
	require.NoError(t, StoreRedPacketVerificationCode(9, "owner@example.com", "123abc", 5100))
	assert.ErrorIs(t, ConfirmRedPacketVerificationCode(9, "owner@example.com", "123abc", 5200), ErrSecurityKeyIncorrect)
	require.NoError(t, ConfirmRedPacketVerificationCode(9, "owner@example.com", "123abc", 5100))
	assert.ErrorIs(t, ConfirmRedPacketVerificationCode(9, "owner@example.com", "123abc", 5100), ErrSecurityKeyIncorrect)
}
