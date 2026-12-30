package common

import (
	"errors"
	"io"
	"net"
	"net/http"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type cloudflareRoundTrip func(*http.Request) (*http.Response, error)

func (rt cloudflareRoundTrip) RoundTrip(req *http.Request) (*http.Response, error) {
	return rt(req)
}

func TestCloudflareEmailDelivery(t *testing.T) {
	const accountID = "0123456789abcdef0123456789abcdef"
	original := cloudflareEmailClient.Transport
	t.Cleanup(func() { cloudflareEmailClient.Transport = original })
	for _, tc := range []struct {
		name   string
		status int
		body   string
		err    error
		want   string
	}{
		{"delivered and queued", 200, `{"success":true,"result":{"message_id":"<id@example.org>","delivered":["one@example.org"],"queued":["two@example.org"]}}`, nil, "success"},
		{"suppression list", 400, `{"success":false,"errors":[{"code":10205}]}`, nil, "recipient"},
		{"partial bounce", 200, `{"success":true,"result":{"message_id":"id","queued":["one@example.org"],"permanent_bounces":["two@example.org"]}}`, nil, "recipient"},
		{"partial suppression", 200, `{"success":true,"result":{"message_id":"id","delivered":["one@example.org"],"suppressed_recipients":["two@example.org"]}}`, nil, "recipient"},
		{"free plan rejection", 403, `{"success":false,"errors":[{"code":10208,"message":"one@example.org"}]}`, nil, "plan"},
		{"unauthorized", 401, `{"success":false,"errors":[{"code":10101}]}`, nil, "auth"},
		{"throttled", 429, "", nil, "failed"},
		{"setup pending", 409, `{"success":false,"errors":[{"code":10206}]}`, nil, "failed"},
		{"explicit error", 503, `{"success":false,"errors":[{"code":10100}]}`, nil, "failed"},
		{"no message ID", 200, `{"success":true,"result":{}}`, nil, "unknown"},
		{"inconsistent acknowledgement", 503, `{"success":false,"result":{"message_id":"id"},"errors":[{"code":10100}]}`, nil, "unknown"},
		{"truncated acknowledgement", 200, `{"success":tru`, nil, "unknown"},
		{"gateway timeout", 504, "", nil, "unknown"},
		{"dial failed", 0, "", &net.OpError{Op: "dial", Err: errors.New("unreachable")}, "failed"},
		{"lost acknowledgement", 0, "", io.ErrUnexpectedEOF, "unknown"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			cloudflareEmailClient.Transport = cloudflareRoundTrip(func(req *http.Request) (*http.Response, error) {
				assert.Equal(t, http.MethodPost, req.Method)
				assert.Equal(t, "https://api.cloudflare.com/client/v4/accounts/"+accountID+"/email/sending/send", req.URL.String())
				assert.Equal(t, "Bearer test-secret", req.Header.Get("Authorization"))
				assert.Equal(t, "application/json", req.Header.Get("Content-Type"))
				body, err := io.ReadAll(req.Body)
				require.NoError(t, err)
				assert.JSONEq(t, `{"from":{"address":"sender@example.org","name":"New API"},"to":["one@example.org","two@example.org"],"subject":"验证码","html":"<p>123456</p>"}`, string(body))
				if tc.err != nil {
					return nil, tc.err
				}
				return &http.Response{StatusCode: tc.status, Body: io.NopCloser(strings.NewReader(tc.body))}, nil
			})
			status, err := sendCloudflareEmail(accountID, "test-secret", "sender@example.org", "New API", "验证码", "one@example.org; two@example.org", "<p>123456</p>")
			assert.Equal(t, tc.want, status)
			if tc.want == "success" {
				require.NoError(t, err)
				return
			}
			require.Error(t, err)
			assert.NotContains(t, err.Error(), "test-secret")
			assert.NotContains(t, err.Error(), "123456")
			assert.NotContains(t, err.Error(), "@example.org")
		})
	}
}

func TestCloudflareRejectsInvalidEmailBeforeSending(t *testing.T) {
	const id = "0123456789abcdef0123456789abcdef"
	original := cloudflareEmailClient.Transport
	t.Cleanup(func() { cloudflareEmailClient.Transport = original })
	cloudflareEmailClient.Transport = cloudflareRoundTrip(func(req *http.Request) (*http.Response, error) {
		t.Fatal("invalid configuration or recipient should not reach the network")
		return nil, nil
	})
	for _, tc := range []struct{ account, token, sender, recipient, want string }{
		{"../wrong", "key", "from@example.org", "to@example.org", "auth"},
		{id, "key\r\n", "from@example.org", "to@example.org", "auth"},
		{id, "key", "invalid", "to@example.org", "auth"},
		{id, "key", "from@example.org", "to@example.org; invalid", "recipient"},
		{id, "key", "from@example.org", strings.Repeat("to@example.org;", 50) + "last@example.org", "recipient"},
	} {
		result, err := sendCloudflareEmail(tc.account, tc.token, tc.sender, "Name", "Subject", tc.recipient, "Body")
		require.Error(t, err)
		assert.Equal(t, tc.want, result)
	}
}
