package middleware

import (
	"container/list"
	"net"
	"net/http"
	"net/netip"
	"os"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
)

const (
	loginFloodContextKey = "login_flood_host"
	maxLoginFloodHosts   = 256
)

// LoginFloodStats contains no client addresses, user names or credentials.
type LoginFloodStats struct {
	Host              string `json:"host"`
	Attempts          uint64 `json:"attempts"`
	Suspicious        uint64 `json:"suspicious"`
	Rejected          uint64 `json:"rejected"`
	Challenges        uint64 `json:"challenges"`
	FailedCredentials uint64 `json:"failed_credentials"`
	Active            bool   `json:"active"`
	ActiveUntil       int64  `json:"active_until"`
}

type loginFloodHost struct {
	LoginFloodStats
	guard    *loginFloodGuard
	lastSeen time.Time
	until    time.Time
	// Only the most recent threshold events are needed to detect the next
	// excess request. Replacing the oldest slot keeps a sustained flood O(1).
	recent []int64
	oldest int
}

type loginFloodGuard struct {
	mu                sync.Mutex
	hosts             map[string]*list.Element
	lru               list.List
	now               func() time.Time
	ipLimit           common.InMemoryRateLimiter
	verificationSlots chan struct{}
}

func newLoginFloodGuard(now func() time.Time) *loginFloodGuard {
	g := &loginFloodGuard{
		hosts: make(map[string]*list.Element), now: now,
		verificationSlots: make(chan struct{}, 32),
	}
	// Expire timestamps on access. The LRU bounds idle keys without a timer.
	g.ipLimit.InitWithCapacity(0, 16384)
	return g
}

var passwordLoginFlood = newLoginFloodGuard(time.Now)

func (g *loginFloodGuard) begin(host string, config system_setting.BotProtectionConfig) (*loginFloodHost, bool) {
	g.mu.Lock()
	defer g.mu.Unlock()
	now := g.now()
	element := g.hosts[host]
	if element == nil {
		if len(g.hosts) >= maxLoginFloodHosts {
			oldest := g.lru.Back()
			delete(g.hosts, oldest.Value.(*loginFloodHost).Host)
			g.lru.Remove(oldest)
		}
		entry := &loginFloodHost{LoginFloodStats: LoginFloodStats{Host: host}, guard: g}
		element = g.lru.PushFront(entry)
		g.hosts[host] = element
	} else {
		g.lru.MoveToFront(element)
	}
	entry := element.Value.(*loginFloodHost)
	entry.lastSeen = now
	if config.LoginFloodStatsEnabled {
		entry.Attempts++
	}
	if !config.LoginFloodCrossIP || (len(entry.recent) > 0 && cap(entry.recent) != config.LoginFloodThreshold) {
		entry.recent, entry.oldest, entry.until = nil, 0, time.Time{}
	}
	return entry, now.Before(entry.until)
}

// Called only for unverified script-like requests, including those rejected
// immediately. Successful Turnstile checks and ordinary users never extend it.
func (g *loginFloodGuard) suspicious(entry *loginFloodHost, config system_setting.BotProtectionConfig) bool {
	g.mu.Lock()
	defer g.mu.Unlock()
	if config.LoginFloodStatsEnabled {
		entry.Suspicious++
	}
	if !config.LoginFloodCrossIP {
		return false
	}
	now := g.now()
	if cap(entry.recent) != config.LoginFloodThreshold {
		entry.recent = make([]int64, 0, config.LoginFloodThreshold)
		entry.oldest = 0
	}
	if len(entry.recent) < config.LoginFloodThreshold {
		entry.recent = append(entry.recent, now.UnixNano())
	} else {
		if now.UnixNano()-entry.recent[entry.oldest] < int64(config.LoginFloodWindowSeconds)*int64(time.Second) {
			entry.until = now.Add(time.Duration(config.LoginFloodRecoverySeconds) * time.Second)
		}
		entry.recent[entry.oldest] = now.UnixNano()
		entry.oldest = (entry.oldest + 1) % len(entry.recent)
	}
	return now.Before(entry.until)
}

func (g *loginFloodGuard) stats(config system_setting.BotProtectionConfig) []LoginFloodStats {
	rows := []LoginFloodStats{}
	if !config.LoginFloodEnabled || !config.LoginFloodStatsEnabled {
		return rows
	}
	g.mu.Lock()
	now := g.now()
	for host, element := range g.hosts {
		entry := element.Value.(*loginFloodHost)
		if (host == "*") == config.LoginFloodPerHost || slices.Contains(config.LoginFloodExcludedHosts, host) || now.Sub(entry.lastSeen) >= 24*time.Hour {
			continue
		}
		row := entry.LoginFloodStats
		// Report detection independently of Turnstile availability. The UI
		// distinguishes detection-only mode from active challenges.
		row.Active = config.LoginFloodCrossIP && now.Before(entry.until)
		if row.Active {
			row.ActiveUntil = entry.until.Unix()
		}
		rows = append(rows, row)
	}
	g.mu.Unlock()
	sort.Slice(rows, func(i, j int) bool {
		if rows[i].Active != rows[j].Active {
			return rows[i].Active
		}
		return rows[i].Host < rows[j].Host
	})
	return rows
}

func GetLoginFloodStats(config system_setting.BotProtectionConfig) []LoginFloodStats {
	return passwordLoginFlood.stats(config)
}

// Only explicitly configured direct peers may supply Cloudflare and forwarded
// host headers. Gin already verifies the X-Forwarded-For chain for ClientIP.
func loginProxyPrefixes() []netip.Prefix {
	proxies, defaults, err := common.ResolveTrustedProxies(os.Getenv("TRUSTED_PROXIES"))
	if err != nil || defaults {
		return nil
	}
	var prefixes []netip.Prefix
	for _, proxy := range proxies {
		if prefix, err := netip.ParsePrefix(proxy); err == nil {
			prefixes = append(prefixes, prefix)
		} else if addr, err := netip.ParseAddr(proxy); err == nil {
			prefixes = append(prefixes, netip.PrefixFrom(addr, addr.BitLen()))
		}
	}
	return prefixes
}

func loginRequestHost(c *gin.Context, trusted []netip.Prefix) string {
	host := system_setting.NormalizeLoginHost(c.Request.Host)
	peer, _, _ := net.SplitHostPort(c.Request.RemoteAddr)
	address, err := netip.ParseAddr(peer)
	if err != nil {
		return host
	}
	for _, prefix := range trusted {
		if !prefix.Contains(address.Unmap()) {
			continue
		}
		if values := c.Request.Header.Values("X-Forwarded-Host"); len(values) == 1 {
			if forwarded := system_setting.NormalizeLoginHost(values[0]); forwarded != "" {
				host = forwarded
			}
		}
		if values := c.Request.Header.Values("CF-Connecting-IP"); len(values) == 1 {
			if ip, err := netip.ParseAddr(strings.TrimSpace(values[0])); err == nil && ip.Zone() == "" {
				// Keep Gin's login throttles, verification and audit on the same IP.
				c.Request.Header.Set("X-Forwarded-For", ip.Unmap().String())
			}
		}
		break
	}
	return host
}

func scriptLoginRequest(r *http.Request) bool {
	if ref := strings.TrimSpace(r.Referer()); ref != "" && ref != "-" {
		return false
	}
	ua := strings.TrimSpace(r.UserAgent())
	return ua == "Mozilla/5.0" || (len(ua) < 20 && !strings.Contains(ua, "Chrome/") &&
		!strings.Contains(ua, "Safari/") && !strings.Contains(ua, "Firefox/") && !strings.Contains(ua, "Edg/"))
}

// Install before shared audit/rate limiting so rejected bursts never reach
// token lookup, request-body buffering, login decoding or password validation.
func LoginFloodProtection() gin.HandlerFunc {
	return passwordLoginFlood.middleware(loginProxyPrefixes())
}

func (g *loginFloodGuard) middleware(trusted []netip.Prefix) gin.HandlerFunc {
	return func(c *gin.Context) {
		if c.Request.Method != http.MethodPost || c.FullPath() != "/api/user/login" {
			c.Next()
			return
		}
		config := system_setting.GetBotProtectionConfig()
		if !config.LoginFloodEnabled {
			c.Next()
			return
		}
		host := loginRequestHost(c, trusted)
		if slices.Contains(config.LoginFloodExcludedHosts, host) {
			c.Next()
			return
		}
		if host == "" {
			c.Abort()
			common.ApiErrorT(c, "Invalid parameters")
			return
		}
		if !config.LoginFloodPerHost {
			host = "*"
		}
		entry, active := g.begin(host, config)
		if config.LoginFloodStatsEnabled {
			c.Set(loginFloodContextKey, entry)
		}
		script := scriptLoginRequest(c.Request)
		common.OptionMapRWMutex.RLock()
		secret := common.TurnstileSecretKey
		ready := common.TurnstileCheckEnabled && common.TurnstileSiteKey != "" && secret != ""
		common.OptionMapRWMutex.RUnlock()
		token := strings.TrimSpace(c.Query("turnstile"))
		// A presented credential is not evidence of verification. Defer counting
		// only until Siteverify has accepted or rejected the token.
		checkScriptToken := script && ready && token != ""
		if script && !checkScriptToken {
			active = g.suspicious(entry, config)
			if config.LoginFloodFastReject {
				g.reject(c, entry, config, "Too many requests", false)
				return
			}
		}
		if !g.ipLimit.Request(host+"|"+c.ClientIP(), config.LoginFloodIPLimit, int64(config.LoginFloodIPWindowSeconds)) {
			if checkScriptToken {
				g.suspicious(entry, config)
			}
			loginProtectionCounters.rateLimited.Add(1)
			g.reject(c, entry, config, "Too many requests", false)
			return
		}
		challenge := active && config.LoginFloodAutoChallenge && ready
		if challenge && token == "" {
			loginProtectionCounters.challengeRequired.Add(1)
			g.reject(c, entry, config, "Complete Turnstile verification to continue.", true)
			return
		}
		if checkScriptToken || challenge {
			// Bound outbound checks separately from the existing password slots.
			select {
			case g.verificationSlots <- struct{}{}:
			default:
				if script {
					g.suspicious(entry, config)
				}
				g.reject(c, entry, config, "Login verification is temporarily unavailable.", false)
				return
			}
			valid := verifyTurnstile(c, secret, token)
			<-g.verificationSlots
			if !valid {
				if script {
					g.suspicious(entry, config)
				}
				loginProtectionCounters.challengeRejected.Add(1)
				g.reject(c, entry, config, "Turnstile verification failed, please refresh and try again!", false)
				return
			}
			c.Set("turnstile_verified_scope", TurnstileLoginFlood)
		}
		c.Next()
	}
}

func (g *loginFloodGuard) reject(c *gin.Context, entry *loginFloodHost, config system_setting.BotProtectionConfig, message string, challenge bool) {
	if config.LoginFloodStatsEnabled {
		g.mu.Lock()
		if challenge {
			entry.Challenges++
		} else {
			entry.Rejected++
		}
		g.mu.Unlock()
	}
	c.Header("Cache-Control", "no-store")
	c.Abort()
	common.ApiErrorT(c, message)
}
