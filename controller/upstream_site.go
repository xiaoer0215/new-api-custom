package controller

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	u "github.com/QuantumNous/new-api/pkg/upstreamsite"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

type upstreamManagementInput struct {
	Preferences *model.UpstreamSitePreferences `json:"preferences"`
	Kind        string                         `json:"kind" binding:"omitempty,oneof=sub2api newapi"`
	Origin      string                         `json:"origin" binding:"max=1024"`
	Username    string                         `json:"username" binding:"max=256"`
	Password    string                         `json:"password" binding:"max=2048"`
	Token       string                         `json:"token" binding:"max=8192"`
	UserID      int64                          `json:"user_id" binding:"min=0"`
	Challenge   string                         `json:"challenge" binding:"max=8192"`
	Name        string                         `json:"name" binding:"max=128"`
	ID          int64                          `json:"id" binding:"min=0"`
	Search      string                         `json:"search" binding:"max=128"`
	Page        int                            `json:"page" binding:"min=0,max=10000"`
	Group       string                         `json:"group" binding:"max=128"`
	GroupID     *int64                         `json:"group_id" binding:"omitempty,gt=0"`
	Status      string                         `json:"status" binding:"omitempty,oneof=active disabled"`
	Filter      string                         `json:"status_filter" binding:"omitempty,oneof=active disabled"`
	Quota       *float64                       `json:"quota" binding:"omitempty,min=0,max=1000000"`
	Unlimited   *bool                          `json:"unlimited"`
	Amount      float64                        `json:"amount" binding:"min=0,max=1000000"`
	Method      string                         `json:"method" binding:"max=128"`
	Code        string                         `json:"code" binding:"max=256"`
	Plan        string                         `json:"plan" binding:"max=128"`
	Confirmed   bool                           `json:"confirmed"`
}

func activeUpstreamSession(ctx context.Context, client *u.UpstreamChannelClient, owner, id int, kind, site string) (u.UpstreamChannelSession, error) {
	binding := kind + " " + site
	var session u.UpstreamChannelSession
	if err := model.ReadUpstreamLogin(ctx, owner, id, binding, &session); err != nil {
		return session, err
	}
	if !session.Expired(time.Now()) {
		return session, nil
	}
	if session.RefreshToken == "" {
		return session, u.ErrUpstreamLoginExpired
	}
	// Complete a token rotation even when the browser cancels its query.
	renewCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 15*time.Second)
	defer cancel()
	session = u.UpstreamChannelSession{}
	err := model.RenewUpstreamLogin(renewCtx, owner, id, binding, &session, func() (bool, error) {
		if !session.Expired(time.Now()) {
			return false, nil
		}
		if session.RefreshToken == "" {
			return false, u.ErrUpstreamLoginExpired
		}
		var next *u.UpstreamChannelSession
		var err error
		if kind == "newapi" {
			next, err = client.NewAPIRefreshSession(renewCtx, site, &session)
		} else {
			next, err = client.RefreshSession(renewCtx, site, "", &session)
		}
		if errors.Is(err, u.ErrUpstreamLoginExpired) {
			session.RefreshToken = ""
			return true, nil
		}
		if err != nil {
			return false, err
		}
		next.FeedScope, next.LastLoginAt = session.FeedScope, session.LastLoginAt
		session = *next
		return true, nil
	})
	if err == nil && session.RefreshToken == "" && session.Expired(time.Now()) {
		err = u.ErrUpstreamLoginExpired
	}
	return session, err
}

func ListUpstreamSitePreferences(c *gin.Context) {
	rows := []model.UpstreamSitePreferences{}
	if err := model.DB.WithContext(c.Request.Context()).Where("owner_id = ?", c.GetInt("id")).Find(&rows).Error; err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, rows)
}

func ListUpstreamSites(c *gin.Context) {
	sites := []model.UpstreamSite{}
	if err := model.DB.WithContext(c.Request.Context()).Where("owner_id = ?", c.GetInt("id")).Order("id desc").Find(&sites).Error; err != nil {
		common.ApiError(c, err)
		return
	}
	for i := range sites {
		sites[i].ID = -sites[i].ID
	}
	common.ApiSuccess(c, sites)
}

func CreateUpstreamSite(c *gin.Context) {
	manageUpstreamSite(c, 0, "create")
}

func ManageUpstreamSite(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil || id == 0 || (id < 0 && -id <= 0) {
		common.ApiErrorStatus(c, 400, errors.New("invalid channel"))
		return
	}
	manageUpstreamSite(c, id, c.Param("operation"))
}

func manageUpstreamSite(c *gin.Context, id int, op string) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 32768)
	var req upstreamManagementInput
	if c.ShouldBindJSON(&req) != nil {
		common.ApiErrorStatus(c, 400, errors.New("invalid upstream request"))
		return
	}
	ctx := c.Request.Context()
	owner := c.GetInt("id")
	var kind, site, proxy string
	switch {
	case id == 0:
		origin, err := url.Parse(strings.TrimSpace(req.Origin))
		if err != nil || origin.Scheme != "https" || origin.Hostname() == "" || origin.User != nil || (origin.Path != "" && origin.Path != "/") || origin.RawQuery != "" || origin.ForceQuery || origin.Fragment != "" || len(origin.Host) > 270 || req.Kind == "" {
			common.ApiErrorStatus(c, 400, common.NewMessage("Enter an HTTPS site URL without a path."))
			return
		}
		kind, site = req.Kind, "https://"+strings.ToLower(strings.TrimSuffix(origin.Host, ":443"))
		req.Origin = site
		req.Name = strings.TrimSpace(req.Name)
		if req.Name == "" {
			req.Name = origin.Hostname()
		}
		if len([]rune(req.Name)) > 128 {
			common.ApiErrorStatus(c, 400, errors.New("invalid upstream name"))
			return
		}
		if service.UpstreamDNSClient(site) == nil {
			if err := service.ValidateSSRFProtectedFetchURL(site); err != nil {
				common.ApiErrorStatus(c, 400, common.NewMessage(u.ConnectionErrorKey(err)))
				return
			}
		}
	case id < 0:
		var row model.UpstreamSite
		if err := model.DB.WithContext(ctx).Where("owner_id = ? AND id = ?", owner, -id).First(&row).Error; err != nil {
			common.ApiErrorStatus(c, 404, errors.New("upstream not found"))
			return
		}
		kind, site = row.Kind, row.Origin
	default:
		ch, err := model.GetChannelById(id, false)
		if err != nil {
			common.ApiErrorStatus(c, 404, errors.New("channel not found"))
			return
		}
		origin, err := url.Parse(ch.GetBaseURL())
		if err == nil && origin.Scheme == "https" && origin.Host != "" && origin.User == nil {
			site = (&url.URL{Scheme: "https", Host: origin.Host}).String()
		}
		kind, proxy = ch.MonitorBalanceProtocol(), ch.GetSetting().Proxy
	}
	if (kind != "sub2api" && kind != "newapi") || site == "" {
		common.ApiErrorStatus(c, 400, errors.New("configure a Sub2API or New API HTTPS site for this channel"))
		return
	}
	if req.Origin != site {
		common.ApiErrorStatus(c, 409, errors.New("upstream address changed; refresh the channel list"))
		return
	}
	var err error
	binding := kind + " " + site
	if prefs := req.Preferences; prefs != nil {
		prefs.Notes = strings.TrimSpace(prefs.Notes)
		var tags []string
		seen := make(map[string]bool)
		for _, tag := range strings.Split(strings.ReplaceAll(prefs.Tags, "，", ","), ",") {
			tag = strings.TrimSpace(tag)
			if tag != "" && !seen[tag] {
				tags = append(tags, tag)
				seen[tag] = true
			}
		}
		prefs.Tags = strings.Join(tags, ",")
	}
	if op == "preferences" {
		if req.Preferences == nil {
			common.ApiErrorStatus(c, 400, errors.New("invalid upstream request"))
			return
		}
		if err := model.SaveUpstreamSiteData(ctx, owner, id, binding, req.Preferences, nil); err != nil {
			common.ApiError(c, err)
			return
		}
		common.ApiSuccess(c, req.Preferences)
		return
	}
	client := u.NewUpstreamChannelClient()
	client.DefaultProxy = proxy
	client.SetURLCheck(func(raw string) (string, error) { return raw, service.ValidateSSRFProtectedFetchURL(raw) })
	var session u.UpstreamChannelSession
	newAPI := kind == "newapi"
	if op == "delete-site" && id < 0 && req.Confirmed {
		if err = model.DeleteUpstreamSite(ctx, owner, -id); err != nil {
			common.ApiError(c, err)
			return
		}
		common.ApiSuccess(c, nil)
		return
	}
	if op == "connection" {
		session, err := activeUpstreamSession(ctx, client, owner, id, kind, site)
		if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) && !errors.Is(err, model.ErrInvalidUpstreamSession) && !errors.Is(err, u.ErrUpstreamLoginExpired) {
			if session.AccessToken != "" && session.LastLoginAt > 0 {
				common.ApiSuccess(c, gin.H{"connected": nil, "last_login_at": session.LastLoginAt, "user_id": session.UserID, "check_error_key": u.ConnectionErrorKey(err)})
				return
			}
			common.ApiErrorStatus(c, 502, common.NewMessage(u.ConnectionErrorKey(err)))
			return
		}
		connected := err == nil && session.AccessToken != ""
		common.ApiSuccess(c, gin.H{"connected": connected, "last_login_at": session.LastLoginAt, "user_id": session.UserID})
		return
	}
	if op == "disconnect" {
		err = model.DB.WithContext(ctx).Where("owner_id = ? AND channel_id = ?", owner, id).Delete(&model.UpstreamLogin{}).Error
		if err != nil {
			common.ApiError(c, err)
			return
		}
		common.ApiSuccess(c, nil)
		return
	}
	if op == "connect" || (id == 0 && (req.Username != "" || req.Password != "" || req.Token != "")) {
		if req.Token != "" {
			if newAPI && req.UserID <= 0 {
				common.ApiErrorStatus(c, 400, common.NewMessage("User ID must be a positive integer"))
				return
			}
			session.AccessToken = req.Token
			session.UserID = req.UserID
			if newAPI {
				_, err = client.NewAPISelf(ctx, site, "", &session)
			} else {
				_, err = client.Balance(ctx, site, "", &session)
			}
		} else if req.Username != "" && req.Password != "" {
			var login *u.UpstreamChannelSession
			if newAPI {
				login, err = client.NewAPILogin(ctx, site, req.Username, req.Password, req.Challenge, "")
			} else {
				login, err = client.Login(ctx, site, req.Username, req.Password, req.Challenge, "")
			}
			if err == nil && login != nil {
				session = *login
			}
		} else {
			common.ApiErrorStatus(c, 400, errors.New("upstream login required"))
			return
		}
		if err != nil || session.AccessToken == "" {
			common.ApiErrorStatus(c, 400, common.NewMessage(u.ConnectionErrorKey(err)))
			return
		}
		session.FeedScope = common.GetUUID()
		session.LastLoginAt = time.Now().Unix()
	}
	if id == 0 {
		row := model.UpstreamSite{OwnerID: owner, Name: req.Name, Kind: kind, Origin: site}
		var login any
		if session.AccessToken != "" {
			login = &session
		}
		err = model.CreateUpstreamSite(ctx, &row, req.Preferences, login)
		if errors.Is(err, model.ErrDuplicateUpstream) {
			common.ApiErrorStatus(c, 409, common.NewMessage("This upstream already exists."))
			return
		}
		if err != nil {
			common.ApiError(c, err)
			return
		}
		row.ID = -row.ID
		common.ApiSuccess(c, row)
		return
	}
	if op == "connect" {
		if err = model.SaveUpstreamSiteData(ctx, owner, id, binding, req.Preferences, &session); err != nil {
			common.ApiError(c, err)
			return
		}
		common.ApiSuccess(c, nil)
		return
	}
	newsOp := op == "announcements" || op == "sync-announcements"
	if !newsOp || !newAPI {
		if op == "announcements" {
			err = model.ReadUpstreamLogin(ctx, owner, id, binding, &session)
		} else {
			session, err = activeUpstreamSession(ctx, client, owner, id, kind, site)
		}
		if err != nil {
			switch {
			case errors.Is(err, gorm.ErrRecordNotFound), errors.Is(err, model.ErrInvalidUpstreamSession):
				common.ApiErrorStatus(c, 400, errors.New("connect an upstream account first"))
			case errors.Is(err, u.ErrUpstreamLoginExpired):
				common.ApiErrorStatus(c, 400, u.ErrUpstreamLoginExpired)
			default:
				common.ApiErrorStatus(c, 502, common.NewMessage(u.ConnectionErrorKey(err)))
			}
			return
		}
	}
	var result any
	switch op {
	case "verify", "balance":
		var amount float64
		if newAPI {
			var profile *u.NewAPIUserProfile
			profile, err = client.NewAPISelf(ctx, site, "", &session)
			if profile != nil {
				amount = profile.BalanceUSD
			}
		} else {
			amount, err = client.Balance(ctx, site, "", &session)
		}
		if op == "balance" {
			result = gin.H{"amount": amount, "read_at": time.Now().Unix()}
		}
		if err != nil {
			common.ApiErrorStatus(c, 400, common.NewMessage(u.ConnectionErrorKey(err)))
			return
		}
	case "announcements", "sync-announcements":
		// New API's public feed is site-specific. Sub2API's feed can be account-specific.
		scope := fmt.Sprintf("%x", sha256.Sum256([]byte(binding+"\x00"+session.FeedScope)))
		items := []u.UpstreamAnnouncement{}
		if op == "announcements" {
			err = model.LoadUpstreamNews(ctx, owner, id, scope, &items)
		} else {
			if newAPI {
				items, err = client.NewAPIAnnouncements(ctx, site, "", &session)
			} else {
				items, err = client.Announcements(ctx, site, "", &session)
			}
			if err == nil {
				err = model.StoreUpstreamNews(ctx, owner, id, scope, items)
			}
		}
		result = items
	case "keys":
		query := u.UpstreamAPIKeyQuery{Page: max(1, req.Page), PageSize: 20, Search: req.Search, Status: req.Filter}
		var page *u.UpstreamAPIKeyPage
		if newAPI {
			page, err = client.NewAPIListAPIKeys(ctx, site, "", &session, query)
		} else {
			page, err = client.ListAPIKeys(ctx, site, "", &session, query)
		}
		if page != nil {
			for i := range page.Items {
				page.Items[i].Key = ""
			}
		}
		result = page
	case "groups":
		if newAPI {
			result, err = client.NewAPIAPIKeyGroups(ctx, site, "", &session)
		} else {
			result, err = client.APIKeyGroups(ctx, site, "", &session)
		}
	case "plans", "usage", "methods":
		if newAPI {
			common.ApiErrorStatus(c, 400, errors.New("this upstream supports redemption only"))
			return
		}
		switch op {
		case "plans":
			result, err = client.SubscriptionInfo(ctx, site, "", &session)
		case "usage":
			result, err = client.SubscriptionUsage(ctx, site, "", &session)
		default:
			result, err = client.RechargeInfo(ctx, site, "", &session)
		}
	case "create-key", "update-key", "key-quota", "key-value", "delete-key", "redeem", "recharge", "subscribe":
		if !req.Confirmed {
			common.ApiErrorStatus(c, 400, errors.New("confirmation required"))
			return
		}
		switch op {
		case "key-value":
			if newAPI {
				result, err = client.NewAPIRevealAPIKey(ctx, site, "", &session, req.ID)
			} else {
				result, err = client.RevealAPIKey(ctx, site, "", &session, req.ID)
			}
		case "key-quota":
			if req.ID <= 0 || req.Unlimited == nil || (!*req.Unlimited && req.Quota == nil) || (!newAPI && !*req.Unlimited && *req.Quota == 0) {
				common.ApiErrorStatus(c, 400, errors.New("invalid key quota"))
				return
			}
			if newAPI {
				_, err = client.NewAPIUpdateAPIKey(ctx, site, "", &session, req.ID, u.UpstreamAPIKeyUpdateRequest{RemainQuota: req.Quota, UnlimitedQuota: req.Unlimited})
			} else {
				quota := 0.0
				if !*req.Unlimited {
					quota = *req.Quota
				}
				_, err = client.UpdateAPIKey(ctx, site, "", &session, req.ID, u.UpstreamAPIKeyUpdateRequest{Quota: &quota})
			}
		case "create-key":
			input := u.UpstreamAPIKeyCreateRequest{Name: req.Name, GroupName: req.Group, GroupID: req.GroupID}
			var key *u.UpstreamAPIKey
			if newAPI {
				key, err = client.NewAPICreateAPIKey(ctx, site, "", &session, input)
			} else {
				key, err = client.CreateAPIKey(ctx, site, "", &session, input)
			}
			if key != nil {
				result = gin.H{"id": key.ID, "name": key.Name}
			}
		case "update-key":
			if req.Status == "" || req.ID <= 0 {
				common.ApiErrorStatus(c, 400, errors.New("key and status required"))
				return
			}
			input := u.UpstreamAPIKeyUpdateRequest{Status: &req.Status}
			if newAPI {
				_, err = client.NewAPIUpdateAPIKey(ctx, site, "", &session, req.ID, input)
			} else {
				_, err = client.UpdateAPIKey(ctx, site, "", &session, req.ID, input)
			}
		case "delete-key":
			if newAPI {
				err = client.NewAPIDeleteAPIKey(ctx, site, "", &session, req.ID)
			} else {
				err = client.DeleteAPIKey(ctx, site, "", &session, req.ID)
			}
		case "redeem":
			if newAPI {
				result, err = client.NewAPIRedeem(ctx, site, "", &session, req.Code)
			} else {
				result, err = client.Redeem(ctx, site, "", &session, req.Code)
			}
		case "recharge", "subscribe":
			if newAPI || req.Method == "" {
				common.ApiErrorStatus(c, 400, errors.New("invalid payment method for upstream"))
				return
			}
			if op == "recharge" && req.Amount > 0 {
				result, err = client.CreateRecharge(ctx, site, "", &session, u.UpstreamRechargeRequest{Amount: req.Amount, PaymentMethod: req.Method})
			} else if op == "subscribe" && strings.TrimSpace(req.Plan) != "" {
				result, err = client.CreateSubscription(ctx, site, "", &session, u.UpstreamSubscriptionRequest{PlanID: req.Plan, PaymentMethod: req.Method})
			} else {
				common.ApiErrorStatus(c, 400, errors.New("invalid order"))
				return
			}
		}
		model.RecordOperationAuditLog(owner, c.GetInt("role"), "Upstream site operation", c.ClientIP(), "upstream."+op, map[string]any{"channel_id": id, "success": err == nil}, nil, nil, c)
	default:
		common.ApiErrorStatus(c, 404, errors.New("unknown upstream operation"))
		return
	}
	if err != nil {
		common.ApiErrorStatus(c, 502, errors.New("upstream operation failed; check the upstream account and permissions"))
		return
	}
	common.ApiSuccess(c, result)
}
