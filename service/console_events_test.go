package service

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/stretchr/testify/assert"
)

func TestConsoleEventsThresholdCrossing(t *testing.T) {
	previousUnit := common.QuotaPerUnit
	common.QuotaPerUnit = 500
	t.Cleanup(func() { common.QuotaPerUnit = previousUnit })
	settings := dto.UserSetting{QuotaWarningThreshold: 5000}
	assert.False(t, crossedQuotaWarning(settings, 5500, 5000))
	assert.True(t, crossedQuotaWarning(settings, 5000, 4999))
	assert.False(t, crossedQuotaWarning(settings, 4999, 1000))
	assert.False(t, crossedQuotaWarning(settings, 1000, 7000))
	assert.True(t, crossedQuotaWarning(settings, 7000, 1000))
	disabled := false
	settings.QuotaWarningEnabled = &disabled
	assert.False(t, crossedQuotaWarning(settings, 7000, 1000))
}
