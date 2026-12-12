package upstreamsite

import (
	"errors"
	"net"
	"net/http"
	"strings"
)

// ConnectionErrorKey exposes a diagnosis without forwarding remote response bodies,
// login URLs (which can contain a challenge token), or transport credentials.
func ConnectionErrorKey(err error) string {
	if err == nil {
		return "Invalid response"
	}
	var networkError net.Error
	message := strings.ToLower(err.Error())
	switch {
	case strings.Contains(message, "private ip address not allowed"):
		return "The upstream address resolves to a private or reserved IP. Check the server DNS settings."
	case errors.Is(err, ErrUpstreamChannelRequires2FA):
		return "Additional verification required"
	case strings.Contains(message, "turnstile"):
		return "Turnstile verification failed, please refresh and try again!"
	case upstreamHTTPStatus(err) == http.StatusTooManyRequests:
		return "Too many requests"
	case strings.Contains(message, "username or password is incorrect"), strings.Contains(message, "用户名或密码错误"):
		return "Username or password is incorrect, or user has been banned"
	case strings.Contains(message, "password login has been disabled"):
		return "Password login has been disabled by administrator"
	case upstreamHTTPStatus(err) == http.StatusForbidden:
		return "The upstream server denied access (HTTP 403)."
	case errors.As(err, &networkError):
		return "Network error. Please check your connection and try again."
	case strings.Contains(message, "session cookie"), strings.Contains(message, "decode"), strings.Contains(message, "invalid upstream account profile"):
		return "Invalid response"
	}
	return "Login failed"
}
