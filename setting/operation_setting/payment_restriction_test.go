package operation_setting

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestUserRestrictionMatchesUserAndCaseInsensitivePaymentMethod(t *testing.T) {
	setting := PaymentSetting{UserRestrictions: []UserPaymentRestriction{{
		UserID: 42, Methods: []string{"Stripe"}, MessageZh: "暂不可用", MessageEn: "Unavailable",
	}}}

	require.NotNil(t, setting.UserRestriction(42, "stripe"))
	assert.Nil(t, setting.UserRestriction(41, "stripe"))
	assert.Nil(t, setting.UserRestriction(42, "epay"))
	assert.Nil(t, setting.UserRestriction(0, "stripe"))
}
