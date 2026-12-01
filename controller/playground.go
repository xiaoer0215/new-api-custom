package controller

import (
	"errors"
	"fmt"
	"strconv"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/types"

	"github.com/gin-gonic/gin"
)

func Playground(c *gin.Context) {
	var newAPIError *types.NewAPIError

	defer func() {
		if newAPIError != nil {
			c.JSON(newAPIError.StatusCode, gin.H{
				"error": newAPIError.ToOpenAIError(common.UpstreamAddresses(c)...),
			})
		}
	}()

	useAccessToken := c.GetBool("use_access_token")
	if useAccessToken {
		newAPIError = types.NewError(errors.New(i18n.T(c, i18n.MsgRelayAccessTokenUnsupported)), types.ErrorCodeAccessDenied, types.ErrOptionWithSkipRetry())
		return
	}

	userId := c.GetInt("id")

	// Write user context to ensure acceptUnsetRatio is available
	userCache, err := model.GetUserCache(userId)
	if err != nil {
		newAPIError = types.NewError(err, types.ErrorCodeQueryDataError, types.ErrOptionWithSkipRetry())
		return
	}
	userCache.WriteContext(c)

	var selectedToken *model.Token
	if rawTokenID := c.GetHeader("X-Polish-Token-ID"); rawTokenID != "" {
		tokenID, parseErr := strconv.Atoi(rawTokenID)
		if parseErr != nil || tokenID <= 0 {
			newAPIError = types.NewError(errors.New("invalid polish token"), types.ErrorCodeInvalidRequest, types.ErrOptionWithSkipRetry())
			return
		}
		selectedToken, err = model.GetTokenByIds(tokenID, userId)
		if err != nil || selectedToken == nil {
			newAPIError = types.NewError(errors.New("polish token not found"), types.ErrorCodeAccessDenied, types.ErrOptionWithSkipRetry())
			return
		}
	}

	if selectedToken != nil {
		if err = middleware.SetupContextForToken(c, selectedToken); err != nil {
			newAPIError = types.NewError(err, types.ErrorCodeAccessDenied, types.ErrOptionWithSkipRetry())
			return
		}
	} else {
		_ = middleware.SetupContextForToken(c, &model.Token{
			UserId: userId,
			Name:   fmt.Sprintf("playground-%d", userId),
		})
	}

	if _, err = relaycommon.GenRelayInfo(c, types.RelayFormatOpenAI, nil, nil); err != nil {
		newAPIError = types.NewError(err, types.ErrorCodeInvalidRequest, types.ErrOptionWithSkipRetry())
		return
	}

	Relay(c, types.RelayFormatOpenAI)
}
