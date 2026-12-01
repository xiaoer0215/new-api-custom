package service

import (
	"context"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestGroupCompensationTaskSettlementKeepsExpiredRate(t *testing.T) {
	truncate(t)
	previous := ratio_setting.ModelRatio2JSONString()
	require.NoError(t, ratio_setting.UpdateModelRatioByJSONString(`{"test-model":1}`))
	t.Cleanup(func() { require.NoError(t, ratio_setting.UpdateModelRatioByJSONString(previous)) })
	seedUser(t, 81, 10000)
	seedToken(t, 81, 81, "compensation-task", 10000)
	seedChannel(t, 81)
	task := makeTask(81, 81, 50, 81, BillingSourceWallet, 0)
	task.PrivateData.BillingContext = &model.TaskBillingContext{
		GroupRatio: 0.01, CompensationID: 1, CompensationExpiresAt: common.GetTimestamp() - 3600,
	}
	require.True(t, RecalculateTaskQuotaByTokens(context.Background(), task, 10000))
	assert.Equal(t, 100, task.Quota)
	var user model.User
	require.NoError(t, model.DB.First(&user, 81).Error)
	assert.Equal(t, 9950, user.Quota)
	log := getLastLog(t)
	require.NotNil(t, log)
	var other map[string]any
	require.NoError(t, common.UnmarshalJsonStr(log.Other, &other))
	benefit, ok := other["compensation"].(map[string]any)
	require.True(t, ok)
	assert.Equal(t, 0.01, benefit["ratio"])
}
