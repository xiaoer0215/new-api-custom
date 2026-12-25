package model

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestAffiliatePartialWithdrawalReturnsOnlyDifference(t *testing.T) {
	for _, account := range []string{AffiliateWithdrawalAccountTypeBalance, AffiliateWithdrawalAccountTypeAlipay, AffiliateWithdrawalAccountTypeUSDT} {
		t.Run(account, func(t *testing.T) {
			user, _ := affiliateFixture(t)
			enabled, balance, alipay, usdt, minimum := common.AffiliateWithdrawEnabled, common.AffiliateWithdrawBalanceEnabled,
				common.AffiliateWithdrawAlipayEnabled, common.AffiliateWithdrawUSDTEnabled, common.AffiliateMinWithdrawQuota
			t.Cleanup(func() {
				common.AffiliateWithdrawEnabled, common.AffiliateWithdrawBalanceEnabled = enabled, balance
				common.AffiliateWithdrawAlipayEnabled, common.AffiliateWithdrawUSDTEnabled, common.AffiliateMinWithdrawQuota = alipay, usdt, minimum
			})
			common.AffiliateWithdrawEnabled, common.AffiliateWithdrawBalanceEnabled = true, true
			common.AffiliateWithdrawAlipayEnabled, common.AffiliateWithdrawUSDTEnabled, common.AffiliateMinWithdrawQuota = true, true, 1
			const requested = 500_000
			paid := 400_000
			require.NoError(t, DB.Model(&user).Updates(map[string]any{
				"quota": 250, "aff_quota": requested, "aff_history": requested,
			}).Error)
			w, err := CreateAffiliateWithdrawal(user.Id, requested, account, "test-account", "", "")
			require.NoError(t, err)
			approved, err := ReviewAffiliateWithdrawal(w.Id, 99, AffiliateWithdrawalStatusApproved, "awaiting payment")
			require.NoError(t, err)
			assert.Equal(t, "awaiting payment", approved.ReviewNote)
			assert.Zero(t, approved.PaidAmount)
			assert.Zero(t, approved.ReturnedAmount)
			pending, err := GetUserAffiliateWithdrawingQuota(user.Id)
			require.NoError(t, err)
			assert.Equal(t, requested, pending)
			result, err := ReviewAffiliateWithdrawalWithAmount(w.Id, 99, AffiliateWithdrawalStatusPaid, "reviewed", &paid)
			require.NoError(t, err)
			assert.Equal(t, AffiliateWithdrawalStatusPartial, result.Status)
			assert.Equal(t, requested, result.Amount)
			assert.Equal(t, paid, result.PaidAmount)
			assert.Equal(t, requested-paid, result.ReturnedAmount)
			for _, status := range []string{AffiliateWithdrawalStatusPaid, AffiliateWithdrawalStatusRejected, AffiliateWithdrawalStatusApproved} {
				_, err = ReviewAffiliateWithdrawal(w.Id, 99, status, "duplicate")
				require.Error(t, err)
			}
			require.NoError(t, DB.First(&user, user.Id).Error)
			expectedWallet := 250
			if account == AffiliateWithdrawalAccountTypeBalance {
				expectedWallet += paid
			}
			assert.Equal(t, expectedWallet, user.Quota)
			assert.Equal(t, requested-paid, user.AffQuota)
			assert.Equal(t, requested, user.AffHistoryQuota)
			pending, err = GetUserAffiliateWithdrawingQuota(user.Id)
			require.NoError(t, err)
			assert.Zero(t, pending)

			page := &common.PageInfo{Page: 1, PageSize: 10}
			admin, total, err := GetAffiliateWithdrawals(page, AffiliateWithdrawalStatusPartial, user.Username)
			require.NoError(t, err)
			require.EqualValues(t, 1, total)
			require.Len(t, admin, 1)
			assert.Equal(t, user.Username, admin[0].UserUsername)
			history, _, err := GetUserAffiliateWithdrawals(user.Id, page)
			require.NoError(t, err)
			require.Len(t, history, 1)
			for _, entry := range []*AffiliateWithdrawal{admin[0], history[0]} {
				assert.Equal(t, requested, entry.Amount)
				assert.Equal(t, paid, entry.PaidAmount)
				assert.Equal(t, requested-paid, entry.ReturnedAmount)
				assert.Equal(t, AffiliateWithdrawalStatusPartial, entry.Status)
				assert.Equal(t, "reviewed", entry.ReviewNote)
			}
			ranks, _, err := GetAdminAffiliateTotalRanking(page, user.Username)
			require.NoError(t, err)
			require.Len(t, ranks, 1)
			assert.Equal(t, paid, ranks[0].WithdrawPaidQuota)
			assert.Equal(t, paid, ranks[0].WithdrawTotalQuota)
			assert.Zero(t, ranks[0].TransferredQuota)
		})
	}
}

func TestAffiliatePartialWithdrawalRollsBackReturnIfWalletFull(t *testing.T) {
	user, _ := affiliateFixture(t)
	require.NoError(t, DB.Model(&user).Update("quota", common.MaxWalletQuota).Error)
	w := AffiliateWithdrawal{UserId: user.Id, Status: AffiliateWithdrawalStatusPending, Amount: 500, AccountType: AffiliateWithdrawalAccountTypeBalance}
	require.NoError(t, DB.Create(&w).Error)
	paid := 400
	_, err := ReviewAffiliateWithdrawalWithAmount(w.Id, 99, AffiliateWithdrawalStatusPaid, "", &paid)
	require.ErrorIs(t, err, ErrTopUpQuotaLimitExceeded)
	require.NoError(t, DB.First(&user, user.Id).Error)
	assert.Zero(t, user.AffQuota)
	assert.Equal(t, common.MaxWalletQuota, user.Quota)
	require.NoError(t, DB.First(&w, w.Id).Error)
	assert.Equal(t, AffiliateWithdrawalStatusPending, w.Status)
	assert.Zero(t, w.PaidAmount)
}

func TestAffiliateWithdrawalLegacyPaidAndRejectedAmounts(t *testing.T) {
	user, _ := affiliateFixture(t)
	rows := []AffiliateWithdrawal{
		{UserId: user.Id, Amount: 100, Status: AffiliateWithdrawalStatusPaid},
		{UserId: user.Id, Amount: 200, Status: AffiliateWithdrawalStatusRejected},
		{UserId: user.Id, Amount: 300, Status: AffiliateWithdrawalStatusPending, AccountType: AffiliateWithdrawalAccountTypeAlipay},
	}
	require.NoError(t, DB.Create(&rows).Error)
	_, err := ReviewAffiliateWithdrawal(rows[2].Id, 99, AffiliateWithdrawalStatusPaid, "")
	require.NoError(t, err)
	page := &common.PageInfo{Page: 1, PageSize: 10}
	history, _, err := GetUserAffiliateWithdrawals(user.Id, page)
	require.NoError(t, err)
	require.Len(t, history, 3)
	assert.Equal(t, 300, history[0].PaidAmount)
	assert.Zero(t, history[0].ReturnedAmount)
	assert.Equal(t, 200, history[1].ReturnedAmount)
	assert.Zero(t, history[1].PaidAmount)
	assert.Equal(t, 100, history[2].PaidAmount)
	ranks, _, err := GetAdminAffiliateTotalRanking(page, user.Username)
	require.NoError(t, err)
	require.Len(t, ranks, 1)
	assert.Equal(t, 400, ranks[0].WithdrawPaidQuota)
	assert.Equal(t, 400, ranks[0].WithdrawTotalQuota)
}
