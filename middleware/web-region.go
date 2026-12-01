package middleware

import (
	_ "embed"
	"net"
	"net/http"
	"net/netip"
	"os"
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
	"golang.org/x/text/language"
)

//go:embed web-region-blocked.html
var webRegionBlockedPage []byte

// WebRegionRestriction belongs only to the web serving chain, after API routes
// and uploaded artifacts have been registered. Never attach it globally.
func WebRegionRestriction(renderBlockedPage ...gin.HandlerFunc) gin.HandlerFunc {
	proxies, _, err := common.ResolveTrustedProxies(os.Getenv("TRUSTED_PROXIES"))
	var trusted []netip.Prefix
	if err == nil {
		for _, proxy := range proxies {
			prefix, parseErr := netip.ParsePrefix(proxy)
			if parseErr != nil {
				addr, addrErr := netip.ParseAddr(proxy)
				if addrErr != nil {
					err = addrErr
					break
				}
				prefix = netip.PrefixFrom(addr, addr.BitLen())
			}
			trusted = append(trusted, prefix)
		}
	}
	if err != nil {
		common.SysError("web region trusted proxies: " + err.Error())
		trusted = nil
	}
	return func(c *gin.Context) {
		if !system_setting.WebRegionRestrictionEnabled() {
			c.Next()
			return
		}
		// Inspect the socket peer, not ClientIP(), which represents the visitor.
		host, _, _ := net.SplitHostPort(c.Request.RemoteAddr)
		peer, _ := netip.ParseAddr(host)
		trustedPeer := false
		for _, prefix := range trusted {
			if prefix.Contains(peer.Unmap()) {
				trustedPeer = true
				break
			}
		}
		countries := c.Request.Header.Values("CF-IPCountry")
		country := ""
		if len(countries) == 1 {
			country = strings.TrimSpace(countries[0])
		}
		// XX is Cloudflare's unknown country, T1 denotes Tor. Neither provides
		// a verifiable region. Missing headers fail closed.
		region, regionErr := language.ParseRegion(country)
		knownCountry := len(country) == 2 && regionErr == nil && region.IsCountry() && region.String() == country
		c.Header("Cache-Control", "private, no-store")
		c.Writer.Header().Add("Vary", "CF-IPCountry")
		if trustedPeer && knownCountry && !slices.Contains(system_setting.WebRegionRestrictedCountries(), country) {
			c.Next()
			return
		}
		c.Header("X-Robots-Tag", "noindex, nofollow")
		c.Header("X-Content-Type-Options", "nosniff")
		if c.Request.Method == http.MethodHead {
			c.Header("Content-Type", "text/html; charset=utf-8")
			c.Status(http.StatusForbidden)
		} else if len(renderBlockedPage) > 0 && renderBlockedPage[0] != nil {
			renderBlockedPage[0](c)
		} else {
			c.Data(http.StatusForbidden, "text/html; charset=utf-8", webRegionBlockedPage)
		}
		c.Abort()
	}
}
