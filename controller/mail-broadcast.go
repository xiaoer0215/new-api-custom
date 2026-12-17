package controller

import (
	"fmt"
	"html"
	"net"
	"net/http"
	"net/mail"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
)

type MailBroadcastRequest struct {
	Mode            string `json:"mode"`
	IdsText         string `json:"ids_text"`
	IdsTextAlt      string `json:"idsText"`
	IdFrom          int    `json:"id_from"`
	IdFromAlt       int    `json:"idFrom"`
	IdTo            int    `json:"id_to"`
	IdToAlt         int    `json:"idTo"`
	RecentDays      int    `json:"recent_days"`
	RecentDaysAlt   int    `json:"recentDays"`
	SkipZeroBalance bool   `json:"skip_zero_balance"`
	Subject         string `json:"subject"`
	Content         string `json:"content"`
	IsHTML          bool   `json:"is_html"`
	DryRun          bool   `json:"dry_run"`
	InboxCategory   string `json:"inbox_category"`
	InboxSubjectZh  string `json:"inbox_subject_zh"`
	InboxContentZh  string `json:"inbox_content_zh"`
	InboxSubjectEn  string `json:"inbox_subject_en"`
	InboxContentEn  string `json:"inbox_content_en"`
	SendEmail       bool   `json:"send_email"`
	SendSiteMessage bool   `json:"send_site_message"`
}

func normalizeMailBroadcastMode(mode string) string {
	switch strings.TrimSpace(mode) {
	case "ids", "range", "recent":
		return strings.TrimSpace(mode)
	default:
		return "all"
	}
}

func AdminPreviewMailBroadcastTargets(c *gin.Context) {
	mode := normalizeMailBroadcastMode(c.Query("mode"))
	idFrom := common.String2Int(c.Query("id_from"))
	idTo := common.String2Int(c.Query("id_to"))
	recentDays := common.String2Int(c.Query("recent_days"))
	skipZeroBalance := c.Query("skip_zero_balance") == "true" || c.Query("skip_zero_balance") == "1"
	targets, err := model.GetMailBroadcastTargets(mode, c.Query("ids_text"), idFrom, idTo, recentDays, skipZeroBalance)
	if err != nil {
		common.ApiErrorMsg(c, err.Error())
		return
	}
	page := common.String2Int(c.DefaultQuery("p", "1"))
	pageSize := common.String2Int(c.DefaultQuery("page_size", "20"))
	if page < 1 {
		page = 1
	}
	if pageSize < 1 {
		pageSize = 20
	}
	if pageSize > 100 {
		pageSize = 100
	}
	start := (page - 1) * pageSize
	end := start + pageSize
	if start > len(targets) {
		start = len(targets)
	}
	if end > len(targets) {
		end = len(targets)
	}
	common.ApiSuccess(c, gin.H{"count": len(targets), "preview": targets[start:end], "p": page, "page_size": pageSize})
}

func PrepareMailBroadcastPolishToken(c *gin.Context) {
	prepareMailBroadcastPolishToken(c, true)
	if !c.IsAborted() {
		c.Next()
	}
}

func MailBroadcastPolishModels(c *gin.Context) {
	prepareMailBroadcastPolishToken(c, false)
	if !c.IsAborted() {
		ListModels(c, constant.ChannelTypeOpenAI)
	}
}

func prepareMailBroadcastPolishToken(c *gin.Context, forRelay bool) {
	userID := c.GetInt("id")
	userCache, err := model.GetUserCache(userID)
	if err != nil {
		c.AbortWithStatusJSON(http.StatusInternalServerError, gin.H{"error": gin.H{"message": "failed to load user"}})
		return
	}
	if userCache.Status != common.UserStatusEnabled {
		c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": gin.H{"message": "user is disabled"}})
		return
	}
	userCache.WriteContext(c)

	c.Set("use_access_token", false)

	rawTokenID := strings.TrimSpace(c.GetHeader("X-Polish-Token-ID"))
	if rawTokenID == "" {
		c.AbortWithStatusJSON(http.StatusBadRequest, gin.H{"error": gin.H{"message": "token id is required"}})
		return
	}
	tokenID, err := strconv.Atoi(rawTokenID)
	if err != nil || tokenID <= 0 {
		c.AbortWithStatusJSON(http.StatusBadRequest, gin.H{"error": gin.H{"message": "invalid polish token"}})
		return
	}
	token, err := model.GetTokenByIds(tokenID, userID)
	if err != nil || token == nil {
		c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": gin.H{"message": "polish token not found"}})
		return
	}
	if token.Status != common.TokenStatusEnabled ||
		(token.ExpiredTime != -1 && token.ExpiredTime < common.GetTimestamp()) ||
		(!token.UnlimitedQuota && token.RemainQuota <= 0) {
		c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": gin.H{"message": "polish token is unavailable"}})
		return
	}
	if forRelay && common.PauseAPICallEnabled {
		c.AbortWithStatusJSON(http.StatusServiceUnavailable, gin.H{"error": gin.H{"code": "api_calls_paused", "message": "API calls are temporarily paused"}})
		return
	}
	if allowedIPs := token.GetIpLimits(); len(allowedIPs) > 0 {
		clientIP := net.ParseIP(c.ClientIP())
		if clientIP == nil || !common.IsIpInCIDRList(clientIP, allowedIPs) {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": gin.H{"message": "client IP is not allowed by the polish token"}})
			return
		}
	}

	usingGroup := userCache.Group
	if token.Group != "" {
		if !service.GroupInUserUsableGroups(userCache.Group, token.Group) ||
			(token.Group != "auto" && !ratio_setting.ContainsGroupRatio(token.Group)) {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": gin.H{"message": "polish token group is unavailable"}})
			return
		}
		usingGroup = token.Group
	}
	if forRelay {
		var request struct {
			Group string `json:"group"`
		}
		if err := common.UnmarshalBodyReusable(c, &request); err != nil {
			c.AbortWithStatusJSON(http.StatusBadRequest, gin.H{"error": gin.H{"message": "invalid polish request"}})
			return
		}
		if request.Group != "" && request.Group != usingGroup {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": gin.H{"message": "polish request group must match the selected token"}})
			return
		}
	}
	if err = middleware.SetupContextForToken(c, token); err != nil {
		c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": gin.H{"message": err.Error()}})
		return
	}
	common.SetContextKey(c, constant.ContextKeyUsingGroup, usingGroup)
}

func MailBroadcastPolish(c *gin.Context) {
	Relay(c, types.RelayFormatOpenAI)
}

func renderMailBroadcastContent(req MailBroadcastRequest, target model.MailBroadcastTarget, baseURL string) string {
	name := target.DisplayName
	if name == "" {
		name = target.Username
	}
	if name == "" {
		name = fmt.Sprintf("User %d", target.Id)
	}
	publishedAt := time.Now().In(time.FixedZone("GMT+8", 8*3600)).Format("2006-01-02 15:04:05")
	logoURL := resolveEmailLogoURL(common.Logo, baseURL)
	content := strings.NewReplacer(
		"{{id}}", fmt.Sprintf("%d", target.Id),
		"{{username}}", target.Username,
		"{{display_name}}", target.DisplayName,
		"{{name}}", name,
		"{{email}}", target.Email,
		"{{site_name}}", common.SystemName,
		"{{site_url}}", system_setting.ServerAddress,
		"{{logo_url}}", logoURL,
		"{{published_at}}", "GMT+8 "+publishedAt,
	).Replace(req.Content)
	if req.IsHTML {
		return content
	}
	return strings.ReplaceAll(html.EscapeString(content), "\n", "<br>")
}

func renderSiteMessageContent(content string, target model.MailBroadcastTarget, baseURL string) string {
	name := target.DisplayName
	if name == "" {
		name = target.Username
	}
	if name == "" {
		name = fmt.Sprintf("User %d", target.Id)
	}
	logoURL := resolveEmailLogoURL(common.Logo, baseURL)
	content = strings.NewReplacer(
		"{{id}}", fmt.Sprintf("%d", target.Id),
		"{{username}}", target.Username,
		"{{display_name}}", target.DisplayName,
		"{{name}}", name,
		"{{site_name}}", common.SystemName,
		"{{site_url}}", system_setting.ServerAddress,
		"{{logo_url}}", logoURL,
		"\u793a\u4f8b\u7528\u6237", name,
		"Example user", name,
		"Example User", name,
	).Replace(content)
	return content
}

func createBroadcastSiteMessage(req MailBroadcastRequest, target model.MailBroadcastTarget, now int64, batchId string, baseURL string) error {
	titleZh := strings.TrimSpace(req.InboxSubjectZh)
	contentZh := strings.TrimSpace(req.InboxContentZh)
	titleEn := strings.TrimSpace(req.InboxSubjectEn)
	contentEn := strings.TrimSpace(req.InboxContentEn)
	if titleZh == "" {
		titleZh = req.Subject
	}
	if contentZh == "" {
		contentZh = req.Content
	}
	if titleEn == "" {
		titleEn = req.Subject
	}
	if contentEn == "" {
		contentEn = req.Content
	}
	return model.CreateCategorizedSiteMessage(model.SiteMessage{
		UserId: target.Id, TitleZh: renderSiteMessageContent(titleZh, target, baseURL),
		ContentZh: renderSiteMessageContent(contentZh, target, baseURL),
		TitleEn:   renderSiteMessageContent(titleEn, target, baseURL),
		ContentEn: renderSiteMessageContent(contentEn, target, baseURL),
		CreatedAt: now, BatchId: batchId, Source: "mail_broadcast", Category: req.InboxCategory,
	})
}

func AdminSendMailBroadcast(c *gin.Context) {
	var req MailBroadcastRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiErrorMsg(c, "invalid request")
		return
	}
	req.Mode = normalizeMailBroadcastMode(req.Mode)
	if strings.TrimSpace(req.IdsText) == "" {
		req.IdsText = req.IdsTextAlt
	}
	if req.IdFrom <= 0 {
		req.IdFrom = req.IdFromAlt
	}
	if req.IdTo <= 0 {
		req.IdTo = req.IdToAlt
	}
	if req.RecentDays <= 0 {
		req.RecentDays = req.RecentDaysAlt
	}
	req.Subject = strings.TrimSpace(req.Subject)
	req.Content = strings.TrimSpace(req.Content)
	if req.SendSiteMessage && req.InboxCategory != "" && !model.ValidSiteMessageCategory(req.InboxCategory) {
		common.ApiErrorMsg(c, "invalid site message category")
		return
	}
	if !req.SendEmail && !req.SendSiteMessage {
		common.ApiErrorMsg(c, "at least one delivery channel is required")
		return
	}
	if req.Subject == "" || req.Content == "" {
		common.ApiErrorMsg(c, "subject and content are required")
		return
	}

	skipZeroBalance := req.SkipZeroBalance && req.SendEmail
	targets, err := model.GetMailBroadcastTargets(req.Mode, req.IdsText, req.IdFrom, req.IdTo, req.RecentDays, skipZeroBalance)
	if err != nil {
		common.ApiErrorMsg(c, err.Error())
		return
	}
	if len(targets) == 0 {
		common.ApiErrorMsg(c, "no recipients matched")
		return
	}

	now := time.Now().Unix()
	batchId := "mail_" + common.GetRandomString(30)

	if req.DryRun {
		common.ApiSuccess(c, gin.H{
			"matched": len(targets), "sent": 0, "failed": 0, "skipped": 0,
			"site_message_sent": 0,
		})
		return
	}

	sent, failed, skipped, siteMessageSent := 0, 0, 0, 0
	baseURL := requestEmailOrigin(c)
	failures := make([]string, 0)
	for _, target := range targets {
		if req.SendSiteMessage {
			if err := createBroadcastSiteMessage(req, target, now, batchId, baseURL); err != nil {
				failed++
				if len(failures) < 20 {
					failures = append(failures, fmt.Sprintf("User #%d: platform message delivery failed", target.Id))
				}
			} else {
				siteMessageSent++
			}
		}
		if !req.SendEmail {
			continue
		}
		email := strings.TrimSpace(target.Email)
		if email == "" {
			skipped++
			continue
		}
		if _, err := mail.ParseAddress(email); err != nil {
			skipped++
			continue
		}
		if err := common.SendEmail(req.Subject, email, renderMailBroadcastContent(req, target, baseURL)); err != nil {
			failed++
			if len(failures) < 20 {
				failures = append(failures, fmt.Sprintf("%s: %s", model.FormatMailBroadcastTargetLabel(target), err.Error()))
			}
			continue
		}
		sent++
	}

	common.ApiSuccess(c, gin.H{
		"matched": len(targets), "sent": sent, "failed": failed, "skipped": skipped,
		"site_message_sent": siteMessageSent,
		"failures":          failures,
	})
}
