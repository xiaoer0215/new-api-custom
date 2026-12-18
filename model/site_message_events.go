package model

import (
	"fmt"
	"html"
	"math"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/shopspring/decimal"
	"gorm.io/gorm"
)

// A nested transaction keeps the notice atomic with its business event. On a
// notice write error, roll back to a savepoint so a paid order can still settle.
func notifyAccountEvent(db *gorm.DB, userID int, category, source, titleZh, titleEn, zh, en string) bool {
	message := SiteMessage{
		UserId: userID, Category: category, Source: source, CreatedAt: common.GetTimestamp(),
		TitleZh: titleZh, TitleEn: titleEn,
		ContentZh: "<p>" + html.EscapeString(zh) + "</p>",
		ContentEn: "<p>" + html.EscapeString(en) + "</p>",
	}
	err := db.Transaction(func(tx *gorm.DB) error {
		return insertSiteMessage(tx, &message)
	})
	if err != nil {
		common.SysError(fmt.Sprintf("inbox delivery failed for %s (%T)", source, err))
	}
	return err == nil
}

func notifyLoginIPChange(tx *gorm.DB, userID int, method, ip string) bool {
	zh, en := "您的账号从新的 IP 地址登录。", "Your account was accessed from a new IP address."
	methodKind, _, _ := strings.Cut(method, ":")
	switch methodKind {
	case "password":
		zh, en = "您的账号通过密码从新的 IP 地址登录。", "Your account was accessed from a new IP address using a password."
	case "passkey":
		zh, en = "您的账号通过通行密钥从新的 IP 地址登录。", "Your account was accessed from a new IP address using a passkey."
	case "2fa":
		zh, en = "您的账号通过双重验证从新的 IP 地址登录。", "Your account was accessed from a new IP address using two-factor authentication."
	case "oauth", "github", "oidc", "discord", "google", "wechat", "telegram":
		zh, en = "您的账号通过第三方授权从新的 IP 地址登录。", "Your account was accessed from a new IP address using a linked account."
	}
	return notifyAccountEvent(tx, userID, "security", "account.login", "新 IP 登录提醒", "Sign-in from a new IP address",
		zh+"\n登录 IP："+ip+"\n如非本人操作，请在安全设置中退出其他设备并修改密码。",
		en+"\nSign-in IP: "+ip+"\nIf this wasn't you, sign out of other devices and change your password in Security settings.")
}

// Format only the amount actually credited or debited, in the wallet display
// unit. A checkout price can differ from the final credit after group changes.
func inboxQuota(quota int) string {
	rate := operation_setting.GetUsdToCurrencyRate(operation_setting.USDExchangeRate)
	if operation_setting.GetQuotaDisplayType() == operation_setting.QuotaDisplayTypeTokens ||
		!isFinitePositive(rate) || !isFinitePositive(common.QuotaPerUnit) {
		return strconv.Itoa(quota) + " tokens"
	}
	value := decimal.NewFromInt(int64(quota)).Mul(decimal.NewFromFloat(rate)).Div(decimal.NewFromFloat(common.QuotaPerUnit))
	amount := value.Round(6)
	if amount.IsZero() && !value.IsZero() {
		amount = value
	}
	if !amount.Equal(amount.Round(2)) {
		return operation_setting.GetCurrencySymbol() + amount.String()
	}
	return operation_setting.GetCurrencySymbol() + amount.StringFixed(2)
}

func isFinitePositive(value float64) bool {
	return value > 0 && !math.IsInf(value, 0)
}

func topUpMessage(credit string) (string, string) {
	return "充值成功，" + credit + " 已存入您的钱包。您可以在钱包账单中查看充值记录。",
		"Your top-up was successful. " + credit + " has been added to your wallet. See your wallet history for details."
}

func notifyTopUpCredited(tx *gorm.DB, order *TopUp, quota int) {
	zh, en := topUpMessage(inboxQuota(quota))
	notifyAccountEvent(tx, order.UserId, "billing", "wallet.topup", "钱包充值成功", "Wallet top-up successful", zh, en)
}

// Only adapt the previous automatic template for display. Never update stored messages.
func (message *SiteMessage) formatLegacyTopUp() {
	if message.Source != "wallet.topup" {
		return
	}
	body, legacy := strings.CutPrefix(message.ContentZh, "<p>实际到账 ")
	if !legacy || !strings.HasSuffix(body, "可在钱包的充值记录中查看明细。</p>") {
		return
	}
	credit, _, ok := strings.Cut(body, "。")
	if !ok || credit == "" || strings.ContainsAny(credit, "<>") {
		return
	}
	zh, en := topUpMessage(html.UnescapeString(credit))
	message.ContentZh = "<p>" + html.EscapeString(zh) + "</p>"
	if strings.HasPrefix(message.ContentEn, "<p>Your wallet was credited ") {
		message.ContentEn = "<p>" + html.EscapeString(en) + "</p>"
	}
}

func notifySubscriptionPurchase(tx *gorm.DB, userID int, plan *SubscriptionPlan, balanceCost *int) {
	source, titleZh, titleEn := "subscription.purchase", "钱包订阅购买成功", "Wallet subscription activated"
	zh, en := "钱包订阅「"+plan.Title+"」已生效。", "Your wallet subscription to "+plan.Title+" is active."
	if plan.IsMemberUpgradePlan() {
		source, titleZh, titleEn = "membership.purchase", "PRO 会员开通成功", "PRO membership activated"
		zh, en = "您的 PRO 会员已生效，套餐为「"+plan.Title+"」。", "Your PRO membership is active on the "+plan.Title+" plan."
	}
	if balanceCost != nil {
		value := inboxQuota(*balanceCost)
		zh += "本次使用钱包余额 " + value + "。"
		en += " Wallet payment: " + value + "."
	}
	notifyAccountEvent(tx, userID, "billing", source, titleZh, titleEn, zh, en)
}

// Older receipts have no plan ID. Resolve only unchanged templates backed by a
// unique order for the same user, second and plan. Never rewrite stored mail.
func formatSubscriptionReceipts(userID int, messages []SiteMessage) {
	legacy := make(map[int64][]*SiteMessage)
	var times []int64
	for i := range messages {
		m := &messages[i]
		if m.UserId != userID || m.Source != "subscription.purchase" || m.TitleZh != "订阅购买成功" ||
			m.TitleEn != "Subscription purchased" || m.CreatedAt <= 0 ||
			(m.UpdateHistory != "" && m.UpdateHistory != "[]") {
			continue
		}
		legacy[m.CreatedAt] = append(legacy[m.CreatedAt], m)
		times = append(times, m.CreatedAt)
	}
	if len(times) == 0 {
		return
	}
	var orders []SubscriptionOrder
	if err := DB.Select("complete_time", "plan_id").Where("user_id = ? AND status = ? AND complete_time IN ?",
		userID, common.TopUpStatusSuccess, times).Find(&orders).Error; err != nil {
		common.SysError(fmt.Sprintf("inbox subscription lookup failed (%T)", err))
		return
	}
	byTime := make(map[int64]int)
	var ids []int
	for _, order := range orders {
		if _, found := byTime[order.CompleteTime]; found {
			byTime[order.CompleteTime] = 0
			continue
		}
		byTime[order.CompleteTime] = order.PlanId
		ids = append(ids, order.PlanId)
	}
	if len(ids) == 0 {
		return
	}
	var plans []SubscriptionPlan
	if err := DB.Select("id", "title", "upgrade_group", "show_in_member_upgrade", "updated_at").
		Where("id IN ?", ids).Find(&plans).Error; err != nil {
		common.SysError(fmt.Sprintf("inbox plan lookup failed (%T)", err))
		return
	}
	byID := make(map[int]*SubscriptionPlan, len(plans))
	for i := range plans {
		byID[plans[i].Id] = &plans[i]
	}
	for stamp, receipts := range legacy {
		plan := byID[byTime[stamp]]
		if plan == nil || plan.UpdatedAt > stamp || len(receipts) != 1 {
			continue
		}
		m := receipts[0]
		name := html.EscapeString(plan.Title)
		if !strings.HasPrefix(m.ContentZh, "<p>订阅已生效，套餐为「"+name+"」。") ||
			!strings.HasPrefix(m.ContentEn, "<p>Your subscription to "+name+" is active.") {
			continue
		}
		if plan.IsMemberUpgradePlan() {
			m.Source, m.TitleZh, m.TitleEn = "membership.purchase", "PRO 会员开通成功", "PRO membership activated"
		} else {
			m.TitleZh, m.TitleEn = "钱包订阅购买成功", "Wallet subscription activated"
		}
	}
}
