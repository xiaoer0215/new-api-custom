package controller

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	u "github.com/QuantumNous/new-api/pkg/upstreamsite"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
)

type upstreamRateReading struct {
	keyName   string
	group     string
	GroupName string   `json:"group_name,omitempty"`
	Rate      *float64 `json:"rate"`
	UsedAt    int64    `json:"used_at,omitempty"`
}

// Report the upstream failure separately from the gateway HTTP status.
// A remote 401 or 403 must not invalidate the operator's local session.
func upstreamRateError(c *gin.Context, err error) {
	var message *common.Message
	if !errors.As(err, &message) {
		key := u.ConnectionErrorKey(err)
		if key == "Login failed" {
			key = "Failed to load"
		}
		message = common.NewMessage(key)
	}
	common.ApiErrorStatus(c, http.StatusBadGateway, message)
}

func readUpstreamKeyRate(kind string, get func(string) ([]byte, error)) (upstreamRateReading, error) {
	var result upstreamRateReading
	if kind == "sub2api" {
		var billing struct {
			GroupName string   `json:"group_name"`
			Rate      *float64 `json:"effective_rate_multiplier"`
		}
		body, err := get("/v1/sub2api/billing")
		if err == nil && common.Unmarshal(body, &billing) == nil && billing.Rate != nil && *billing.Rate >= 0 {
			result.Rate = billing.Rate
			result.GroupName = billing.GroupName
			return result, nil
		}
		var response struct {
			Groups []struct {
				Name    string   `json:"name"`
				Bound   bool     `json:"bound_to_key"`
				Primary bool     `json:"primary"`
				Rate    *float64 `json:"effective_rate_multiplier"`
			} `json:"groups"`
		}
		body, err = get("/v1/sub2api/groups")
		if err != nil || len(body) == 0 {
			return result, err
		}
		if err = common.Unmarshal(body, &response); err != nil {
			return result, err
		}
		for _, g := range response.Groups {
			if g.Bound && g.Primary && g.Rate != nil && *g.Rate >= 0 {
				result.Rate = g.Rate
				result.GroupName = g.Name
				break
			}
		}
		return result, nil
	}
	if kind != "newapi" {
		return result, nil
	}
	var usage struct {
		Data struct {
			Name  string   `json:"name"`
			Rate  *float64 `json:"group_ratio"`
			Group string   `json:"group"`
		} `json:"data"`
	}
	body, err := get("/api/usage/token/")
	if err != nil || len(body) == 0 {
		return result, err
	}
	if err := common.Unmarshal(body, &usage); err != nil {
		return result, err
	}
	if usage.Data.Rate != nil && *usage.Data.Rate >= 0 {
		result.Rate = usage.Data.Rate
		result.GroupName = usage.Data.Group
	}
	result.keyName = usage.Data.Name
	result.group = usage.Data.Group
	if usage.Data.Group == "" || usage.Data.Group == "auto" {
		return result, nil
	}
	rate, err := newAPIPublishedGroupRate(usage.Data.Group, get)
	if rate != nil {
		result.Rate, result.GroupName = rate, usage.Data.Group
	}
	if result.Rate != nil {
		return result, nil
	}
	return result, err
}

func newAPIPublishedGroupRate(group string, get func(string) ([]byte, error)) (*float64, error) {
	groups, err := readChannelGroups("newapi", get)
	for _, g := range groups {
		if g.Name == group && g.Ratio != nil && *g.Ratio >= 0 {
			return g.Ratio, nil
		}
	}
	return nil, err
}

func GetUpstreamKeyRate(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil || id <= 0 {
		c.AbortWithStatus(400)
		return
	}
	ch, err := model.GetChannelById(id, true)
	if err != nil {
		c.AbortWithStatus(404)
		return
	}
	kind := ch.MonitorBalanceProtocol()
	base, err := url.Parse(ch.GetBaseURL())
	if err != nil || base.Scheme != "https" || base.Host == "" || base.User != nil || base.RawQuery != "" || base.Fragment != "" || (kind != "newapi" && kind != "sub2api") {
		if strings.HasSuffix(c.FullPath(), "/groups") {
			common.ApiSuccess(c, []channelRateGroup{})
			return
		}
		common.ApiSuccess(c, upstreamRateReading{})
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 10*time.Second)
	defer cancel()
	root := strings.TrimRight(base.String(), "/")
	if kind == "sub2api" {
		root = strings.TrimSuffix(root, "/v1")
	}
	if kind == "newapi" {
		root = strings.TrimSuffix(strings.TrimSuffix(root, "/v1"), "/api")
	}
	dnsClient := service.UpstreamDNSClient(root)
	if dnsClient == nil || ch.GetSetting().Proxy != "" {
		if err := service.ValidateSSRFProtectedFetchURL(root); err != nil {
			upstreamRateError(c, err)
			return
		}
	}
	client := service.GetSSRFProtectedHTTPClient()
	if dnsClient != nil {
		client = dnsClient
	}
	if proxy := ch.GetSetting().Proxy; proxy != "" {
		client, err = service.GetHttpClientWithProxy(proxy)
		if err != nil {
			upstreamRateError(c, err)
			return
		}
	}
	httpClient := &http.Client{Transport: client.Transport, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	get := func(path string) ([]byte, error) {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, root+path, nil)
		if err != nil {
			return nil, err
		}
		if path != "/api/pricing" {
			req.Header = GetAuthHeader(strings.TrimSpace(ch.Key))
		}
		res, err := httpClient.Do(req)
		if err != nil {
			return nil, err
		}
		defer res.Body.Close()
		if res.StatusCode == 404 || res.StatusCode == 405 {
			return nil, nil
		}
		if res.StatusCode != 200 {
			switch res.StatusCode {
			case http.StatusForbidden:
				return nil, common.NewMessage("The upstream server denied access (HTTP 403).")
			case http.StatusUnauthorized:
				return nil, common.NewMessage("401 Unauthorized")
			case http.StatusTooManyRequests:
				return nil, common.NewMessage("Too many requests")
			default:
				return nil, common.NewMessage("Invalid response")
			}
		}
		const limit = 2 << 20
		b, err := io.ReadAll(io.LimitReader(res.Body, limit+1))
		if len(b) > limit {
			return nil, errors.New("response too large")
		}
		return b, err
	}
	if strings.HasSuffix(c.FullPath(), "/groups") {
		groups, err := readChannelGroups(kind, get)
		if err != nil {
			upstreamRateError(c, err)
			return
		}
		common.ApiSuccess(c, groups)
		return
	}
	reading, err := readUpstreamKeyRate(kind, get)
	if err != nil {
		upstreamRateError(c, err)
		return
	}
	if kind == "newapi" && reading.Rate == nil && reading.group != "auto" {
		origin := (&url.URL{Scheme: base.Scheme, Host: base.Host}).String()
		accountClient := u.NewUpstreamChannelClient()
		accountClient.DefaultProxy = ch.GetSetting().Proxy
		accountClient.SetURLCheck(func(raw string) (string, error) { return raw, service.ValidateSSRFProtectedFetchURL(raw) })
		if session, e := activeUpstreamSession(ctx, accountClient, c.GetInt("id"), id, kind, origin); e == nil {
			group := reading.group
			if group == "" {
				group, _ = accountClient.NewAPIChannelGroup(ctx, origin, &session, ch.Key, reading.keyName)
			}
			if group != "" && group != "auto" {
				if published, _ := newAPIPublishedGroupRate(group, get); published != nil {
					reading.GroupName, reading.Rate = group, published
				} else {
					groups, _ := accountClient.NewAPIAPIKeyGroups(ctx, origin, "", &session)
					for _, g := range groups {
						if g.Name == group && g.Ratio != nil && *g.Ratio >= 0 {
							reading.GroupName, reading.Rate = group, g.Ratio
							break
						}
					}
				}
			}
		}
	}
	if reading.Rate != nil {
		if err := model.RecordObservedUpstreamRate(ctx, model.ObservedUpstreamRate{
			ChannelID: id, ChannelName: ch.Name, GroupName: reading.GroupName,
			Origin: (&url.URL{Scheme: base.Scheme, Host: base.Host}).String(), Rate: *reading.Rate,
		}); err != nil {
			c.AbortWithStatus(500)
			return
		}
	}
	common.ApiSuccess(c, reading)
}

type channelRateGroup struct {
	ID    int64    `json:"id"`
	Name  string   `json:"name"`
	Ratio *float64 `json:"ratio"`
}

func readChannelGroups(kind string, get func(string) ([]byte, error)) ([]channelRateGroup, error) {
	groups := []channelRateGroup{}
	if kind == "newapi" {
		body, err := get("/api/pricing")
		if err != nil || len(body) == 0 {
			return groups, err
		}
		var prices struct {
			Ratios map[string]*float64 `json:"group_ratio"`
		}
		if err := common.Unmarshal(body, &prices); err != nil {
			return nil, err
		}
		for name, rate := range prices.Ratios {
			groups = append(groups, channelRateGroup{Name: name, Ratio: rate})
		}
		sort.Slice(groups, func(i, j int) bool { return groups[i].Name < groups[j].Name })
		return groups, nil
	}
	body, err := get("/v1/sub2api/groups")
	if err != nil || len(body) == 0 {
		return groups, err
	}
	var result struct {
		Groups []struct {
			ID        int64
			Name      string
			Bound     bool     `json:"bound_to_key"`
			Effective *float64 `json:"effective_rate_multiplier"`
		}
	}
	if err := common.Unmarshal(body, &result); err != nil {
		return nil, err
	}
	for _, g := range result.Groups {
		if g.Bound {
			groups = append(groups, channelRateGroup{g.ID, g.Name, g.Effective})
		}
	}
	return groups, nil
}
