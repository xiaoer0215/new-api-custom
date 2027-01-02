package model

import (
	"fmt"
	"html"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestTopUpPaidAmountUsesProviderReceiptWhenAvailable(t *testing.T) {
	assert.Equal(t, "CNY 128.50", topUpPaidAmount(&TopUp{PaidCurrency: "cny", PaidAmountCents: 12850, Money: 18.12}))
	assert.Equal(t, "", topUpPaidAmount(&TopUp{Money: 18.12}))
	assert.Equal(t, "USD 0.01", topUpPaidAmount(&TopUp{PaidCurrency: "USD", PaidAmountCents: 1}))
}

func TestSettlementEmailsUseSeparateReceiptAndPrivateReferralTemplates(t *testing.T) {
	inviter, payer := affiliateFixture(t)
	display := operation_setting.GetGeneralSetting()
	previousDisplay, previousQueue, previousOptions := display.QuotaDisplayType, queueSettlementEmail, common.OptionMap
	t.Cleanup(func() {
		display.QuotaDisplayType, queueSettlementEmail, common.OptionMap = previousDisplay, previousQueue, previousOptions
	})
	display.QuotaDisplayType = operation_setting.QuotaDisplayTypeUSD
	templates := common.EmailTemplateConfig{Templates: []common.EmailTemplate{
		{Event: common.EmailTemplateTopUpCredited, Language: "en", Subject: "Receipt {{.Amount}}",
			HTML: "{{.SystemName}}|{{.Amount}}|{{.PaidAmount}}|{{.PaymentMethod}}|{{.TradeNo}}|{{.CompletedAt}}"},
		{Event: common.EmailTemplateAffiliateCommission, Language: "zh-CN", Subject: "佣金 {{.Commission}}",
			HTML: "{{.SystemName}}|{{.Commission}}|{{.CommissionKind}}|{{.Percentage}}|{{.State}}|{{.AvailableAt}}|{{.Invitee}}|{{.TopUpAmount}}|{{.TradeNo}}|{{.}}"},
	}}
	require.NoError(t, common.PrepareEmailTemplateConfig(&templates, 0))
	data, err := common.Marshal(templates)
	require.NoError(t, err)
	common.OptionMap = map[string]string{common.EmailTemplateOptionKey: string(data)}
	const buyerMail, referrerMail = "buyer@example.test", "referrer@example.test"
	require.NoError(t, DB.Model(&payer).Updates(map[string]any{
		"email": buyerMail, "setting": `{"language":"en"}`, "display_name": "private-payer",
	}).Error)
	require.NoError(t, DB.Model(&inviter).Updates(map[string]any{"email": referrerMail, "setting": `{"language":"zh-CN"}`}).Error)
	order := &TopUp{UserId: payer.Id, TradeNo: "private-order", Status: common.TopUpStatusSuccess, PaymentMethod: "alipay",
		PaidCurrency: "CNY", PaidAmountCents: 7230, CompleteTime: 1760000000,
		affiliateCommissionForEmail: &AffiliateCommissionRecord{
			InviterId: inviter.Id, UserId: payer.Id, CommissionQuota: 1000, CommissionPercentageSnapshot: 10,
			TradeNo: "private-order", TopUpQuota: 10000, CommissionKind: "first", State: AffiliateCommissionAvailable, AvailableAt: 1760000000,
		},
	}
	sent := map[string][]string{}
	queueSettlementEmail = func(subject, recipient, body string) {
		sent[recipient] = append(sent[recipient], subject+"|"+html.UnescapeString(body))
	}
	notifyTopUpEmailAfterCommit(order, 10000)
	require.Len(t, sent, 2)
	require.Len(t, sent[buyerMail], 1)
	require.Len(t, sent[referrerMail], 1)
	date := time.Unix(order.CompleteTime, 0).Format("2006-01-02 15:04:05 -07:00")
	assert.Contains(t, sent[buyerMail][0], "Receipt $10.00")
	assert.Contains(t, sent[buyerMail][0], "|$10.00|CNY 72.30|alipay|private-order|"+date)
	reward := sent[referrerMail][0]
	assert.Contains(t, reward, "佣金 $1.00")
	assert.Contains(t, reward, "|$1.00|首次充值|10%|已可用|"+date)
	for _, private := range []string{buyerMail, "private-payer", "private-order", "alipay", "$10.00", "72.30"} {
		assert.NotContains(t, reward, private)
	}
}

func TestRechargeEmailSeparatesPrivateReceiptAndAnonymousCommissionAfterCommit(t *testing.T) {
	inviter, payer := affiliateFixture(t)
	display := operation_setting.GetGeneralSetting()
	previousDisplay, previousQueue := display.QuotaDisplayType, queueSettlementEmail
	previousOptions, previousLang := common.OptionMap, common.DefaultLanguage
	t.Cleanup(func() {
		display.QuotaDisplayType, queueSettlementEmail = previousDisplay, previousQueue
		common.OptionMap, common.DefaultLanguage = previousOptions, previousLang
	})
	display.QuotaDisplayType = operation_setting.QuotaDisplayTypeUSD
	common.DefaultLanguage = "zh-TW"
	// Even templates that print the entire context must not reveal source data.
	templates := common.EmailTemplateConfig{Templates: []common.EmailTemplate{
		{Event: common.EmailTemplateUserNotification, Language: "zh-TW",
			Subject: "{{.Title}}", HTML: "{{.SystemName}} {{.Title}} {{.Content}} {{.}}"},
		{Event: common.EmailTemplateUserNotification, Language: "en",
			Subject: "{{.Title}}", HTML: "{{.SystemName}} {{.Title}} {{.Content}} {{.}}"},
	}}
	require.NoError(t, common.PrepareEmailTemplateConfig(&templates, 0))
	data, err := common.Marshal(templates)
	require.NoError(t, err)
	common.OptionMap = map[string]string{common.EmailTemplateOptionKey: string(data)}
	const payerMail, inviterMail = "payer@example.test", "inviter@example.test"
	require.NoError(t, DB.Model(&inviter).Update("email", inviterMail).Error)
	require.NoError(t, DB.Model(&payer).Updates(map[string]any{
		"username": "顧", "display_name": "private-name", "email": payerMail, "setting": `{"language":"ja"}`,
	}).Error)
	order := TopUp{UserId: payer.Id, TradeNo: fmt.Sprintf("private-%d-ZX9ACB7", payer.Id), PaymentOrderNo: "private-provider",
		Money: 10, Amount: 10, CreditAmount: 10, PaymentMethod: "alipay", PaymentProvider: PaymentProviderEpay,
		GroupSnapshot: "default", Status: common.TopUpStatusPending}
	require.NoError(t, DB.Create(&order).Error)
	sent := make(map[string][]string)
	queueSettlementEmail = func(subject, recipient, body string) {
		var stored TopUp
		require.NoError(t, DB.First(&stored, order.Id).Error)
		assert.Equal(t, common.TopUpStatusSuccess, stored.Status)
		var commission AffiliateCommissionRecord
		require.NoError(t, DB.Where("top_up_id = ?", stored.Id).First(&commission).Error)
		assert.Equal(t, inviter.Id, commission.InviterId)
		sent[recipient] = append(sent[recipient], subject+"\n"+body)
	}
	receipt := TopUpPaidReceipt{Currency: "CNY", Amount: "72.30"}
	// A failed commission debit rolls back both the credit and its notifications.
	require.NoError(t, DB.Model(&inviter).Update("aff_quota", common.MaxWalletQuota).Error)
	_, err = RechargeEpay(order.TradeNo, "alipay", "", receipt)
	require.EqualError(t, err, "affiliate balance limit exceeded")
	assert.Empty(t, sent)
	require.NoError(t, DB.Model(&inviter).Update("aff_quota", 0).Error)
	common.AffiliateHoldDays = 7
	_, err = RechargeEpay(order.TradeNo, "alipay", "", receipt)
	require.NoError(t, err)
	_, err = RechargeEpay(order.TradeNo, "alipay", "", receipt)
	require.ErrorIs(t, err, ErrTopUpStatusInvalid)
	require.NoError(t, ManualCompleteTopUp(order.TradeNo, ""))
	_, err = SettleAffiliateCommissionByTradeNo(order.TradeNo)
	require.NoError(t, err)
	require.Len(t, sent, 2)
	require.Len(t, sent[payerMail], 1)
	require.Len(t, sent[inviterMail], 1)
	assert.Contains(t, sent[payerMail][0], "Top-up credited")
	assert.Contains(t, sent[payerMail][0], "credited by $10.00")
	assert.Contains(t, sent[payerMail][0], "Payment: CNY 72.30. Method: alipay. Order: "+order.TradeNo)
	reward := sent[inviterMail][0]
	assert.Contains(t, reward, "推廣佣金凍結中")
	assert.Contains(t, reward, "首次儲值")
	assert.Contains(t, reward, "佣金 $1.00，佣金比例為 10%")
	for _, private := range []string{"顧", "private", "ZX9ACB7", payerMail, "UserID", "UserId", "Username", "Email:", "72.30", "alipay"} {
		assert.NotContains(t, reward, private)
	}
}

func TestInviteRewardEmailIsAnonymousAndOnlySentAfterCredit(t *testing.T) {
	inviter, invitee := affiliateFixture(t)
	previousReward, previousQueue := common.QuotaForInviter, queueSettlementEmail
	previousSystemName, previousLanguage := common.SystemName, common.DefaultLanguage
	previousOptions := common.OptionMap
	t.Cleanup(func() {
		common.OptionMapRWMutex.Lock()
		common.QuotaForInviter, queueSettlementEmail = previousReward, previousQueue
		common.SystemName, common.DefaultLanguage = previousSystemName, previousLanguage
		common.OptionMap = previousOptions
		common.OptionMapRWMutex.Unlock()
	})
	common.OptionMapRWMutex.Lock()
	common.QuotaForInviter = 2500
	common.SystemName, common.DefaultLanguage = "Test Service", "en"
	common.OptionMapRWMutex.Unlock()
	templates := common.EmailTemplateConfig{Templates: []common.EmailTemplate{{
		Event: common.EmailTemplateUserNotification, Language: "zh-CN",
		Subject: "{{.Title}}", HTML: "{{.SystemName}}|{{.Title}}|{{.Content}}|{{.}}",
	}}}
	require.NoError(t, common.PrepareEmailTemplateConfig(&templates, 0))
	data, err := common.Marshal(templates)
	require.NoError(t, err)
	common.OptionMap = map[string]string{common.EmailTemplateOptionKey: string(data)}
	const recipient = "referrer@example.test"
	require.NoError(t, DB.Model(&inviter).Updates(map[string]any{
		"email": recipient, "setting": `{"language":"zh-CN"}`,
	}).Error)
	const inviteeName, inviteeMail = "private-invitee", "private-invitee@example.test"
	require.NoError(t, DB.Model(&invitee).Updates(map[string]any{
		"username": inviteeName, "email": inviteeMail,
	}).Error)

	var sentSubject, sentBody string
	queueSettlementEmail = func(subject, to, body string) {
		assert.Equal(t, recipient, to)
		var stored User
		require.NoError(t, DB.First(&stored, inviter.Id).Error)
		assert.Equal(t, 2500, stored.AffQuota)
		assert.Equal(t, 2500, stored.AffHistoryQuota)
		assert.Equal(t, 1, stored.AffCount)
		sentSubject, sentBody = subject, body
	}
	require.NoError(t, inviteUser(inviter.Id))
	assert.Equal(t, "邀请奖励已到账", sentSubject)
	assert.Contains(t, sentBody, "Test Service|邀请奖励已到账|一位受邀用户已完成注册，您的推广账户已到账 "+inboxQuota(2500)+"。")
	for _, private := range []string{inviteeName, inviteeMail, "Invitee", "UserId", "Username", "Email:", recipient} {
		assert.NotContains(t, sentBody, private)
	}

	sentSubject, sentBody = "", ""
	common.OptionMapRWMutex.Lock()
	common.QuotaForInviter = 0
	common.OptionMapRWMutex.Unlock()
	require.NoError(t, inviteUser(inviter.Id))
	assert.Empty(t, sentSubject)
	assert.Empty(t, sentBody)
	common.OptionMapRWMutex.Lock()
	common.QuotaForInviter = 2500
	common.OptionMapRWMutex.Unlock()
	require.ErrorIs(t, inviteUser(inviter.Id+10000), gorm.ErrRecordNotFound)
	assert.Empty(t, sentSubject)
}
