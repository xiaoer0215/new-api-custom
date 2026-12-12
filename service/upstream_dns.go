package service

import (
	"context"
	"crypto/tls"
	"errors"
	"net"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
)

// UpstreamDNSClient is an opt-in direct transport for one configured hostname
// on development hosts whose system resolver synthesizes benchmark-range IPs.
func UpstreamDNSClient(site string) *http.Client {
	resolverIP := net.ParseIP(os.Getenv("UPSTREAM_DOT_SERVER"))
	u, err := url.Parse(site)
	if err != nil || u.Scheme != "https" || resolverIP == nil || u.Hostname() == "" || net.ParseIP(u.Hostname()) != nil {
		return nil
	}
	host := u.Hostname()
	allowed := false
	for _, candidate := range strings.Split(os.Getenv("UPSTREAM_DOT_HOST"), ",") {
		if strings.EqualFold(strings.TrimSpace(candidate), host) {
			allowed = true
			break
		}
	}
	if !allowed {
		return nil
	}
	dot := &tls.Dialer{NetDialer: &net.Dialer{Timeout: 5 * time.Second}, Config: &tls.Config{ServerName: resolverIP.String(), MinVersion: tls.VersionTLS12}}
	resolver := &net.Resolver{PreferGo: true, Dial: func(ctx context.Context, _, _ string) (net.Conn, error) {
		return dot.DialContext(ctx, "tcp", net.JoinHostPort(resolverIP.String(), "853"))
	}}
	dialer := &protectedFetchDialer{
		resolver:    resolver,
		dialContext: (&net.Dialer{Timeout: 10 * time.Second}).DialContext,
		getProtection: func() (*common.SSRFProtection, bool, error) {
			p, enabled, err := currentFetchProtection()
			if err != nil || !enabled || p == nil {
				return nil, true, errors.New("upstream DNS override requires outbound protection")
			}
			p.AllowPrivateIp = false
			p.ApplyIPFilterForDomain = true
			return p, true, nil
		},
	}
	return &http.Client{Transport: &http.Transport{
		DisableKeepAlives: true,
		DialContext: func(ctx context.Context, network, address string) (net.Conn, error) {
			target, _, err := net.SplitHostPort(address)
			if err != nil || !strings.EqualFold(target, host) {
				return nil, errors.New("unexpected upstream DNS target")
			}
			return dialer.DialContext(ctx, network, address)
		},
		TLSHandshakeTimeout: 10 * time.Second,
	}, Timeout: 30 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
}
