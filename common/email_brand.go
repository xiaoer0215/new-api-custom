package common

import (
	"net/url"
	"strings"
)

// ResolveEmailLogoURL uses the same browser icon for previews and deliveries.
// Fallback is the light logo supplied by the caller.
func ResolveEmailLogoURL(fallback, baseURL string) string {
	OptionMapRWMutex.RLock()
	value := strings.TrimSpace(Favicon)
	OptionMapRWMutex.RUnlock()
	if value == "" {
		value = strings.TrimSpace(fallback)
	}
	if value == "" {
		value = "/logo.png"
	}
	ref, err := url.Parse(value)
	if err != nil || ref.User != nil {
		return ""
	}
	if !ref.IsAbs() {
		base, err := url.Parse(strings.TrimSpace(baseURL))
		if err != nil || base.Hostname() == "" || base.User != nil {
			return ""
		}
		base.Path = strings.TrimRight(base.Path, "/") + "/"
		ref = base.ResolveReference(ref)
	}
	if ref.Hostname() == "" || (ref.Scheme != "http" && ref.Scheme != "https") {
		return ""
	}
	return ref.String()
}
