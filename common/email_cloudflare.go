package common

import (
	"bytes"
	"errors"
	"io"
	"net"
	"net/http"
	"net/mail"
	"regexp"
	"strings"
	"time"
)

var cloudflareAccountID = regexp.MustCompile("^[a-fA-F0-9]{32}$")

var cloudflareEmailClient = &http.Client{
	Timeout: 20 * time.Second,
	CheckRedirect: func(_ *http.Request, _ []*http.Request) error {
		return http.ErrUseLastResponse
	},
}

// https://developers.cloudflare.com/email-service/api/send-emails/rest-api/
// Keep provider errors out of user responses and logs. In particular a provider
// may echo addresses or message content in its response.
func sendCloudflareEmail(accountID, token, from, systemName, subject, receiver, content string) (string, error) {
	sender, err := mail.ParseAddress(strings.TrimSpace(from))
	if err != nil || !cloudflareAccountID.MatchString(accountID) || strings.TrimSpace(token) == "" ||
		strings.ContainsAny(token+from+systemName, "\r\n\x00") {
		return "auth", errors.New("invalid Cloudflare email configuration")
	}
	if sender.Name == "" {
		sender.Name = systemName
	}
	to := make([]string, 0, 1)
	for address := range strings.SplitSeq(receiver, ";") {
		recipient, err := mail.ParseAddress(strings.TrimSpace(address))
		if err != nil || strings.ContainsAny(address, "\r\n\x00") || len(to) >= 50 {
			return "recipient", NewMessage("Invalid email address")
		}
		to = append(to, recipient.Address)
	}
	payload, err := Marshal(struct {
		From    map[string]string `json:"from"`
		To      []string          `json:"to"`
		Subject string            `json:"subject"`
		HTML    string            `json:"html"`
	}{map[string]string{"address": sender.Address, "name": sender.Name}, to, subject, content})
	if err != nil {
		return "failed", errors.New("cannot prepare Cloudflare email")
	}
	url := "https://api.cloudflare.com/client/v4/accounts/" + accountID + "/email/sending/send"
	req, err := http.NewRequest(http.MethodPost, url, bytes.NewReader(payload))
	if err != nil {
		return "failed", errors.New("cannot prepare Cloudflare request")
	}
	req.Header.Set("Authorization", "Bearer "+strings.TrimSpace(token))
	req.Header.Set("Content-Type", "application/json")
	resp, err := cloudflareEmailClient.Do(req)
	if err != nil {
		var netErr *net.OpError
		if errors.As(err, &netErr) && netErr.Op == "dial" {
			return "failed", errors.New("cannot reach Cloudflare email service")
		}
		return "unknown", errors.New("Cloudflare email acceptance unknown")
	}
	defer resp.Body.Close()
	var reply struct {
		Success *bool `json:"success"`
		Errors  []struct {
			Code int `json:"code"`
		} `json:"errors"`
		Result struct {
			MessageID  string   `json:"message_id"`
			Delivered  []string `json:"delivered"`
			Queued     []string `json:"queued"`
			Bounced    []string `json:"permanent_bounces"`
			Suppressed []string `json:"suppressed_recipients"`
		} `json:"result"`
	}
	err = DecodeJson(io.LimitReader(resp.Body, 64<<10), &reply)
	if err == nil && (len(reply.Result.Bounced) > 0 || len(reply.Result.Suppressed) > 0) {
		// Some recipients may already have the email. Never replay the list.
		return "recipient", errors.New("Cloudflare recipient bounced or suppressed")
	}
	if resp.StatusCode >= 200 && resp.StatusCode < 300 && err == nil && reply.Success != nil && *reply.Success &&
		strings.TrimSpace(reply.Result.MessageID) != "" && len(reply.Errors) == 0 {
		return "success", nil
	}
	if err == nil && (reply.Result.MessageID != "" || len(reply.Result.Delivered)+len(reply.Result.Queued) > 0) {
		return "unknown", errors.New("inconsistent Cloudflare email acknowledgement")
	}
	if err == nil && reply.Success != nil && !*reply.Success {
		for _, problem := range reply.Errors {
			switch problem.Code {
			case 10205:
				return "recipient", errors.New("Cloudflare recipient suppressed")
			case 10208:
				return "plan", errors.New("Cloudflare plan only supports verified destination addresses")
			}
		}
	}
	switch resp.StatusCode {
	case http.StatusUnauthorized, http.StatusForbidden:
		return "auth", errors.New("Cloudflare email not authorized")
	case http.StatusTooManyRequests, http.StatusConflict, http.StatusNotFound:
		return "failed", errors.New("Cloudflare email channel unavailable")
	case http.StatusBadRequest, http.StatusUnprocessableEntity:
		return "recipient", errors.New("Cloudflare rejected the email or recipient")
	}
	// Only a definite rejection is eligible for failover. An empty or
	// malformed success reply and a gateway timeout can both mask acceptance.
	if err == nil && reply.Success != nil && !*reply.Success && len(reply.Errors) > 0 {
		return "failed", errors.New("Cloudflare rejected the email")
	}
	return "unknown", errors.New("Cloudflare email acceptance unknown")
}
