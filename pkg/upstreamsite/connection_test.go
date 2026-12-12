package upstreamsite

import (
	"errors"
	"net/http"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestNewAPILoginSession(t *testing.T) {
	headers := http.Header{"Set-Cookie": {"session=example; Path=/; HttpOnly"}}
	now := time.Unix(1780000000, 0)
	session, err := parseNewAPILoginResponse([]byte(`{"success":true,"data":{"id":4}}`), headers, now)
	require.NoError(t, err)
	assert.Equal(t, "session=example", session.AccessToken)
	assert.EqualValues(t, 4, session.UserID)

	headers.Add("Set-Cookie", "new_api_refresh=refresh-example; Path=/api/user/auth; HttpOnly; Secure")
	session, err = parseNewAPILoginResponse([]byte(`{"success":true,"data":{"access_token":"example","user":{"id":9},"access_expires_at":1800000000}}`), headers, now)
	require.NoError(t, err)
	assert.Equal(t, "token", session.AuthKind)
	assert.EqualValues(t, 9, session.UserID)
	assert.Equal(t, "refresh-example", session.RefreshToken)
	assert.Empty(t, newAPIAuthHeaders(session).Get("Cookie"))

	session, err = parseNewAPILoginResponse([]byte(`{"success":true,"data":{"require_verification":true}}`), headers, now)
	require.ErrorIs(t, err, ErrUpstreamChannelRequires2FA)
	assert.Nil(t, session)
}

func TestUpstreamLoginErrorClassification(t *testing.T) {
	assert.Equal(t, "The upstream address resolves to a private or reserved IP. Check the server DNS settings.", ConnectionErrorKey(errors.New("private IP address not allowed: example.test resolves to 198.18.0.1")))
	assert.Equal(t, "Too many requests", ConnectionErrorKey(&upstreamChannelHTTPError{StatusCode: 429, Message: "arbitrary upstream text"}))
	assert.Equal(t, "Login failed", ConnectionErrorKey(errors.New("arbitrary upstream text")))
}
