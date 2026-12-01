package model

import (
	"math"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
)

func TestTopUpCreditRejectsOverflowWithoutChangingNormalCredit(t *testing.T) {
	old := common.QuotaPerUnit
	common.QuotaPerUnit = 500000
	t.Cleanup(func() { common.QuotaPerUnit = old })
	assert.Equal(t, 1500000, (&TopUp{Amount: 2, GiftAmount: 1, CreditAmount: 3}).GetQuotaToAdd())
	assert.Equal(t, 625000, (&TopUp{PaymentMethod: PaymentMethodStripe, Money: 1.25}).GetQuotaToAdd())
	assert.Equal(t, 1234, (&TopUp{PaymentMethod: PaymentMethodCreem, CreditAmount: 1234}).GetQuotaToAdd())
	assert.Zero(t, (&TopUp{CreditAmount: math.MaxInt64}).GetQuotaToAdd())
	assert.Zero(t, (&TopUp{PaymentMethod: PaymentMethodStripe, Money: 1e30}).GetQuotaToAdd())
}
