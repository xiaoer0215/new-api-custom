package service

import (
	"errors"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestSelectBillingSessionByPreferenceDefaultsToWalletFirst(t *testing.T) {
	var calls []string
	wallet := &BillingSession{}
	subscription := &BillingSession{}
	walletErr := types.NewError(
		ErrInsufficientWalletQuota,
		types.ErrorCodeInsufficientUserQuota,
	)

	got, apiErr := selectBillingSessionByPreference(
		"",
		func() (*BillingSession, *types.NewAPIError) {
			calls = append(calls, "wallet")
			return wallet, nil
		},
		func() (*BillingSession, *types.NewAPIError) {
			calls = append(calls, "subscription")
			return subscription, nil
		},
	)

	require.Nil(t, apiErr)
	require.Same(t, wallet, got)
	require.Equal(t, []string{"wallet"}, calls)

	calls = nil
	got, apiErr = selectBillingSessionByPreference(
		"wallet_first",
		func() (*BillingSession, *types.NewAPIError) {
			calls = append(calls, "wallet")
			return nil, walletErr
		},
		func() (*BillingSession, *types.NewAPIError) {
			calls = append(calls, "subscription")
			return subscription, nil
		},
	)

	require.Nil(t, apiErr)
	require.Same(t, subscription, got)
	require.Equal(t, []string{"wallet", "subscription"}, calls)
}

func TestSelectBillingSessionByPreferenceDoesNotBypassSubscriptionOverflowPolicy(t *testing.T) {
	var calls []string
	subscriptionErr := types.NewError(
		errors.New("subscription quota insufficient"),
		types.ErrorCodeInsufficientUserQuota,
	)

	got, apiErr := selectBillingSessionByPreference(
		"subscription_first",
		func() (*BillingSession, *types.NewAPIError) {
			calls = append(calls, "wallet")
			return &BillingSession{}, nil
		},
		func() (*BillingSession, *types.NewAPIError) {
			calls = append(calls, "subscription")
			return nil, subscriptionErr
		},
	)

	require.Same(t, subscriptionErr, apiErr)
	require.Nil(t, got)
	require.Equal(t, []string{"subscription"}, calls)
}

func TestNewBillingSessionSubscriptionFirstHonorsWalletOverflow(t *testing.T) {
	require.NoError(t, model.DB.AutoMigrate(&model.SubscriptionPlan{}, &model.SubscriptionPreConsumeRecord{}))

	for _, test := range []struct {
		name                string
		allowWalletOverflow bool
		wantSource          string
		wantError           bool
		wantQuota           int
	}{
		{name: "overflow disabled", allowWalletOverflow: false, wantError: true, wantQuota: 100},
		{name: "overflow enabled", allowWalletOverflow: true, wantSource: BillingSourceWallet, wantQuota: 90},
	} {
		t.Run(test.name, func(t *testing.T) {
			user := model.User{
				Username: "billing-overflow-" + test.name,
				Status:   common.UserStatusEnabled,
				Group:    "default",
				Quota:    100,
				AffCode:  "overflow-" + test.name,
			}
			require.NoError(t, model.DB.Create(&user).Error)
			plan := model.SubscriptionPlan{Title: "billing-overflow-plan", Enabled: true, TotalAmount: 1}
			require.NoError(t, model.DB.Create(&plan).Error)
			now := time.Now().Unix()
			subscription := model.UserSubscription{
				UserId:              user.Id,
				PlanId:              plan.Id,
				AmountTotal:         1,
				AmountUsed:          1,
				StartTime:           now - 60,
				EndTime:             now + 3600,
				Status:              "active",
				AllowWalletOverflow: test.allowWalletOverflow,
			}
			require.NoError(t, model.DB.Create(&subscription).Error)
			t.Cleanup(func() {
				model.InvalidateSubscriptionPlanCache(plan.Id)
				model.DB.Where("user_id = ?", user.Id).Delete(&model.SubscriptionPreConsumeRecord{})
				model.DB.Delete(&subscription)
				model.DB.Delete(&plan)
				model.DB.Delete(&user)
			})

			ctx, _ := gin.CreateTestContext(httptest.NewRecorder())
			relayInfo := &relaycommon.RelayInfo{
				UserId:          user.Id,
				RequestId:       "billing-overflow-" + test.name,
				OriginModelName: "gpt-test",
				ForcePreConsume: true,
				IsPlayground:    true,
				UserSetting:     dto.UserSetting{BillingPreference: "subscription_first"},
			}

			session, apiErr := NewBillingSession(ctx, relayInfo, 10)
			if test.wantError {
				require.Nil(t, session)
				require.NotNil(t, apiErr)
				require.Equal(t, types.ErrorCodeInsufficientUserQuota, apiErr.GetErrorCode())
			} else {
				require.Nil(t, apiErr)
				require.NotNil(t, session)
				require.Equal(t, test.wantSource, session.funding.Source())
			}

			quota, err := model.GetUserQuota(user.Id, false)
			require.NoError(t, err)
			require.Equal(t, test.wantQuota, quota)
		})
	}
}
