package common

import (
	"crypto/sha256"
	"net/mail"
	"strings"
	"sync"
	"time"
)

type emailRoute struct {
	EmailRelay
	smtp smtpSettings
}

type emailDeliverySettings struct {
	name   string
	config EmailPoolConfig
	routes []emailRoute
}

func emailSettings() (emailDeliverySettings, error) {
	OptionMapRWMutex.RLock()
	raw, name := OptionMap[EmailPoolOptionKey], SystemName
	primary := emailRoute{EmailRelay: EmailRelay{ID: "primary", Type: OptionMap["EmailProvider"], Enabled: true, Weight: 1}}
	if primary.Type == "resend" {
		primary.From, primary.Secret = OptionMap["ResendFrom"], OptionMap["ResendApiKey"]
	} else {
		if primary.Type == "" {
			primary.Type = "smtp"
		}
		primary.smtp = smtpSettingsLocked()
	}
	OptionMapRWMutex.RUnlock()
	cfg, err := ParseEmailPool(raw)
	if err != nil {
		return emailDeliverySettings{}, err
	}
	s := emailDeliverySettings{name: name, config: cfg, routes: []emailRoute{primary}}
	for _, ch := range cfg.Channels {
		route := emailRoute{EmailRelay: ch}
		if ch.Type == "smtp" {
			route.smtp = smtpSettings{server: ch.Host, port: ch.Port, username: ch.Username, password: ch.Secret, from: ch.From,
				implicitTLS: ch.Security == "ssl_tls", startTLS: ch.Security == "starttls"}
		}
		s.routes = append(s.routes, route)
	}
	return s, nil
}

func (r emailRoute) send(name, subject, receiver, content string) (string, error) {
	switch r.Type {
	case "cloudflare":
		return sendCloudflareEmail(r.AccountID, r.Secret, r.From, name, subject, receiver, content)
	case "resend":
		return sendResendEmail(r.Secret, r.From, name, subject, receiver, content)
	case "smtp":
		return r.smtp.deliver(name, subject, receiver, content)
	default:
		return "auth", NewMessage("Email sending method must be SMTP or Resend")
	}
}

type EmailRelayHealth struct {
	ID            string `json:"id"`
	Success       int    `json:"success"`
	Failed        int    `json:"failed"`
	CooldownUntil int64  `json:"cooldown_until"`
	Limited       bool   `json:"limited"`
}

type EmailAttempt struct {
	At      int64  `json:"at"`
	ID      string `json:"id"`
	Kind    string `json:"kind"`
	Outcome string `json:"outcome"`
}

type mailCounter struct {
	minute          int64
	success, failed int
}

type relayState struct {
	score, failures int
	until           time.Time
	trial, testing  bool
	counts          [60]mailCounter
	// Sorted reservations include in-flight sends. A burst of concurrent
	// logins cannot all observe the last available slot.
	attempts []int64
}

func (s *relayState) limited(ch EmailRelay, now int64) bool {
	if ch.ID == "primary" && ch.PerMinute == 0 && ch.PerHour == 0 {
		return false
	}
	minute, hour := ch.PerMinute, ch.PerHour
	if minute == 0 {
		minute = 30
	}
	if hour == 0 {
		hour = 300
	}
	for len(s.attempts) > 0 && s.attempts[0] <= now-3600 {
		s.attempts = s.attempts[1:]
	}
	n := len(s.attempts)
	return n >= hour || (n >= minute && s.attempts[n-minute] > now-60)
}

type recentAuthRoute struct {
	id      string
	expires time.Time
}

type emailScheduler struct {
	mu      sync.Mutex
	states  map[string]*relayState
	recent  map[[32]byte]recentAuthRoute
	history []EmailAttempt
}

var siteEmailScheduler = &emailScheduler{}

type EmailPoolSnapshot struct {
	Config  EmailPoolConfig    `json:"config"`
	Health  []EmailRelayHealth `json:"health"`
	History []EmailAttempt     `json:"history"`
}

func GetEmailPoolSnapshot() (EmailPoolSnapshot, error) {
	s, err := emailSettings()
	if err != nil {
		return EmailPoolSnapshot{}, err
	}
	health, history := siteEmailScheduler.snapshot(s.routes, time.Now())
	return EmailPoolSnapshot{Config: s.config.Redacted(), Health: health, History: history}, nil
}

func (p *emailScheduler) state(id string) *relayState {
	if p.states == nil {
		p.states = make(map[string]*relayState)
	}
	if p.states[id] == nil {
		p.states[id] = &relayState{}
	}
	return p.states[id]
}

// Pick a fresh channel for an explicit resend, then use numeric priority.
// Cloudflare wins ties for authentication mail only. Smooth weighted round
// robin applies within the winning priority and provider type.
func (p *emailScheduler) reserve(s emailDeliverySettings, kind string, key [32]byte, tried map[string]bool, now time.Time) (emailRoute, bool) {
	p.mu.Lock()
	defer p.mu.Unlock()
	previous := p.recent[key]
	best := int(^uint(0) >> 1)
	var group []emailRoute
	for _, r := range s.routes {
		if !r.Enabled || tried[r.ID] || (kind != "auth" && r.Type == "cloudflare") {
			continue
		}
		if r.ID == "primary" && r.Type == "smtp" && r.smtp.server == "" {
			continue
		}
		st := p.state(r.ID)
		if now.Before(st.until) || st.trial || st.limited(r.EmailRelay, now.Unix()) {
			continue
		}
		rank := r.Priority * 3
		if r.Type != "cloudflare" {
			rank++
		}
		if kind == "auth" && previous.id == r.ID && now.Before(previous.expires) {
			rank += 100000
		}
		if rank < best {
			group = group[:0]
			best = rank
		}
		if rank == best && (len(group) == 0 || r.Type == group[0].Type) {
			group = append(group, r)
		}
	}
	if len(group) == 0 {
		return emailRoute{}, false
	}
	selected := group[0]
	if s.config.Strategy == "weighted" && len(group) > 1 {
		total := 0
		for _, r := range group {
			total += r.Weight
			st := p.state(r.ID)
			st.score += r.Weight
			if st.score > p.state(selected.ID).score {
				selected = r
			}
		}
		p.state(selected.ID).score -= total
	}
	st := p.state(selected.ID)
	st.trial = st.failures > 0
	if selected.ID != "primary" || selected.PerMinute != 0 || selected.PerHour != 0 {
		st.attempts = append(st.attempts, now.Unix())
	}
	return selected, true
}

func (p *emailScheduler) complete(id, kind, outcome string, key [32]byte, now time.Time) {
	p.mu.Lock()
	defer p.mu.Unlock()
	st := p.state(id)
	if kind == "test" {
		st.testing = false
	} else {
		st.trial = false
	}
	minute := now.Unix() / 60
	bucket := &st.counts[minute%60]
	if bucket.minute != minute {
		*bucket = mailCounter{minute: minute}
	}
	if outcome == "success" {
		bucket.success++
		st.failures, st.until = 0, time.Time{}
		if kind == "auth" && key != ([32]byte{}) {
			if p.recent == nil {
				p.recent = make(map[[32]byte]recentAuthRoute)
			}
			if len(p.recent) >= 4096 {
				for k, route := range p.recent {
					if !now.Before(route.expires) || len(p.recent) >= 4096 {
						delete(p.recent, k)
					}
				}
			}
			p.recent[key] = recentAuthRoute{id, now.Add(10 * time.Minute)}
		}
	} else {
		bucket.failed++
		if outcome != "recipient" {
			delays := [...]time.Duration{30 * time.Second, 2 * time.Minute, 10 * time.Minute, 30 * time.Minute}
			if outcome == "auth" || outcome == "plan" {
				st.failures = max(2, st.failures)
			}
			st.until = now.Add(delays[min(st.failures, len(delays)-1)])
			st.failures++
		}
	}
	if len(p.history) >= 100 {
		p.history = p.history[1:]
	}
	p.history = append(p.history, EmailAttempt{At: now.Unix(), ID: id, Kind: kind, Outcome: outcome})
}

func (p *emailScheduler) snapshot(routes []emailRoute, now time.Time) ([]EmailRelayHealth, []EmailAttempt) {
	p.mu.Lock()
	defer p.mu.Unlock()
	active := make(map[string]bool, len(routes))
	health := make([]EmailRelayHealth, 0, len(routes))
	for _, r := range routes {
		active[r.ID] = true
		st := p.state(r.ID)
		h := EmailRelayHealth{ID: r.ID, Limited: st.limited(r.EmailRelay, now.Unix())}
		if st.until.After(now) {
			h.CooldownUntil = st.until.Unix()
		}
		for _, c := range st.counts {
			if c.minute > now.Unix()/60-60 {
				h.Success += c.success
				h.Failed += c.failed
			}
		}
		health = append(health, h)
	}
	for id := range p.states {
		if !active[id] {
			delete(p.states, id)
		}
	}
	history := make([]EmailAttempt, 0, len(p.history))
	for i := len(p.history) - 1; i >= 0; i-- {
		history = append(history, p.history[i])
	}
	return health, history
}

// A manual test sends exactly once through the selected, saved connection,
// including when the pool is off. It never borrows another channel's success.
func SendEmailPoolTest(id string, revision uint64, receiver, subject, content string) error {
	addr, err := mail.ParseAddress(receiver)
	if err != nil || addr.Address != receiver || strings.ContainsAny(receiver, ";\r\n") {
		return NewMessage("Invalid email address")
	}
	s, err := emailSettings()
	if err != nil {
		return err
	}
	if s.config.Revision != revision {
		return NewMessage("Rules changed. Refresh and try again.")
	}
	for _, r := range s.routes {
		if r.ID != id {
			continue
		}
		p := siteEmailScheduler
		p.mu.Lock()
		st := p.state(id)
		now := time.Now().Unix()
		if st.trial || st.testing || st.limited(r.EmailRelay, now) {
			p.mu.Unlock()
			return NewMessage("Rate limited")
		}
		st.testing = true
		if id != "primary" {
			st.attempts = append(st.attempts, now)
		}
		p.mu.Unlock()
		outcome, err := r.send(s.name, subject, receiver, content)
		p.complete(id, "test", outcome, [32]byte{}, time.Now())
		if err == nil {
			return nil
		}
		switch outcome {
		case "plan":
			return NewMessage("Cloudflare requires a verified recipient")
		case "recipient":
			return NewMessage("Recipient rejected")
		case "auth":
			return NewMessage("Authentication failed")
		case "unknown":
			return NewMessage("Acceptance unknown")
		default:
			return NewMessage("Failed to send email")
		}
	}
	return NewMessage("Invalid parameters")
}

func sendSiteEmail(kind, subject, receiver, content string) error {
	s, err := emailSettings()
	if err != nil {
		return err
	}
	if !s.config.Enabled {
		outcome, err := s.routes[0].send(s.name, subject, receiver, content)
		siteEmailScheduler.complete("primary", kind, outcome, [32]byte{}, time.Now())
		return err
	}
	if strings.ContainsAny(receiver, "\r\n\x00") {
		return NewMessage("Invalid email address")
	}
	addresses := strings.Split(receiver, ";")
	if len(addresses) > 50 {
		return NewMessage("Invalid email address")
	}
	for i, address := range addresses {
		addr, err := mail.ParseAddress(strings.TrimSpace(address))
		if err != nil {
			return NewMessage("Invalid email address")
		}
		addresses[i] = addr.Address
	}
	receiver = strings.Join(addresses, ";")
	var key [32]byte
	if kind == "auth" {
		key = sha256.Sum256([]byte(strings.ToLower(receiver) + "\x00" + subject))
	}
	tried := make(map[string]bool)
	deadline := time.Now().Add(40 * time.Second)
	for time.Now().Before(deadline) {
		r, ok := siteEmailScheduler.reserve(s, kind, key, tried, time.Now())
		if !ok {
			break
		}
		tried[r.ID] = true
		outcome, err := r.send(s.name, subject, receiver, content)
		siteEmailScheduler.complete(r.ID, kind, outcome, key, time.Now())
		if err == nil {
			return nil
		}
		if outcome != "failed" && outcome != "auth" && outcome != "plan" {
			break
		}
	}
	return NewMessage("Failed to send email")
}
