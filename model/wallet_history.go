package model

import (
	"fmt"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
)

type WalletHistoryRecord struct {
	TopUp
	RecordType            string `json:"record_type"`
	RedemptionName        string `json:"redemption_name,omitempty"`
	RedemptionQuota       int    `json:"redemption_quota,omitempty"`
	SubscriptionPlanTitle string `json:"subscription_plan_title,omitempty"`
}

// GetWalletHistory paginates both sources in the database before loading their
// details. Redemption references never expose the secret code or become orders.
// userID is zero only for the administrator endpoint.
func GetWalletHistory(userID int, keyword string, page *common.PageInfo) (records []WalletHistoryRecord, total int64, err error) {
	records = make([]WalletHistoryRecord, 0)
	err = DB.Transaction(func(tx *gorm.DB) error {
		orders := tx.Model(&TopUp{}).Select("id, user_id, create_time, 'topup' AS record_type").
			Where("trade_no NOT IN (?)", tx.Model(&SubscriptionOrder{}).Select("trade_no").Where("trade_no <> ''"))
		subscriptions := tx.Model(&SubscriptionOrder{}).Select("id, user_id, create_time, 'subscription' AS record_type")
		codes := tx.Unscoped().Model(&Redemption{}).
			Select("id, used_user_id AS user_id, redeemed_time AS create_time, 'redemption' AS record_type").
			Where("used_user_id > 0 AND redeemed_time > 0")
		if userID > 0 {
			orders = orders.Where("user_id = ?", userID)
			subscriptions = subscriptions.Where("user_id = ?", userID)
			codes = codes.Where("used_user_id = ?", userID)
		}
		if keyword = strings.TrimSpace(keyword); keyword != "" {
			pattern, err := sanitizeLikePattern(keyword)
			if err != nil {
				return err
			}
			orderMatch := tx.Where("trade_no LIKE ? ESCAPE '!'", pattern)
			subscriptionMatch := tx.Where("trade_no LIKE ? ESCAPE '!'", pattern).
				Or("plan_id IN (?)", tx.Model(&SubscriptionPlan{}).Select("id").Where("title LIKE ? ESCAPE '!'", pattern))
			codeMatch := tx.Where("name LIKE ? ESCAPE '!'", pattern)
			if id, err := strconv.Atoi(strings.TrimPrefix(strings.ToUpper(keyword), "REDEEM-")); err == nil && id > 0 {
				codeMatch = codeMatch.Or("id = ?", id)
			}
			if userID == 0 {
				users := tx.Unscoped().Model(&User{}).Select("id").Where("username LIKE ? ESCAPE '!' OR display_name LIKE ? ESCAPE '!' OR email LIKE ? ESCAPE '!'", pattern, pattern, pattern)
				if id, err := strconv.Atoi(keyword); err == nil && id > 0 {
					users = users.Or("id = ?", id)
				}
				orderMatch = orderMatch.Or("user_id IN (?)", users)
				subscriptionMatch = subscriptionMatch.Or("user_id IN (?)", users)
				codeMatch = codeMatch.Or("used_user_id IN (?)", users)
			}
			orders = orders.Where(orderMatch)
			subscriptions = subscriptions.Where(subscriptionMatch)
			codes = codes.Where(codeMatch)
		}
		// UNION ALL and derived tables are supported by all three database engines.
		query := tx.Table("(? UNION ALL ? UNION ALL ?) AS wallet_history", orders, codes, subscriptions)
		if err := query.Count(&total).Error; err != nil {
			return err
		}
		var entries []struct {
			Id         int
			RecordType string
		}
		if err := query.Select("id, record_type").Order("create_time DESC, record_type ASC, id DESC").
			Offset(page.GetStartIdx()).Limit(page.GetPageSize()).Scan(&entries).Error; err != nil {
			return err
		}
		orderIDs, codeIDs := make([]int, 0), make([]int, 0)
		subscriptionIDs := make([]int, 0)
		for _, entry := range entries {
			if entry.RecordType == "redemption" {
				codeIDs = append(codeIDs, entry.Id)
			} else if entry.RecordType == "subscription" {
				subscriptionIDs = append(subscriptionIDs, entry.Id)
			} else {
				orderIDs = append(orderIDs, entry.Id)
			}
		}
		byReference := make(map[string]WalletHistoryRecord, len(entries))
		var topups []*TopUp
		if len(orderIDs) > 0 {
			if err := tx.Where("id IN ?", orderIDs).Find(&topups).Error; err != nil {
				return err
			}
		}
		var redemptions []Redemption
		if len(codeIDs) > 0 {
			if err := tx.Unscoped().Select("id, used_user_id, redeemed_time, name, quota, credited_quota").Where("id IN ?", codeIDs).Find(&redemptions).Error; err != nil {
				return err
			}
		}
		for _, code := range redemptions {
			topups = append(topups, &TopUp{
				Id: code.Id, UserId: code.UsedUserId, TradeNo: fmt.Sprintf("REDEEM-%d", code.Id),
				PaymentMethod: "redemption", Status: common.TopUpStatusSuccess,
				CreateTime: code.RedeemedTime, CompleteTime: code.RedeemedTime, CreditedQuota: code.CreditedQuota,
			})
		}
		subscriptionRecords := make(map[*TopUp]string)
		if len(subscriptionIDs) > 0 {
			var subscriptionOrders []SubscriptionOrder
			if err := tx.Select("id, user_id, plan_id, money, trade_no, payment_method, payment_provider, status, create_time, complete_time").
				Where("id IN ?", subscriptionIDs).Find(&subscriptionOrders).Error; err != nil {
				return err
			}
			planIDs := make([]int, 0, len(subscriptionOrders))
			for _, order := range subscriptionOrders {
				planIDs = append(planIDs, order.PlanId)
			}
			var plans []SubscriptionPlan
			if err := tx.Select("id, title").Where("id IN ?", planIDs).Find(&plans).Error; err != nil {
				return err
			}
			planTitles := make(map[int]string, len(plans))
			for _, plan := range plans {
				planTitles[plan.Id] = plan.Title
			}
			for _, order := range subscriptionOrders {
				item := &TopUp{
					Id: order.Id, UserId: order.UserId, Money: order.Money, TradeNo: order.TradeNo,
					PaymentMethod: order.PaymentMethod, PaymentProvider: order.PaymentProvider,
					Status: order.Status, CreateTime: order.CreateTime, CompleteTime: order.CompleteTime,
				}
				subscriptionRecords[item] = planTitles[order.PlanId]
				topups = append(topups, item)
			}
		}
		if err := fillTopUpUsernames(tx, topups); err != nil {
			return err
		}
		for _, order := range topups {
			typ := "topup"
			if order.PaymentMethod == "redemption" {
				typ = "redemption"
			}
			title, isSubscription := subscriptionRecords[order]
			if isSubscription {
				typ = "subscription"
			}
			byReference[fmt.Sprintf("%s-%d", typ, order.Id)] = WalletHistoryRecord{TopUp: *order, RecordType: typ, SubscriptionPlanTitle: title}
		}
		for _, code := range redemptions {
			ref := fmt.Sprintf("redemption-%d", code.Id)
			record := byReference[ref]
			record.RedemptionName = code.Name
			record.RedemptionQuota = code.Quota
			byReference[ref] = record
		}
		for _, entry := range entries {
			records = append(records, byReference[fmt.Sprintf("%s-%d", entry.RecordType, entry.Id)])
		}
		return nil
	})
	return
}
