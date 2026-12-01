package model

import (
	"fmt"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestSearchAllTopUpsMatchesUserIdentityFields(t *testing.T) {
	truncateTables(t)

	users := []User{
		{Username: "wallet-alice", DisplayName: "Alice Wallet", Email: "alice@example.com", Password: "unused", Status: common.UserStatusEnabled, AffCode: "wallet-alice-code"},
		{Username: "wallet-bob", DisplayName: "Bob Wallet", Email: "bob@example.com", Password: "unused", Status: common.UserStatusEnabled, AffCode: "wallet-bob-code"},
	}
	require.NoError(t, DB.Create(&users).Error)
	for index, user := range users {
		require.NoError(t, DB.Create(&TopUp{
			UserId:  user.Id,
			TradeNo: fmt.Sprintf("wallet-search-%d", index+1),
			Status:  common.TopUpStatusPending,
		}).Error)
	}

	pageInfo := &common.PageInfo{Page: 1, PageSize: 10}

	for _, testCase := range []struct {
		name    string
		keyword string
	}{
		{name: "username", keyword: "wallet-alice"},
		{name: "display name", keyword: "Alice Wallet"},
		{name: "email", keyword: "alice@example.com"},
		{name: "user ID", keyword: fmt.Sprintf("%d", users[0].Id)},
	} {
		t.Run(testCase.name, func(t *testing.T) {
			topups, total, err := SearchAllTopUps(testCase.keyword, pageInfo)
			require.NoError(t, err)
			require.Len(t, topups, 1)
			assert.EqualValues(t, 1, total)
			assert.Equal(t, users[0].Id, topups[0].UserId)
		})
	}
}
