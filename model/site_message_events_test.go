package model

import (
	"errors"
	"fmt"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func prepareInboxWallet(t *testing.T) {
	t.Helper()
	truncateTables(t)
	require.NoError(t, DB.AutoMigrate(&TopUpRefund{}, &Redemption{}))
	display := operation_setting.GetGeneralSetting()
	oldDisplay, oldUnit := display.QuotaDisplayType, common.QuotaPerUnit
	display.QuotaDisplayType, common.QuotaPerUnit = operation_setting.QuotaDisplayTypeUSD, 500000
	t.Cleanup(func() {
		display.QuotaDisplayType, common.QuotaPerUnit = oldDisplay, oldUnit
		for _, row := range []any{&TopUpRefund{}, &Redemption{}} {
			require.NoError(t, DB.Unscoped().Where("1 = 1").Delete(row).Error)
		}
	})
	insertUserForPaymentGuardTest(t, 804, 0)
}

func TestInboxWalletCreditRefundAndReplay(t *testing.T) {
	prepareInboxWallet(t)
	events := common.SubscribeConsoleEvents(804, false)
	require.NotNil(t, events)
	defer events.Close()
	order := TopUp{UserId: 804, TradeNo: "inbox-credit", Amount: 8, CreditAmount: 10, Money: 8,
		PaymentProvider: PaymentProviderWaffoPancake, PaymentMethod: PaymentMethodWaffoPancake, GroupSnapshot: "default",
		Status: common.TopUpStatusPending}
	require.NoError(t, DB.Create(&order).Error)
	require.Error(t, RechargeWaffo(order.TradeNo, ""))
	assert.Empty(t, events.Take())
	assert.Equal(t, common.TopUpStatusPending, getTopUpStatusForPaymentGuardTest(t, order.TradeNo))
	assertInboxCount(t, 804, 0)
	for attempt := range 2 {
		require.NoError(t, RechargeWaffoPancake(order.TradeNo, TopUpPaidReceipt{Currency: "CNY", Amount: "8.00"}))
		if attempt == 0 {
			assert.ElementsMatch(t, []common.ConsoleTopic{common.ConsoleBalance, common.ConsoleMessages}, events.Take())
		} else {
			assert.Empty(t, events.Take())
		}
	}
	messages, count, err := GetUserSiteMessages(804, 1, 10)
	require.NoError(t, err)
	require.EqualValues(t, 1, count)
	require.Len(t, messages, 1)
	first := messages[0]
	assert.Equal(t, "billing", first.Category)
	assert.Equal(t, "wallet.topup", first.Source)
	assert.Contains(t, first.ContentZh, "$10.00")
	assert.Contains(t, first.ContentEn, "$10.00")
	assert.NotContains(t, first.ContentEn, "CNY")
	assert.NotContains(t, first.ContentZh, "实付")
	assert.NotEmpty(t, first.PublicId)
	_, err = GetUserSiteMessage(805, first.PublicId)
	require.ErrorIs(t, err, gorm.ErrRecordNotFound)
	assertInboxCount(t, 805, 0)
	for attempt := range 2 {
		_, replay, err := RecordTopUpRefund(order.TradeNo, 3, common.RoleRootUser, "inbox-refund-replay", "2.00", "private note")
		require.NoError(t, err)
		assert.Equal(t, attempt == 1, replay)
	}
	messages, _, err = GetUserSiteMessages(804, 1, 10)
	require.NoError(t, err)
	require.Len(t, messages, 2)
	assert.Equal(t, "wallet.refund", messages[0].Source)
	assert.Contains(t, messages[0].ContentZh, "$2.50")
	assert.NotContains(t, messages[0].ContentZh, "private note")
	var user User
	require.NoError(t, DB.First(&user, 804).Error)
	assert.Equal(t, 3750000, user.Quota)
}

func TestInboxOnlineCreditMatchesWalletAndCallback(t *testing.T) {
	prepareInboxWallet(t)
	order := TopUp{UserId: 804, TradeNo: "inbox-epay", Amount: 3, CreditAmount: 3, Money: 6, FeeDeductMode: true,
		PaymentProvider: PaymentProviderEpay, PaymentMethod: "alipay", GroupSnapshot: "default", Status: common.TopUpStatusPending}
	require.NoError(t, DB.Create(&order).Error)
	receipt := TopUpPaidReceipt{Currency: "CNY", Amount: "6.00"}
	credited, err := RechargeEpay(order.TradeNo, "alipay", "", receipt)
	require.NoError(t, err)
	require.Equal(t, 1500000, credited)
	var user User
	require.NoError(t, DB.First(&user, 804).Error)
	assert.Equal(t, credited, user.Quota)
	_, err = RechargeEpay(order.TradeNo, "alipay", "", receipt)
	require.ErrorIs(t, err, ErrTopUpStatusInvalid)
	messages, _, err := GetUserSiteMessages(804, 1, 10)
	require.NoError(t, err)
	require.Len(t, messages, 1)
	assert.Contains(t, messages[0].ContentZh, "充值成功，$3.00 已存入您的钱包")
	assert.NotContains(t, messages[0].ContentZh, "实付")
}

func TestInboxLegacyTopUpPresentation(t *testing.T) {
	prepareInboxWallet(t)
	legacy := SiteMessage{UserId: 804, Source: "wallet.topup", Category: "billing",
		ContentZh: "<p>实际到账 $1.00。实付 CNY 2.11。可在钱包的充值记录中查看明细。</p>",
		ContentEn: "<p>Your wallet was credited $1.00. Payment received: CNY 2.11. See your wallet history for details.</p>"}
	require.NoError(t, insertSiteMessage(DB, &legacy))
	items, _, err := GetUserSiteMessages(804, 1, 10)
	require.NoError(t, err)
	require.Len(t, items, 1)
	assert.Contains(t, items[0].ContentZh, "充值成功，$1.00 已存入您的钱包")
	assert.NotContains(t, items[0].ContentEn, "CNY")
	detail, err := GetUserSiteMessage(804, legacy.PublicId)
	require.NoError(t, err)
	assert.Equal(t, items[0].ContentZh, detail.ContentZh)
	assert.Equal(t, items[0].ContentEn, detail.ContentEn)
	var raw SiteMessage
	require.NoError(t, DB.First(&raw, legacy.Id).Error)
	assert.Equal(t, legacy.ContentZh, raw.ContentZh)
	assert.Equal(t, legacy.ContentEn, raw.ContentEn)
}

func TestInboxRollbackAndFailedCredit(t *testing.T) {
	prepareInboxWallet(t)
	errAbort := errors.New("cancel test order")
	err := DB.Transaction(func(tx *gorm.DB) error {
		require.NoError(t, creditTopUpWithAffiliate(tx, &TopUp{UserId: 804}, 500000, nil))
		var total int64
		require.NoError(t, tx.Model(&SiteMessage{}).Where("user_id = ?", 804).Count(&total).Error)
		assert.EqualValues(t, 1, total)
		return errAbort
	})
	require.ErrorIs(t, err, errAbort)
	assertInboxCount(t, 804, 0)
	require.ErrorIs(t, creditTopUpWithAffiliate(DB, &TopUp{UserId: 804}, 0, nil), ErrInvalidTopUpQuota)
	assertInboxCount(t, 804, 0)
	var user User
	require.NoError(t, DB.First(&user, 804).Error)
	assert.Zero(t, user.Quota)
}

func TestInboxSubscriptionAndRedemption(t *testing.T) {
	prepareInboxWallet(t)
	code := Redemption{Key: "private-redemption", Name: "gift", Quota: 10000000, Status: common.RedemptionCodeStatusEnabled}
	require.NoError(t, DB.Create(&code).Error)
	credit, err := Redeem(code.Key, 804)
	require.NoError(t, err)
	require.Equal(t, 10000000, credit)
	_, err = Redeem(code.Key, 804)
	require.Error(t, err)
	plan := insertSubscriptionPlanForPaymentGuardTest(t, 304)
	insertSubscriptionOrderForPaymentGuardTest(t, "inbox-plan", 804, plan.Id, PaymentProviderStripe)
	for range 2 {
		require.NoError(t, CompleteSubscriptionOrder("inbox-plan", "", PaymentProviderStripe, ""))
	}
	require.NoError(t, PurchaseSubscriptionWithBalance(804, plan.Id))
	messages, _, err := GetUserSiteMessages(804, 1, 10)
	require.NoError(t, err)
	require.Len(t, messages, 3)
	assert.Contains(t, messages[0].ContentEn, "$9.99")
	assert.Equal(t, "subscription.purchase", messages[0].Source)
	assert.Equal(t, "钱包订阅购买成功", messages[0].TitleZh)
	assert.Equal(t, "subscription.purchase", messages[1].Source)
	assert.Equal(t, "Wallet subscription activated", messages[1].TitleEn)
	assert.Contains(t, messages[1].ContentZh, plan.Title)
	assert.Equal(t, "wallet.redeem", messages[2].Source)
	assert.Contains(t, messages[2].ContentZh, "$20.00")
	assert.NotContains(t, messages[2].ContentZh, code.Key)
}

func TestInboxSubscriptionCatalog(t *testing.T) {
	for _, tc := range []struct {
		name, group string
		listed      bool
		source      string
	}{
		{"member", " PRO ", true, "membership.purchase"},
		{"svip", "sVip", true, "membership.purchase"},
		{"wallet group", "pro", false, "subscription.purchase"},
		{"unrelated upgrade", "vip", true, "subscription.purchase"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			prepareInboxWallet(t)
			plan := insertSubscriptionPlanForPaymentGuardTest(t, 304)
			plan.UpgradeGroup, plan.ShowInMemberUpgrade = tc.group, tc.listed
			plan.Title = "Monthly <A&B>"
			require.NoError(t, DB.Save(plan).Error)
			require.NoError(t, DB.Model(&User{}).Where("id = ?", 804).Updates(map[string]any{
				"group": strings.TrimSpace(tc.group), "quota": 10000000,
			}).Error)
			insertSubscriptionOrderForPaymentGuardTest(t, "catalog-plan", 804, plan.Id, PaymentProviderStripe)
			for range 2 {
				require.NoError(t, CompleteSubscriptionOrder("catalog-plan", "", PaymentProviderStripe, ""))
			}
			require.NoError(t, PurchaseSubscriptionWithBalance(804, plan.Id))
			messages, total, err := GetUserSiteMessages(804, 1, 10)
			require.NoError(t, err)
			require.EqualValues(t, 2, total)
			require.Len(t, messages, 2)
			for _, m := range messages {
				assert.Equal(t, tc.source, m.Source)
				assert.Equal(t, "billing", m.Category)
				assert.Contains(t, m.ContentZh, "Monthly &lt;A&amp;B&gt;")
				if tc.source == "membership.purchase" {
					assert.Equal(t, "PRO 会员开通成功", m.TitleZh)
					assert.Contains(t, m.ContentEn, "PRO membership")
				} else {
					assert.Equal(t, "钱包订阅购买成功", m.TitleZh)
					assert.Contains(t, m.ContentEn, "wallet subscription")
				}
			}
			assert.Contains(t, messages[0].ContentEn, "$9.99")
			assert.NotContains(t, messages[1].ContentEn, "Wallet payment")
		})
	}
}

func TestLegacySubscriptionReceiptMatchesOnlyUniqueOrder(t *testing.T) {
	prepareInboxWallet(t)
	plan := insertSubscriptionPlanForPaymentGuardTest(t, 306)
	plan.UpgradeGroup, plan.ShowInMemberUpgrade = "pro", true
	require.NoError(t, DB.Save(plan).Error)
	stamp := plan.UpdatedAt + 1
	receipt := SiteMessage{
		UserId: 804, Source: "subscription.purchase", Category: "billing", CreatedAt: stamp,
		TitleZh: "订阅购买成功", TitleEn: "Subscription purchased",
		ContentZh: "<p>订阅已生效，套餐为「Guard Plan」。本次使用钱包余额 $9.99。</p>",
		ContentEn: "<p>Your subscription to Guard Plan is active. Wallet payment: $9.99.</p>",
	}
	require.NoError(t, insertSiteMessage(DB, &receipt))
	for i, userID := range []int{805, 804, 804} {
		order := SubscriptionOrder{UserId: userID, PlanId: plan.Id, Status: common.TopUpStatusSuccess,
			TradeNo: fmt.Sprintf("legacy-%d", i), CompleteTime: stamp}
		require.NoError(t, DB.Create(&order).Error)
		list, _, err := GetUserSiteMessages(804, 1, 10)
		require.NoError(t, err)
		require.Len(t, list, 1)
		detail, err := GetUserSiteMessage(804, receipt.PublicId)
		require.NoError(t, err)
		assert.Equal(t, list[0].Source, detail.Source)
		assert.Equal(t, receipt.ContentZh, detail.ContentZh)
		if i == 1 {
			assert.Equal(t, "membership.purchase", detail.Source)
			assert.Equal(t, "PRO 会员开通成功", detail.TitleZh)
		} else {
			assert.Equal(t, receipt.Source, detail.Source)
			assert.Equal(t, receipt.TitleZh, detail.TitleZh)
		}
	}
}

func assertInboxCount(t *testing.T, userID int, want int64) {
	t.Helper()
	unread, err := CountUnreadSiteMessages(userID)
	require.NoError(t, err)
	assert.Equal(t, want, unread)
}
