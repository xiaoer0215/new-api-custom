package relay

import (
	"context"
	"maps"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestCyberWebSocketConnectionBlocksUntilExpiryAndHonorsSettings(t *testing.T) {
	db := setupRelayChannelDB(t)
	previousRedis := common.RedisEnabled
	common.RedisEnabled = false
	t.Cleanup(func() { common.RedisEnabled = previousRedis })
	require.NoError(t, db.AutoMigrate(&model.User{}, &model.Option{}, &model.Log{}))
	previousPolicy := maps.Clone(model.CurrentRequestPolicy().Options)
	common.OptionMapRWMutex.Lock()
	previousOptions := common.OptionMap
	common.OptionMap = maps.Clone(previousPolicy)
	common.OptionMapRWMutex.Unlock()
	t.Cleanup(func() {
		require.NoError(t, model.UpdateRequestPolicyOptions(previousPolicy))
		common.OptionMapRWMutex.Lock()
		common.OptionMap = previousOptions
		common.OptionMapRWMutex.Unlock()
	})
	for _, tc := range []struct {
		name, enabled, allowlist string
		expires                  time.Time
		blocked                  bool
	}{
		{"active block", "true", "", time.Now().Add(time.Hour), true},
		{"expired block", "true", "", time.Now().Add(-time.Hour), false},
		{"disabled", "false", "", time.Now().Add(time.Hour), false},
		{"allowlisted", "true", "991", time.Now().Add(time.Hour), false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			require.NoError(t, model.UpdateRequestPolicyOptions(map[string]string{setting.CyberSessionBlockEnabledOption: tc.enabled, setting.CyberPolicyUserAllowlistOption: tc.allowlist}))
			c, _ := gin.CreateTestContext(httptest.NewRecorder())
			c.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", strings.NewReader(`{"model":"gpt-test","input":"new turn without history"}`))
			c.Request.Header.Set("Content-Type", "application/json")
			c.Set("id", 991)
			c.Set("token_id", 992)
			t.Cleanup(func() { common.CleanupBodyStorage(c) })
			// An absent locked channel is the next boundary after the Cyber check.
			// Reaching it proves that expired and exempt blocks were skipped.
			session := &responsesWSSession{ctx: context.Background(), lockedChannelID: 999, cyberBlockedUntil: tc.expires}
			apiErr := session.runCall(c, &responsesWSCallState{}, responsesWSCreateRequest{Request: dto.OpenAIResponsesRequest{Model: "gpt-test"}})
			require.NotNil(t, apiErr)
			assert.Equal(t, tc.blocked, apiErr.GetErrorCode() == service.CyberSessionBlockedErrorCode, apiErr.Error())
			if tc.blocked {
				assert.Equal(t, http.StatusForbidden, apiErr.StatusCode)
			}
		})
	}
}
