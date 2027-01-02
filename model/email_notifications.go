package model

import (
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/bytedance/gopkg/util/gopool"
)

// All settlement decisions and rendering happen after the payment commits.
// Only the mail transport runs in the background.
var queueSettlementEmail = func(subject, recipient, body string) {
	gopool.Go(func() {
		if err := common.SendEmail(subject, recipient, body); err != nil {
			common.SysError("failed to deliver a settlement email")
		}
	})
}

// FormatEmailQuota uses the same currency and precision as the wallet inbox.
func FormatEmailQuota(quota int) string {
	return inboxQuota(quota)
}

func notifyTopUpEmailAfterCommit(topUp *TopUp, quota int) {
	if topUp == nil || topUp.UserId <= 0 || quota <= 0 || topUp.Status != common.TopUpStatusSuccess {
		return
	}
	ids := []int{topUp.UserId}
	commission := topUp.affiliateCommissionForEmail
	if commission != nil && commission.InviterId > 0 && commission.CommissionQuota > commission.ReversedQuota {
		ids = append(ids, commission.InviterId)
	}
	var recipients []User
	if err := DB.Select("id", "email", "setting").Where("id IN ?", ids).Find(&recipients).Error; err != nil {
		common.SysError("failed to load settlement email recipients")
		return
	}

	for _, user := range recipients {
		language := settlementEmailLanguage(&user)
		switch {
		case user.Id == topUp.UserId:
			sendSettlementEmail(user.Email, language, common.EmailTemplateTopUpCredited, topUpCreditNotificationValues(topUp, quota, language))
		case commission != nil && user.Id == commission.InviterId:
			sendSettlementEmail(user.Email, language, common.EmailTemplateAffiliateCommission, commissionNotificationValues(commission, language))
		}
	}
}

func settlementEmailLanguage(user *User) string {
	if language := strings.TrimSpace(user.GetSetting().Language); language != "" {
		return common.ResolveEmailTemplateLanguage(language)
	}
	common.OptionMapRWMutex.RLock()
	language := common.DefaultLanguage
	common.OptionMapRWMutex.RUnlock()
	return common.ResolveEmailTemplateLanguage(language)
}

func sendSettlementEmail(recipient, language, event string, values map[string]any) {
	recipient = strings.TrimSpace(recipient)
	if recipient == "" || strings.ContainsAny(recipient, ";\r\n") || common.Validate.Var(recipient, "email") != nil {
		return
	}
	common.OptionMapRWMutex.RLock()
	systemName, fallbackLogo, baseURL := common.SystemName, common.Logo, system_setting.ServerAddress
	common.OptionMapRWMutex.RUnlock()
	values["SystemName"] = systemName
	values["LogoURL"] = common.ResolveEmailLogoURL(fallbackLogo, baseURL)
	subject, body, err := common.RenderEmailTemplate(event, language, values)
	if err != nil {
		common.SysError("failed to render settlement email")
		return
	}
	queueSettlementEmail(subject, recipient, body)
}

func topUpCreditNotificationValues(topUp *TopUp, quota int, language string) map[string]any {
	paid := topUpPaidAmount(topUp)
	if paid == "" {
		paid = common.EmailText(language, "See payment receipt", "以支付凭证为准", "以付款憑證為準")
	}
	title := common.EmailText(language, "Top-up credited", "充值到账", "儲值已入帳")
	amount, method, tradeNo := inboxQuota(quota), strings.TrimSpace(topUp.PaymentMethod), strings.TrimSpace(topUp.TradeNo)
	completedAt := time.Unix(topUp.CompleteTime, 0).Format("2006-01-02 15:04:05 -07:00")
	content := fmt.Sprintf(common.EmailText(language,
		"Your wallet was credited by %s. Payment: %s. Method: %s. Order: %s. Completed: %s.",
		"您的账户已到账 %s。实付金额：%s；支付方式：%s；订单号：%s；到账时间：%s。",
		"您的帳戶已入帳 %s。實付金額：%s；付款方式：%s；訂單編號：%s；入帳時間：%s。"),
		amount, paid, method, tradeNo, completedAt)
	return map[string]any{
		"Title": title, "Content": content, "Amount": amount, "PaidAmount": paid,
		"PaymentMethod": method, "TradeNo": tradeNo, "CompletedAt": completedAt,
	}
}

func notifyInviteRewardEmailAfterCommit(inviterID, quota int) {
	if inviterID <= 0 || quota <= 0 {
		return
	}
	var user User
	if err := DB.Select("id", "email", "setting").First(&user, inviterID).Error; err != nil {
		common.SysError("failed to load invitation reward email recipient")
		return
	}
	language := settlementEmailLanguage(&user)
	values := map[string]any{
		"Title": common.EmailText(language,
			"Referral reward received", "邀请奖励已到账", "邀請獎勵已入帳"),
		"Content": fmt.Sprintf(common.EmailText(language,
			"A referred user completed registration. Your referral balance was credited by %s.",
			"一位受邀用户已完成注册，您的推广账户已到账 %s。",
			"一位受邀使用者已完成註冊，您的推廣帳戶已入帳 %s。"), inboxQuota(quota)),
	}
	sendSettlementEmail(user.Email, language, common.EmailTemplateUserNotification, values)
}

func commissionNotificationValues(record *AffiliateCommissionRecord, language string) map[string]any {
	// Only disclose the inviter's own reward. Payer details and receipt data
	// must remain unavailable even to custom templates printing all values.
	kind := common.EmailText(language, "Repeat top-up", "再次充值", "再次儲值")
	if record.CommissionKind == "first" {
		kind = common.EmailText(language, "First top-up", "首次充值", "首次儲值")
	}
	title := common.EmailText(language, "Referral commission credited", "推广返佣已到账", "推廣佣金已入帳")
	commission := inboxQuota(record.CommissionQuota - record.ReversedQuota)
	percentage := strconv.FormatFloat(record.CommissionPercentageSnapshot, 'f', -1, 64) + "%"
	state := common.EmailText(language, "Available", "已可用", "已可用")
	availableAt := common.EmailText(language, "Immediately", "立即可用", "立即可用")
	if record.AvailableAt > 0 {
		availableAt = time.Unix(record.AvailableAt, 0).Format("2006-01-02 15:04:05 -07:00")
	}
	content := fmt.Sprintf(common.EmailText(language,
		"Referral activity: %s. Your commission is %s at a rate of %s.",
		"一位受邀用户完成了%s，您获得返佣 %s，返佣比例为 %s。",
		"一位受邀使用者完成了%s，您獲得佣金 %s，佣金比例為 %s。"),
		kind, commission, percentage)
	if record.State == AffiliateCommissionAvailable {
		content += common.EmailText(language, " This commission is now available.", "该笔返佣已可用。", "該筆佣金已可用。")
	} else {
		title = common.EmailText(language, "Referral commission on hold", "推广返佣冻结中", "推廣佣金凍結中")
		state = common.EmailText(language, "On hold", "冻结中", "凍結中")
		if record.AvailableAt <= 0 {
			availableAt = common.EmailText(language, "Pending", "待确认", "待確認")
		}
		content += fmt.Sprintf(common.EmailText(language,
			" This commission is on hold until %s.", "该笔返佣冻结中，预计于 %s 解冻。", "該筆佣金凍結中，預計於 %s 解凍。"),
			availableAt)
	}
	return map[string]any{
		"Title": title, "Content": content, "Commission": commission, "Percentage": percentage,
		"CommissionKind": kind, "State": state, "AvailableAt": availableAt,
	}
}

// Money may be a provider-specific settlement basis, not the amount charged.
func topUpPaidAmount(topUp *TopUp) string {
	currency := strings.ToUpper(strings.TrimSpace(topUp.PaidCurrency))
	if topUp.PaidAmountCents <= 0 || !paymentCurrencyPattern.MatchString(currency) {
		return ""
	}
	return fmt.Sprintf("%s %d.%02d", currency, topUp.PaidAmountCents/100, topUp.PaidAmountCents%100)
}
