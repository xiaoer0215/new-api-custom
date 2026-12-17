package controller

import (
	"strings"

	"github.com/QuantumNous/new-api/model"
)

func buildConsoleRedirect(basePath string, query string) string {
	trimmedQuery := strings.TrimSpace(query)
	if trimmedQuery == "" {
		return basePath
	}
	if strings.HasPrefix(trimmedQuery, "?") {
		return basePath + trimmedQuery
	}
	return basePath + "?" + trimmedQuery
}

func consoleWalletRedirect(query string) string {
	return buildConsoleRedirect("/wallet", query)
}

func consoleMemberUpgradeRedirect(query string) string {
	return buildConsoleRedirect("/console/member_upgrade", query)
}

func consoleSubscriptionRedirectByTradeNo(tradeNo string, query string) string {
	order := model.GetSubscriptionOrderByTradeNo(strings.TrimSpace(tradeNo))
	if order == nil || order.PlanId <= 0 {
		return consoleWalletRedirect(query)
	}
	plan, err := model.GetSubscriptionPlanById(order.PlanId)
	if err != nil || plan == nil {
		return consoleWalletRedirect(query)
	}
	if plan.IsMemberUpgradePlan() {
		return consoleMemberUpgradeRedirect(query)
	}
	return consoleWalletRedirect(query)
}
