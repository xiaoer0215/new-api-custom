package service

import (
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
)

func TestRetryParamExcludesChannelsAlreadyTried(t *testing.T) {
	ctx, _ := gin.CreateTestContext(nil)
	ctx.Set("use_channel", []string{"12", "34", "invalid", "0"})

	firstAttempt := &RetryParam{Ctx: ctx}
	assert.Empty(t, firstAttempt.ExcludedChannelIDs())

	retry := 1
	retryAttempt := &RetryParam{Ctx: ctx, Retry: &retry}
	assert.Equal(t, map[int]struct{}{12: {}, 34: {}}, retryAttempt.ExcludedChannelIDs())
}
