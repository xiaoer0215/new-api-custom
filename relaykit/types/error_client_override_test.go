package types

import (
	"errors"
	"net/http"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestNewAPIErrorClientOverrideKeepsUpstreamStatus(t *testing.T) {
	err := NewOpenAIError(errors.New("upstream quota exhausted"), ErrorCodeBadResponseStatusCode, http.StatusForbidden)
	require.NotNil(t, err)

	err.SetClientOverride(http.StatusBadGateway, "服务暂时不可用")

	assert.Equal(t, http.StatusForbidden, err.StatusCode)
	assert.Equal(t, http.StatusBadGateway, err.ClientStatus())
	assert.Equal(t, "服务暂时不可用", err.ToClientOpenAIError().Message)
}
