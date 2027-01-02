/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
package common

// Older templates may refer to private receipt or payout fields. Keep their
// placeholders usable, but never expose the original data, even via {{.}}.
func walletEmailFields(event, language string, values map[string]any) map[string]any {
	fields := map[string]any{"LogoURL": values["LogoURL"]}
	for _, key := range emailTemplateDefinitions[event].fields {
		if value, ok := values[key]; ok {
			fields[key] = value
		}
	}
	switch event {
	case EmailTemplateAffiliateCommission:
		fields["Invitee"] = EmailText(language, "Referred user", "受邀用户", "受邀使用者")
		fields["TradeNo"], fields["TopUpAmount"] = "—", "—"
	case EmailTemplateAffiliateWithdrawal:
		fields["WithdrawalID"], fields["ReviewNote"] = "—", "—"
	}
	return fields
}

func addWalletEmailSamples(event, language string, values map[string]any) {
	switch event {
	case EmailTemplateTopUpCredited:
		values["Amount"], values["PaidAmount"] = "$25.00", "USD 25.00"
		values["PaymentMethod"] = EmailText(language, "Card", "银行卡", "信用卡")
		values["TradeNo"], values["CompletedAt"] = "DEMO-1042", "2027-01-02 10:00:00 +08:00"
	case EmailTemplateAffiliateCommission:
		values["Commission"], values["Percentage"] = "$2.50", "10%"
		values["CommissionKind"] = EmailText(language, "First top-up", "首次充值", "首次儲值")
		values["State"] = EmailText(language, "On hold", "冻结中", "凍結中")
		values["AvailableAt"] = "2027-01-09 10:00:00 +08:00"
	case EmailTemplateAffiliateWithdrawal:
		values["RequestedAmount"], values["PaidAmount"], values["ReturnedAmount"] = "$50.00", "$40.00", "$10.00"
		values["AccountType"] = "Alipay"
		values["Status"] = EmailText(language, "Partially paid", "部分支付", "部分支付")
		values["ProcessedAt"] = "2027-01-02 10:00:00 +08:00"
	case EmailTemplateQuotaTimeWarning:
		values["Rate"] = EmailText(language, "$14.05/hour", "$14.05/小时", "$14.05/小時")
		values["Balance"], values["Minutes"] = "$2.30", 10
		values["Tier"] = EmailText(language, "10 minutes", "10 分钟", "10 分鐘")
	}
}

func defaultWalletEmailTemplate(event, language string) EmailTemplate {
	local := func(en, zh, tw string) string { return EmailText(language, en, zh, tw) }
	row := func(label, field string) string {
		return `<tr><td width="42%" style="padding:6px 0;color:#526076;vertical-align:top;">` + label +
			`</td><td align="right" style="padding:6px 0;color:#172b44;overflow-wrap:anywhere;">{{.` + field + `}}</td></tr>`
	}
	var heading, primary, details, note string
	background, border := "#f4f7fc", "#dce6f4"
	switch event {
	case EmailTemplateTopUpCredited:
		heading = local("Top-up credited", "充值到账", "儲值已入帳")
		primary = "{{.Amount}}"
		details = row(local("Paid", "实付金额", "實付金額"), "PaidAmount") +
			row(local("Payment method", "支付方式", "付款方式"), "PaymentMethod") +
			row(local("Order number", "订单号", "訂單編號"), "TradeNo") +
			row(local("Credited at", "到账时间", "入帳時間"), "CompletedAt")
		note = local("Keep your order number in case you need help with this payment.", "如到账金额有误，请凭订单号联系客服。", "如入帳金額有誤，請提供訂單編號並聯絡客服。")
	case EmailTemplateAffiliateCommission:
		heading = local("Referral commission", "推广返佣", "推廣佣金")
		primary = "{{.Commission}}"
		background, border = "#eef8f3", "#d4eadd"
		details = row(local("Commission rate", "返佣比例", "佣金比例"), "Percentage") +
			row(local("Top-up type", "充值类型", "儲值類型"), "CommissionKind") +
			row(local("Status", "状态", "狀態"), "State") +
			row(local("Available from", "可用时间", "可用時間"), "AvailableAt")
		note = local("You can review commission details in your referral center.", "可前往推广中心查看返佣记录和可用收益。", "您可前往推廣中心查看佣金紀錄及可用收益。")
	case EmailTemplateAffiliateWithdrawal:
		heading = local("Withdrawal update", "推广提现进度", "推廣提現進度")
		primary = "{{.Status}}"
		details = row(local("Requested", "申请金额", "申請金額"), "RequestedAmount") +
			row(local("Paid", "实际支付", "實際支付"), "PaidAmount") +
			row(local("Returned", "退回金额", "退回金額"), "ReturnedAmount") +
			row(local("Payout method", "收款方式", "收款方式"), "AccountType") +
			row(local("Updated at", "更新时间", "更新時間"), "ProcessedAt")
		note = local("Check the withdrawal history for the latest payment status.", "请在提现记录中核对进度，实际到账时间以收款渠道为准。", "請在提現紀錄中查看進度，實際入帳時間以收款管道為準。")
	case EmailTemplateQuotaTimeWarning:
		heading = local("Balance running low", "余额时间预警", "餘額時間預警")
		primary = local("About {{.Minutes}} minutes left", "预计还可使用约 {{.Minutes}} 分钟", "預計還可使用約 {{.Minutes}} 分鐘")
		background, border = "#fff8ea", "#f1e3c5"
		details = row(local("Current balance", "当前余额", "目前餘額"), "Balance") +
			row(local("Recent spending rate", "近期消耗速率", "近期消耗速率"), "Rate") +
			row(local("Warning threshold", "预警档位", "預警門檻"), "Tier")
		note = local("Remaining time depends on usage. Top up soon to avoid interruptions.", "剩余时间按近期消耗速率估算，请提前充值，以免服务中断。", "剩餘時間依近期消耗速率估算，請提前儲值，以免服務中斷。")
	}
	body := emailHeading(heading) + emailNoticeBox(background, border,
		`<div style="font-size:21px;font-weight:700;line-height:1.5;margin-bottom:12px;">`+primary+
			`</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;line-height:1.6;table-layout:fixed;">`+details+`</table>`) + emailParagraph(note)
	return EmailTemplate{Event: event, Language: language, Subject: "[{{.SystemName}}] " + heading + " · " + primary, HTML: emailTemplateShell(language, body)}
}
