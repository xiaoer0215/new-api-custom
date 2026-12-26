package controller

import (
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestPayMethodLimitsForAuthenticatedRole(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	conn, err := db.DB()
	require.NoError(t, err)
	conn.SetMaxOpenConns(1)
	oldDB, oldRedis := model.DB, common.RedisEnabled
	initModelListColumnNames(t)
	model.DB, common.RedisEnabled = db, false
	oldMethods, oldMin := operation_setting.PayMethods, operation_setting.MinTopUp
	oldDisplay := operation_setting.GetGeneralSetting().QuotaDisplayType
	oldAuto := operation_setting.AutoUSDExchangeRateEnabled
	oldStripe, oldWebhook, oldPrice := setting.StripeApiSecret, setting.StripeWebhookSecret, setting.StripePriceId
	t.Cleanup(func() {
		model.DB, common.RedisEnabled = oldDB, oldRedis
		operation_setting.PayMethods, operation_setting.MinTopUp = oldMethods, oldMin
		operation_setting.GetGeneralSetting().QuotaDisplayType = oldDisplay
		operation_setting.AutoUSDExchangeRateEnabled = oldAuto
		setting.StripeApiSecret, setting.StripeWebhookSecret, setting.StripePriceId = oldStripe, oldWebhook, oldPrice
		require.NoError(t, conn.Close())
	})
	confirmPaymentComplianceForTest(t)
	operation_setting.GetGeneralSetting().QuotaDisplayType = operation_setting.QuotaDisplayTypeUSD
	operation_setting.AutoUSDExchangeRateEnabled = false
	operation_setting.MinTopUp = 2
	setting.StripeApiSecret, setting.StripeWebhookSecret, setting.StripePriceId = "test", "test", "test"
	operation_setting.PayMethods = []map[string]string{
		{"name": "Custom", "type": "custom1", "min_topup": "50.25", "show_from_user_id": "22"},
		{"name": "Stripe", "type": "stripe", "min_topup": "60", "show_to_user_id": "3"},
	}
	require.NoError(t, db.AutoMigrate(&model.User{}, &model.PaymentWhitelistEntry{}))
	for _, tc := range []struct {
		id, role int
		name     string
		admin    bool
	}{
		{7, common.RoleAdminUser, "admin", true},
		{8, common.RoleRootUser, "root", true},
		{9, common.RoleCommonUser, "regular", false},
		{22, common.RoleCommonUser, "boundary", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			require.NoError(t, db.Create(&model.User{Id: tc.id, Username: tc.name, AffCode: tc.name, Group: "default", Role: tc.role, Status: common.UserStatusEnabled}).Error)
			request := func(body string) (*gin.Context, *httptest.ResponseRecorder) {
				rec := httptest.NewRecorder()
				c, _ := gin.CreateTestContext(rec)
				c.Set("id", tc.id)
				c.Set("role", tc.role)
				c.Request = httptest.NewRequest("POST", "/", strings.NewReader(body))
				c.Request.Header.Set("Content-Type", "application/json")
				return c, rec
			}
			c, rec := request("")
			GetTopUpInfo(c)
			var info struct {
				Data struct {
					Methods []map[string]string `json:"pay_methods"`
					Stripe  bool                `json:"enable_stripe_topup"`
					Minimum int                 `json:"min_topup"`
				} `json:"data"`
			}
			require.NoError(t, common.Unmarshal(rec.Body.Bytes(), &info))
			assert.Equal(t, tc.admin, info.Data.Stripe)
			assert.Equal(t, 2, info.Data.Minimum)
			if tc.admin {
				require.Len(t, info.Data.Methods, 2)
				for _, method := range info.Data.Methods {
					assert.NotContains(t, method, "min_topup")
					assert.NotContains(t, method, "show_from_user_id")
					assert.NotContains(t, method, "show_to_user_id")
				}
			} else if tc.id == 22 {
				require.Len(t, info.Data.Methods, 1)
				assert.Equal(t, "50.25", info.Data.Methods[0]["min_topup"])
				assert.EqualValues(t, 51, topupMinimum(c, "CUSTOM1", 2))
			} else {
				assert.Empty(t, info.Data.Methods)
			}
			c, rec = request(`{"amount":5,"payment_method":"custom1","role":100}`)
			RequestAmount(c)
			var result struct {
				Message string `json:"message"`
			}
			require.NoError(t, common.Unmarshal(rec.Body.Bytes(), &result))
			assert.Equal(t, tc.admin, result.Message == "success", rec.Body.String())
			c, rec = request(`{"amount":1,"payment_method":"custom1"}`)
			RequestAmount(c)
			require.NoError(t, common.Unmarshal(rec.Body.Bytes(), &result))
			assert.Equal(t, "error", result.Message)
			c, _ = request("")
			assert.Equal(t, !tc.admin, rejectPaymentMethodAccess(c, tc.id, "stripe"))
		})
	}
	assert.Equal(t, "50.25", operation_setting.PayMethods[0]["min_topup"])
	assert.Equal(t, "22", operation_setting.PayMethods[0]["show_from_user_id"])
	assert.Equal(t, "3", operation_setting.PayMethods[1]["show_to_user_id"])

	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest("POST", "/", nil)
	c.Set("id", 7)
	c.Set("role", common.RoleAdminUser)
	oldRestrictions := operation_setting.GetPaymentSetting().UserRestrictions
	t.Cleanup(func() { operation_setting.GetPaymentSetting().UserRestrictions = oldRestrictions })
	operation_setting.GetPaymentSetting().UserRestrictions = []operation_setting.UserPaymentRestriction{
		{UserID: 7, Methods: []string{"stripe", "custom1"}, MessageEn: "Restricted"},
	}
	assert.False(t, rejectPaymentMethodAccess(c, 7, "stripe"))
	assert.Empty(t, paymentRestrictionResponse(7, true))
	operation_setting.PayMethods[0]["show_from_user_id"] = ""
	operation_setting.PayMethods[0]["min_topup"] = ""
	adminInfoRecorder := httptest.NewRecorder()
	adminInfoContext, _ := gin.CreateTestContext(adminInfoRecorder)
	adminInfoContext.Set("id", 7)
	adminInfoContext.Set("role", common.RoleAdminUser)
	adminInfoContext.Request = httptest.NewRequest("GET", "/", nil)
	GetTopUpInfo(adminInfoContext)
	var adminInfo struct {
		Data struct {
			Restrictions map[string]map[string]string `json:"payment_restrictions"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(adminInfoRecorder.Body.Bytes(), &adminInfo))
	assert.Empty(t, adminInfo.Data.Restrictions)
	adminResponse := httptest.NewRecorder()
	adminContext, _ := gin.CreateTestContext(adminResponse)
	adminContext.Set("id", 7)
	adminContext.Set("role", common.RoleAdminUser)
	adminContext.Request = httptest.NewRequest("POST", "/", strings.NewReader(`{"amount":5,"payment_method":"custom1"}`))
	adminContext.Request.Header.Set("Content-Type", "application/json")
	RequestAmount(adminContext)
	var adminQuote struct {
		Message string `json:"message"`
	}
	require.NoError(t, common.Unmarshal(adminResponse.Body.Bytes(), &adminQuote))
	assert.Equal(t, "success", adminQuote.Message, adminResponse.Body.String())
	c.Set("role", common.RoleCommonUser)
	assert.True(t, rejectPaymentMethodAccess(c, 7, "stripe"))
	assert.Equal(t, "Restricted", paymentRestrictionResponse(7, false)[model.PaymentMethodStripe]["en"])
	userResponse := httptest.NewRecorder()
	userContext, _ := gin.CreateTestContext(userResponse)
	userContext.Set("id", 7)
	userContext.Set("role", common.RoleCommonUser)
	userContext.Request = httptest.NewRequest("POST", "/", strings.NewReader(`{"amount":5,"payment_method":"custom1"}`))
	userContext.Request.Header.Set("Content-Type", "application/json")
	RequestAmount(userContext)
	require.NoError(t, common.Unmarshal(userResponse.Body.Bytes(), &adminQuote))
	assert.Equal(t, "error", adminQuote.Message, userResponse.Body.String())
	userInfoRecorder := httptest.NewRecorder()
	userInfoContext, _ := gin.CreateTestContext(userInfoRecorder)
	userInfoContext.Set("id", 7)
	userInfoContext.Set("role", common.RoleCommonUser)
	userInfoContext.Request = httptest.NewRequest("GET", "/", nil)
	GetTopUpInfo(userInfoContext)
	var userInfo struct {
		Data struct {
			Restrictions map[string]map[string]string `json:"payment_restrictions"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(userInfoRecorder.Body.Bytes(), &userInfo))
	assert.Equal(t, "Restricted", userInfo.Data.Restrictions[model.PaymentMethodStripe]["en"])
	operation_setting.PayMethods[0]["min_topup"] = "50.25"
	paymentSetting := operation_setting.GetPaymentSetting()
	oldDeductFeeModeEnabled := paymentSetting.DeductFeeModeEnabled
	oldDeductFeeModeStartUserID := paymentSetting.DeductFeeModeStartUserID
	oldDeductFeeModeHiddenMethods := paymentSetting.DeductFeeModeHiddenMethods
	t.Cleanup(func() {
		paymentSetting.DeductFeeModeEnabled = oldDeductFeeModeEnabled
		paymentSetting.DeductFeeModeStartUserID = oldDeductFeeModeStartUserID
		paymentSetting.DeductFeeModeHiddenMethods = oldDeductFeeModeHiddenMethods
	})
	paymentSetting.DeductFeeModeEnabled = true
	paymentSetting.DeductFeeModeStartUserID = 1
	paymentSetting.DeductFeeModeHiddenMethods = []string{model.PaymentMethodStripe}
	c.Set("role", common.RoleAdminUser)
	assert.False(t, isPaymentMethodHiddenForContext(c, 7, model.PaymentMethodStripe))
	c.Set("role", common.RoleCommonUser)
	assert.True(t, isPaymentMethodHiddenForContext(c, 7, model.PaymentMethodStripe))

	oldUnit := common.QuotaPerUnit
	t.Cleanup(func() { common.QuotaPerUnit = oldUnit })
	common.QuotaPerUnit = 100
	operation_setting.GetGeneralSetting().QuotaDisplayType = operation_setting.QuotaDisplayTypeTokens
	c.Set("role", common.RoleAdminUser)
	assert.EqualValues(t, 200, topupMinimum(c, "custom1", 2))
	c.Set("role", common.RoleCommonUser)
	assert.EqualValues(t, 5025, topupMinimum(c, "custom1", 2))
	assert.EqualValues(t, 6000, topupMinimum(c, "custom1", 60))
	assert.EqualValues(t, 200, topupMinimum(c, "", 2))
}

func TestTopUpAdminCannotExceedWalletCapacityWithGift(t *testing.T) {
	initModelListColumnNames(t)
	db := setupManageUserTestDB(t)
	require.NoError(t, db.Create(&model.User{Id: 72, Username: "gift-limit", AffCode: "gift-limit", Group: "default", Role: common.RoleAdminUser, Status: common.UserStatusEnabled, Quota: common.MaxWalletQuota - 500000}).Error)
	confirmPaymentComplianceForTest(t)
	oldUnit, oldGifts := common.QuotaPerUnit, operation_setting.GetPaymentSetting().AmountGift
	oldDisplay := operation_setting.GetGeneralSetting().QuotaDisplayType
	oldID, oldKey, oldProduct := setting.WaffoPancakeMerchantID, setting.WaffoPancakePrivateKey, setting.WaffoPancakeProductID
	oldMin := setting.WaffoPancakeMinTopUp
	t.Cleanup(func() {
		common.QuotaPerUnit, operation_setting.GetPaymentSetting().AmountGift = oldUnit, oldGifts
		operation_setting.GetGeneralSetting().QuotaDisplayType = oldDisplay
		setting.WaffoPancakeMerchantID, setting.WaffoPancakePrivateKey, setting.WaffoPancakeProductID = oldID, oldKey, oldProduct
		setting.WaffoPancakeMinTopUp = oldMin
	})
	common.QuotaPerUnit = 500000
	operation_setting.GetGeneralSetting().QuotaDisplayType = operation_setting.QuotaDisplayTypeUSD
	operation_setting.GetPaymentSetting().AmountGift = map[int]int64{1: 1}
	setting.WaffoPancakeMerchantID, setting.WaffoPancakePrivateKey, setting.WaffoPancakeProductID = "test", "test", "test"
	setting.WaffoPancakeMinTopUp = 1
	for _, handler := range []gin.HandlerFunc{RequestWaffoPancakeAmount, RequestWaffoPancakePay} {
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		c.Request = httptest.NewRequest("POST", "/", strings.NewReader(`{"amount":1}`))
		c.Set("id", 72)
		c.Set("role", common.RoleAdminUser)
		handler(c)
		assert.Contains(t, rec.Body.String(), "Top-up quota limit exceeded")
	}
}

func TestTopUpProviderUnitsMatchWalletDisplay(t *testing.T) {
	oldUnit := common.QuotaPerUnit
	oldDisplay := operation_setting.GetGeneralSetting().QuotaDisplayType
	t.Cleanup(func() {
		common.QuotaPerUnit = oldUnit
		operation_setting.GetGeneralSetting().QuotaDisplayType = oldDisplay
	})
	common.QuotaPerUnit = 500000
	operation_setting.GetGeneralSetting().QuotaDisplayType = operation_setting.QuotaDisplayTypeTokens
	quantity, err := stripeTopUpQuantity(1500000)
	require.NoError(t, err)
	assert.EqualValues(t, 3, quantity)
	assert.Equal(t, 21.75, regularTopUpAtExchangeRate(1500000, 7.25))
	quantity, err = stripeTopUpQuantity(5000000000)
	require.NoError(t, err)
	assert.EqualValues(t, 10000, quantity)
	for _, amount := range []int64{0, -1, 750000, 5000500000, common.MaxWalletQuota + 1} {
		_, err = stripeTopUpQuantity(amount)
		assert.Error(t, err, "wallet amount %d", amount)
	}
	operation_setting.GetGeneralSetting().QuotaDisplayType = operation_setting.QuotaDisplayTypeUSD
	quantity, err = stripeTopUpQuantity(3)
	require.NoError(t, err)
	assert.EqualValues(t, 3, quantity)
	assert.Equal(t, 21.75, regularTopUpAtExchangeRate(3, 7.25))
	_, err = stripeTopUpQuantity(10001)
	assert.Error(t, err)
}

func TestPaymentWhitelistOnlyBypassesMatchingChannelIDRange(t *testing.T) {
	db := setupManageUserTestDB(t)
	require.NoError(t, db.AutoMigrate(&model.PaymentWhitelistEntry{}, &model.PaymentWhitelistRule{}, &model.PaymentWhitelistEvent{}))
	user := model.User{Id: 201, Username: "whitelist-201", Role: common.RoleCommonUser, Status: common.UserStatusEnabled}
	require.NoError(t, db.Create(&user).Error)
	method := map[string]string{"type": "stripe", "show_from_user_id": "1", "show_to_user_id": "199", "min_topup": "70"}
	oldMethods := operation_setting.PayMethods
	operation_setting.PayMethods = []map[string]string{method}
	t.Cleanup(func() { operation_setting.PayMethods = oldMethods })
	assert.True(t, isPaymentMethodNotYetVisibleForUser(201, method))
	entry, err := model.ManualPaymentWhitelist(201, "stripe", "approved exception", 1, common.RoleRootUser)
	require.NoError(t, err)
	assert.False(t, isPaymentMethodNotYetVisibleForUser(201, method))
	assert.False(t, isConfiguredPayMethodNotYetVisibleForUser(201, "stripe"))
	assert.True(t, isPaymentMethodNotYetVisibleForUser(201, map[string]string{"type": "alipay", "show_to_user_id": "199"}))
	// An approved exception cannot turn a disabled provider into an available one.
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	c.Set("id", 201)
	assert.EqualValues(t, 70, topupMinimum(c, "stripe", 2))
	c.Request = httptest.NewRequest("POST", "/stripe/pay", nil)
	oldCompliance := operation_setting.GetPaymentSetting().ComplianceConfirmed
	operation_setting.GetPaymentSetting().ComplianceConfirmed = false
	t.Cleanup(func() { operation_setting.GetPaymentSetting().ComplianceConfirmed = oldCompliance })
	stripeAdaptor.RequestPay(c, &StripePayRequest{PaymentMethod: "stripe", Amount: 100})
	assert.Contains(t, recorder.Body.String(), "Payment method is unavailable")
	_, err = model.ReviewPaymentWhitelistEntry(entry.Id, "revoke", "withdraw exception", 1, common.RoleRootUser)
	require.NoError(t, err)
	assert.True(t, isConfiguredPayMethodNotYetVisibleForUser(201, "stripe"))
}

func TestPaymentMethodUserIDRangeVisibility(t *testing.T) {
	tests := []struct {
		name   string
		method map[string]string
		userID int
		hidden bool
	}{
		{name: "empty range shows all users", method: map[string]string{}, userID: 1},
		{name: "start only hides users before start", method: map[string]string{"show_from_user_id": "5"}, userID: 4, hidden: true},
		{name: "start boundary is included", method: map[string]string{"show_from_user_id": "5"}, userID: 5},
		{name: "end only hides users after end", method: map[string]string{"show_to_user_id": "15"}, userID: 16, hidden: true},
		{name: "end boundary is included", method: map[string]string{"show_to_user_id": "15"}, userID: 15},
		{name: "bounded range hides below start", method: map[string]string{"show_from_user_id": "5", "show_to_user_id": "15"}, userID: 4, hidden: true},
		{name: "bounded range includes both boundaries", method: map[string]string{"show_from_user_id": "5", "show_to_user_id": "15"}, userID: 5},
		{name: "bounded range hides above end", method: map[string]string{"show_from_user_id": "5", "show_to_user_id": "15"}, userID: 16, hidden: true},
		{name: "invalid reversed range fails open", method: map[string]string{"show_from_user_id": "15", "show_to_user_id": "5"}, userID: 10},
		{name: "legacy invalid bound fails open", method: map[string]string{"show_from_user_id": "invalid"}, userID: 10},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			require.Equal(t, tt.hidden, isPaymentMethodNotYetVisibleForUser(tt.userID, tt.method))
		})
	}
}
