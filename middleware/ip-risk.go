package middleware

import (
	"container/list"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"net"
	"net/http"
	"net/netip"
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
	"golang.org/x/text/language"
)

const riskLoginKey = "ip_risk_login"

var riskAccountSalt = rand.Text()

type ipRiskPolicy struct {
	system_setting.IPRiskConfig
	allow []netip.Prefix
	block []netip.Prefix
}

func compileIPRiskPolicy(cfg system_setting.IPRiskConfig) *ipRiskPolicy {
	p := &ipRiskPolicy{IPRiskConfig: cfg}
	for _, group := range []struct {
		rules []string
		dst   *[]netip.Prefix
	}{{cfg.Allowlist, &p.allow}, {cfg.Blocklist, &p.block}} {
		for _, input := range group.rules {
			prefix, err := netip.ParsePrefix(input)
			if err != nil {
				addr, err := netip.ParseAddr(input)
				if err != nil {
					continue
				}
				prefix = netip.PrefixFrom(addr, addr.BitLen())
			}
			*group.dst = append(*group.dst, prefix)
		}
	}
	return p
}

// Called under g.mu. Parsing a potentially long ruleset on every password
// request would undo the CPU protection provided by the early login guard.
func (g *ipRiskGuard) syncPolicy() *ipRiskPolicy {
	common.OptionMapRWMutex.RLock()
	raw := common.OptionMap[system_setting.IPRiskOptionKey]
	common.OptionMapRWMutex.RUnlock()
	if g.policy != nil && g.raw == raw {
		return g.policy
	}
	cfg, err := system_setting.ParseIPRiskConfig(raw)
	g.raw = raw
	if err != nil {
		common.SysError("ignoring invalid IP risk configuration")
		if g.policy != nil {
			return g.policy
		}
		cfg = system_setting.DefaultIPRiskConfig()
	}
	// Never carry a simulated sanction or old threshold into a new policy.
	g.policy = compileIPRiskPolicy(cfg)
	g.recent.Init()
	g.windows = make(map[string]*list.Element)
	g.bans = make(map[string]IPRiskBan)
	return g.policy
}

func riskSource(c *gin.Context, trusted []netip.Prefix) (netip.Addr, IPRiskEvent) {
	host := system_setting.NormalizeLoginHost(c.Request.Host)
	address, _ := netip.ParseAddr(c.ClientIP())
	peer, _, _ := net.SplitHostPort(c.Request.RemoteAddr)
	remote, _ := netip.ParseAddr(peer)
	country := ""
	for _, prefix := range trusted {
		if !prefix.Contains(remote.Unmap()) {
			continue
		}
		// Accept edge metadata only from explicitly trusted immediate peers.
		if values := c.Request.Header.Values("CF-Connecting-IP"); len(values) == 1 {
			if ip, err := netip.ParseAddr(strings.TrimSpace(values[0])); err == nil && ip.Zone() == "" {
				address = ip
			}
		}
		if values := c.Request.Header.Values("X-Forwarded-Host"); len(values) == 1 {
			if forwarded := system_setting.NormalizeLoginHost(values[0]); forwarded != "" {
				host = forwarded
			}
		}
		if values := c.Request.Header.Values("CF-IPCountry"); len(values) == 1 {
			code := strings.ToUpper(strings.TrimSpace(values[0]))
			if len(code) == 2 {
				if region, err := language.ParseRegion(code); err == nil && region.IsCountry() && region.String() == code {
					country = code
				}
			}
		}
		break
	}
	address = address.Unmap()
	return address, IPRiskEvent{IP: address.String(), Host: host, Country: country}
}

func (p *ipRiskPolicy) match(addr netip.Addr, country string) string {
	for _, rule := range p.allow {
		if rule.Contains(addr) {
			return "allowed"
		}
	}
	for _, rule := range p.block {
		if rule.Contains(addr) {
			return "blocklist"
		}
	}
	if country != "" && slices.Contains(p.BlockedCountries, country) {
		return "country"
	}
	return ""
}

// IPRiskBlocksCurrentClient checks static rules without consuming a login attempt.
func IPRiskBlocksCurrentClient(c *gin.Context, cfg system_setting.IPRiskConfig) bool {
	if !cfg.Enabled || cfg.ObserveOnly {
		return false
	}
	addr, event := riskSource(c, loginProxyPrefixes())
	reason := compileIPRiskPolicy(cfg).match(addr, event.Country)
	return reason != "" && reason != "allowed"
}

type riskLogin struct {
	guard   *ipRiskGuard
	policy  *ipRiskPolicy
	event   IPRiskEvent
	network string
	account string
}

// IPRiskProtection runs before any request-body handling. It has no effect on
// API keys, model traffic, MFA, or third-party sign-in.
func IPRiskProtection() gin.HandlerFunc {
	return passwordIPRisk.middleware(loginProxyPrefixes())
}

func (g *ipRiskGuard) middleware(trusted []netip.Prefix) gin.HandlerFunc {
	return func(c *gin.Context) {
		if c.Request.Method == http.MethodPost && c.FullPath() == "/api/user/login" {
			if g.checkIP(c, trusted) {
				c.Header("Cache-Control", "no-store")
				c.Abort()
				common.ApiErrorT(c, "Too many requests")
				return
			}
		}
		c.Next()
	}
}

func (g *ipRiskGuard) checkIP(c *gin.Context, trusted []netip.Prefix) bool {
	g.mu.Lock()
	defer g.mu.Unlock()
	p := g.syncPolicy()
	if !p.Enabled {
		return false
	}
	g.totals.Attempts++
	addr, event := riskSource(c, trusted)
	reason := p.match(addr, event.Country)
	if reason == "allowed" {
		return false
	}
	network := event.IP
	if addr.Is6() {
		network = netip.PrefixFrom(addr, 64).Masked().String()
	}
	now := g.now().Unix()
	login := &riskLogin{guard: g, policy: p, event: event, network: network}
	c.Set(riskLoginKey, login)
	if reason != "" {
		return login.reject(reason, event.IP, now)
	}
	if ban, ok := g.activeBan(network, now); ok {
		return login.reject(ban.Reason, network, now)
	}
	if p.LoginAttempts > 0 && g.count("attempts:"+network, p.AttemptWindowSeconds, now) > p.LoginAttempts {
		if !g.ban(event, "ip", network, "attempts", p.BanSeconds, now) {
			return login.reject("attempts", network, now)
		}
		if p.ObserveOnly {
			return false
		}
		g.totals.Blocked++
		return true
	}
	return false
}

func (r *riskLogin) reject(reason, target string, now int64) bool {
	if r.policy.ObserveOnly {
		r.guard.totals.Observed++
		r.guard.record(r.event, "observed", reason, target, now)
		return false
	}
	r.guard.totals.Blocked++
	r.guard.record(r.event, "blocked", reason, target, now)
	return true
}

// IPRiskAccountBlocked must run before ValidateAndFill. Keys never contain a
// username, email or password, and cannot correlate accounts across restarts.
func IPRiskAccountBlocked(c *gin.Context, username string) bool {
	value, _ := c.Get(riskLoginKey)
	r, ok := value.(*riskLogin)
	if !ok || r.policy.AccountFailures == 0 {
		return false
	}
	name := strings.ToLower(strings.TrimSpace(username))
	if name == "" {
		return false
	}
	sum := sha256.Sum256([]byte(riskAccountSalt + name))
	r.account = hex.EncodeToString(sum[:12])
	g := r.guard
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.policy != r.policy {
		return false
	}
	now := g.now().Unix()
	if ban, active := g.activeBan(r.account, now); active {
		return r.reject(ban.Reason, r.account, now)
	}
	return false
}

// RecordIPRiskCredentials receives the explicit credential result. Neither
// HTTP status nor a service, captcha, or concurrency error is a password failure.
func RecordIPRiskCredentials(c *gin.Context, valid bool) {
	value, _ := c.Get(riskLoginKey)
	r, ok := value.(*riskLogin)
	if !ok {
		return
	}
	g, p := r.guard, r.policy
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.policy != p {
		return
	}
	if valid {
		g.clearWindow(r.account)
		return
	}
	now := g.now().Unix()
	g.totals.Failures++
	g.record(r.event, "failed", "credentials", r.network, now)
	if p.LoginFailures > 0 && g.count(r.network, p.FailureWindowSeconds, now) >= p.LoginFailures {
		g.ban(r.event, "ip", r.network, "failures", p.BanSeconds, now)
	}
	if r.account != "" && g.count(r.account, p.AccountWindowSeconds, now) >= p.AccountFailures {
		g.ban(r.event, "account", r.account, "account", p.AccountLockSeconds, now)
	}
}
