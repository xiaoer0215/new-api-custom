package common

import (
	"net"
	"net/mail"
	"regexp"
	"strings"
	"unicode/utf8"
)

// The Secret suffix also excludes the entire document from generic options.
const EmailPoolOptionKey = "EmailRelayPoolSecret"

type EmailPoolConfig struct {
	Revision uint64       `json:"revision"`
	Enabled  bool         `json:"enabled"`
	Strategy string       `json:"strategy"`
	Channels []EmailRelay `json:"channels"`
}

type EmailRelay struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Type      string `json:"type"`
	Enabled   bool   `json:"enabled"`
	Priority  int    `json:"priority"`
	Weight    int    `json:"weight"`
	PerMinute int    `json:"per_minute"`
	PerHour   int    `json:"per_hour"`
	Host      string `json:"host,omitempty"`
	Port      int    `json:"port,omitempty"`
	Security  string `json:"security,omitempty"`
	Username  string `json:"username,omitempty"`
	From      string `json:"from,omitempty"`
	AccountID string `json:"account_id,omitempty"`
	Secret    string `json:"secret,omitempty"`
	HasSecret bool   `json:"has_secret,omitempty"`
}

var emailRelayID = regexp.MustCompile("^[a-zA-Z0-9_-]{1,64}$")
var emailRelayHost = regexp.MustCompile("^[a-zA-Z0-9][a-zA-Z0-9.-]{0,252}$")

func ParseEmailPool(raw string) (EmailPoolConfig, error) {
	if raw == "" {
		return EmailPoolConfig{Strategy: "failover", Channels: []EmailRelay{}}, nil
	}
	var cfg EmailPoolConfig
	if err := UnmarshalJsonStr(raw, &cfg); err != nil || cfg.Channels == nil {
		return EmailPoolConfig{}, NewMessage("Invalid parameters")
	}
	// Validate stored limits and addresses without merging any credentials.
	if err := cfg.Prepare(EmailPoolConfig{Revision: cfg.Revision}); err != nil {
		return EmailPoolConfig{}, err
	}
	return cfg, nil
}

func (cfg EmailPoolConfig) Redacted() EmailPoolConfig {
	channels := make([]EmailRelay, len(cfg.Channels))
	for i, ch := range cfg.Channels {
		ch.HasSecret = ch.Secret != ""
		ch.Secret = ""
		channels[i] = ch
	}
	cfg.Channels = channels
	return cfg
}

// An omitted credential is reusable only for the same provider and endpoint.
// A changed SMTP server must never receive the previous server's password.
func (cfg *EmailPoolConfig) Prepare(previous EmailPoolConfig) error {
	if cfg.Revision != previous.Revision {
		return NewMessage("Rules changed. Refresh and try again.")
	}
	if (cfg.Strategy != "failover" && cfg.Strategy != "weighted") || cfg.Channels == nil || len(cfg.Channels) > 20 {
		return NewMessage("Invalid parameters")
	}
	saved := map[string]EmailRelay{}
	for _, ch := range previous.Channels {
		saved[ch.ID] = ch
	}
	seen := map[string]bool{"primary": true}
	for i := range cfg.Channels {
		ch := &cfg.Channels[i]
		ch.Name = strings.TrimSpace(ch.Name)
		ch.From = strings.TrimSpace(ch.From)
		ch.Host = strings.ToLower(strings.TrimSpace(ch.Host))
		ch.Username = strings.TrimSpace(ch.Username)
		ch.AccountID = strings.TrimSpace(ch.AccountID)
		ch.HasSecret = false
		if !emailRelayID.MatchString(ch.ID) || seen[ch.ID] || ch.Name == "" || utf8.RuneCountInString(ch.Name) > 80 ||
			ch.Priority < 0 || ch.Priority > 9999 || ch.Weight < 1 || ch.Weight > 100 ||
			ch.PerMinute < 0 || ch.PerMinute > 100000 || ch.PerHour < 0 || ch.PerHour > 1000000 ||
			len(ch.From) > 254 || len(ch.Username) > 320 || len(ch.Secret) > 2048 ||
			strings.ContainsAny(ch.Name+ch.Username+ch.Secret+ch.From, "\r\n\x00") {
			return NewMessage("Invalid parameters")
		}
		seen[ch.ID] = true
		if addr, err := mail.ParseAddress(ch.From); err != nil || addr.Address != ch.From {
			return NewMessage("Invalid email address")
		}
		switch ch.Type {
		case "smtp":
			if (!emailRelayHost.MatchString(ch.Host) && net.ParseIP(ch.Host) == nil) || ch.Port < 1 || ch.Port > 65535 ||
				(ch.Security == "none" && ch.Username != "") ||
				(ch.Security != "ssl_tls" && ch.Security != "starttls" && ch.Security != "none") {
				return NewMessage("Invalid parameters")
			}
			ch.AccountID = ""
		case "cloudflare":
			if !cloudflareAccountID.MatchString(ch.AccountID) {
				return NewMessage("Invalid parameters")
			}
			ch.Host, ch.Port, ch.Security, ch.Username = "", 0, "", ""
		default:
			return NewMessage("Invalid parameters")
		}
		if old, ok := saved[ch.ID]; ok && ch.Secret == "" && ch.Type == old.Type && ch.Host == old.Host &&
			ch.Port == old.Port && ch.Security == old.Security && ch.Username == old.Username && ch.AccountID == old.AccountID {
			ch.Secret = old.Secret
		}
		if (ch.Type == "cloudflare" || ch.Username != "") != (strings.TrimSpace(ch.Secret) != "") {
			return NewMessage("Invalid parameters")
		}
	}
	return nil
}
