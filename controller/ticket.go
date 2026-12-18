package controller

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"html"
	"io"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
)

const (
	minTicketContentLength     = 15
	maxTicketTitleLength       = 120
	maxTicketContentLength     = 5000
	maxTicketImages            = 6
	ticketCreatedSystemMessage = "We have received your ticket. Please wait patiently, and we will reply as soon as possible."
	ticketClosedSystemMessage  = "This ticket has been closed. If you still need help, please create a new ticket. This ticket will be automatically deleted after 10 days. Thank you for your understanding and support."
	ticketCleanupInterval      = 24 * time.Hour
	ticketCleanupKeepDuration  = 10 * 24 * time.Hour
	ticketNotificationCooldown = 10 * time.Minute
)

type ticketNotificationState struct {
	lastSentAt               time.Time
	userRepliedAfterLastSent bool
}

var (
	ticketCleanupTaskOnce sync.Once
	ticketNotificationMu  sync.Mutex
	ticketNotifications   = map[int]*ticketNotificationState{}
)

type ticketCreateRequest struct {
	UserId   int      `json:"user_id"`
	Title    string   `json:"title"`
	Category string   `json:"category"`
	Priority string   `json:"priority"`
	Content  string   `json:"content"`
	Images   []string `json:"images"`
}

type ticketReplyRequest struct {
	Content string   `json:"content"`
	Images  []string `json:"images"`
}

type ticketStatusRequest struct {
	Status string `json:"status"`
}

type ticketUploadRequest struct {
	Image    string `json:"image"`
	Filename string `json:"filename"`
}

func ticketStatusLabel(status string) string {
	switch strings.TrimSpace(strings.ToLower(status)) {
	case model.TicketStatusOpen:
		return "Open"
	case model.TicketStatusPending:
		return "Pending"
	case model.TicketStatusProcessing:
		return "In Progress"
	case model.TicketStatusReplied:
		return "Replied"
	case model.TicketStatusResolved:
		return "Resolved"
	case model.TicketStatusClosed:
		return "Closed"
	default:
		return "Updated"
	}
}

func ticketStatusSummary(status string) string {
	switch strings.TrimSpace(strings.ToLower(status)) {
	case model.TicketStatusProcessing:
		return "Your ticket is currently being reviewed by our support team."
	case model.TicketStatusResolved:
		return "Your ticket has been marked as resolved. You can reply if you still need help."
	case model.TicketStatusClosed:
		return "Your ticket has been closed. You can create a new ticket if you need further assistance."
	default:
		return "Your support ticket has a new update. Please check the latest message."
	}
}

func truncateTicketPreview(content string, limit int) string {
	content = strings.TrimSpace(content)
	if content == "" {
		return ""
	}
	runes := []rune(content)
	if len(runes) <= limit {
		return content
	}
	return string(runes[:limit]) + "..."
}

func resolveTicketNotifyEmail(user *model.User) string {
	if user == nil {
		return ""
	}
	setting := user.GetSetting()
	if email := strings.TrimSpace(setting.NotificationEmail); email != "" {
		return email
	}
	return strings.TrimSpace(user.Email)
}

func buildTicketNotificationLink(ticket *model.Ticket, baseURL string) string {
	base := strings.TrimRight(strings.TrimSpace(baseURL), "/")
	if base == "" {
		base = strings.TrimRight(strings.TrimSpace(system_setting.ServerAddress), "/")
	}
	if base == "" {
		base = "http://localhost:3000"
	}
	if ticket != nil {
		if ticketNo := strings.TrimSpace(ticket.DisplayNo()); ticketNo != "" {
			return base + "/console/ticket/" + url.PathEscape(ticketNo)
		}
	}
	return base + "/console/ticket"
}

func buildTicketNotificationContent(ticket *model.Ticket, actorName string, latestContent string, baseURL string) string {
	systemName := strings.TrimSpace(common.SystemName)
	if systemName == "" {
		systemName = "New API"
	}
	title := "Ticket Update"
	ticketTitle := "Untitled Ticket"
	ticketStatus := ticketStatusLabel("")
	ticketNo := ""
	link := buildTicketNotificationLink(ticket, baseURL)
	if ticket != nil {
		ticketNo = ticket.DisplayNo()
		ticketStatus = ticketStatusLabel(ticket.Status)
		if strings.TrimSpace(ticket.Title) != "" {
			ticketTitle = ticket.Title
		}
	}
	if strings.TrimSpace(actorName) == "" {
		actorName = "System"
	}
	if strings.TrimSpace(latestContent) == "" {
		if ticket != nil {
			latestContent = ticketStatusSummary(ticket.Status)
		} else {
			latestContent = "Your support ticket has a new update. Please check the latest message."
		}
	}
	if ticketNo == "" {
		ticketNo = "TICKET"
	}
	safeSystemName := html.EscapeString(systemName)
	safeTitle := html.EscapeString(title)
	safeTicketTitle := html.EscapeString(ticketTitle)
	safeTicketNo := html.EscapeString(ticketNo)
	safeStatus := html.EscapeString(ticketStatus)
	safeActorName := html.EscapeString(strings.TrimSpace(actorName))
	safeContent := html.EscapeString(truncateTicketPreview(latestContent, 220))
	safeLink := html.EscapeString(link)
	brandLogo := buildEmailBrandLogoWithBase(common.SystemName, common.Logo, baseURL)

	return fmt.Sprintf(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>%s</title>
  </head>
  <body style="margin:0;padding:0;background:#eef3fb;color:#0f172a;-webkit-text-size-adjust:100%%;-ms-text-size-adjust:100%%;">
    <div style="display:none !important;visibility:hidden;mso-hide:all;max-height:0;max-width:0;overflow:hidden;opacity:0;color:transparent;font-size:1px;line-height:1px;">Your ticket %s has a new update.</div>
    <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" border="0" style="width:100%%;background:#eef3fb;margin:0;padding:0;border-collapse:collapse;">
      <tr>
        <td align="center" style="padding:32px 12px;">
          <table role="presentation" width="640" cellspacing="0" cellpadding="0" border="0" style="width:640px;max-width:640px;background:#ffffff;border:1px solid #d6e2f2;border-radius:20px;border-collapse:separate;font-family:Arial,Helvetica,sans-serif;">
            <tr>
              <td bgcolor="#2563eb" style="padding:30px 36px 28px;background:#2563eb;border-radius:20px 20px 0 0;">
                <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;">
                  <tr>
                    <td width="62" valign="middle">
                      <table role="presentation" width="54" height="54" cellspacing="0" cellpadding="0" border="0" style="width:54px;height:54px;background:#ffffff;border-radius:14px;border-collapse:separate;">
                        <tr><td align="center" valign="middle" style="padding:6px;">%s</td></tr>
                      </table>
                    </td>
                    <td valign="middle">
                      <div style="font-size:21px;line-height:25px;font-weight:800;color:#ffffff;">%s</div>
                      <div style="margin-top:4px;font-size:12px;line-height:18px;letter-spacing:1.8px;text-transform:uppercase;color:#bfdbfe;font-weight:800;">Ticket Update</div>
                    </td>
                  </tr>
                </table>
                <h1 style="margin:30px 0 0;font-size:30px;line-height:38px;font-weight:800;color:#ffffff;">%s</h1>
                <p style="margin:10px 0 0;font-size:15px;line-height:24px;color:#dbeafe;">Your support ticket has a new update. Please review the latest message below.</p>
              </td>
            </tr>
            <tr>
              <td style="padding:32px 36px 16px;">
                <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" border="0" style="width:100%%;background:#f8fbff;border:1px solid #bfdbfe;border-radius:18px;border-collapse:separate;">
                  <tr>
                    <td style="padding:22px 24px;">
                      <div style="font-size:12px;line-height:18px;color:#64748b;letter-spacing:2px;text-transform:uppercase;font-weight:800;margin-bottom:10px;">Ticket Details</div>
                      <div style="font-size:22px;line-height:30px;font-weight:800;color:#0f172a;">%s - %s</div>
                      <div style="margin-top:12px;font-size:14px;line-height:24px;color:#334155;">Status: <strong style="color:#2563eb;">%s</strong></div>
                      <div style="margin-top:6px;font-size:14px;line-height:24px;color:#334155;">Updated by: <strong style="color:#0f172a;">%s</strong></div>
                    </td>
                  </tr>
                </table>
                <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" border="0" style="margin-top:18px;width:100%%;background:#ffffff;border:1px solid #e2e8f0;border-left:4px solid #2563eb;border-radius:14px;border-collapse:separate;">
                  <tr>
                    <td style="padding:16px 18px;">
                      <div style="font-size:13px;line-height:20px;color:#64748b;font-weight:700;margin-bottom:8px;">Latest Message</div>
                      <div style="font-size:14px;line-height:24px;color:#334155;white-space:pre-wrap;word-break:break-word;">%s</div>
                    </td>
                  </tr>
                </table>
                <table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" style="margin:28px auto 12px;border-collapse:separate;">
                  <tr>
                    <td align="center" bgcolor="#2563eb" style="border-radius:12px;background:#2563eb;">
                      <a href="%s" style="display:inline-block;padding:14px 24px;border-radius:12px;background:#2563eb;color:#ffffff;text-decoration:none;font-size:15px;line-height:20px;font-weight:800;font-family:Arial,Helvetica,sans-serif;">View Ticket</a>
                    </td>
                  </tr>
                </table>
                <p style="margin:0 0 10px;font-size:12px;line-height:20px;color:#94a3b8;text-align:center;">If the button does not work, please open this link directly: <span style="word-break:break-all;color:#2563eb;">%s</span></p>
              </td>
            </tr>
            <tr>
              <td style="padding:22px 36px 34px;">
                <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;"><tr><td height="1" style="height:1px;background:#e2e8f0;font-size:0;line-height:0;">&nbsp;</td></tr></table>
                <p style="margin:18px 0 0;text-align:center;font-size:12px;line-height:20px;color:#94a3b8;">This email was sent automatically by %s. Please do not reply to this email.</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`, safeTitle, safeTicketNo, brandLogo, safeSystemName, safeTitle, safeTicketNo, safeTicketTitle, safeStatus, safeActorName, safeContent, safeLink, safeLink, safeSystemName)
}

func markTicketUserRepliedForNotification(ticketId int) {
	if ticketId <= 0 {
		return
	}
	ticketNotificationMu.Lock()
	defer ticketNotificationMu.Unlock()
	if state := ticketNotifications[ticketId]; state != nil && !state.lastSentAt.IsZero() {
		state.userRepliedAfterLastSent = true
	}
}

func reserveTicketUserNotification(ticketId int) bool {
	if ticketId <= 0 {
		return false
	}
	now := time.Now()
	ticketNotificationMu.Lock()
	defer ticketNotificationMu.Unlock()

	state := ticketNotifications[ticketId]
	if state == nil {
		ticketNotifications[ticketId] = &ticketNotificationState{lastSentAt: now}
		return true
	}
	if state.userRepliedAfterLastSent || state.lastSentAt.IsZero() || now.Sub(state.lastSentAt) >= ticketNotificationCooldown {
		state.lastSentAt = now
		state.userRepliedAfterLastSent = false
		return true
	}
	return false
}

func sendTicketUserNotificationAsync(ticketId int, actorName string, latestContent string, baseURL string) {
	go func() {
		ticket, err := model.GetTicketById(ticketId)
		if err != nil || ticket == nil {
			if err != nil {
				logger.LogWarn(context.Background(), fmt.Sprintf("ticket notify skipped, load ticket failed: %v", err))
			}
			return
		}
		user, err := model.GetUserById(ticket.UserId, false)
		if err != nil || user == nil {
			if err != nil {
				logger.LogWarn(context.Background(), fmt.Sprintf("ticket notify skipped, load user failed: %v", err))
			}
			return
		}
		receiver := resolveTicketNotifyEmail(user)
		if receiver == "" {
			return
		}
		if !reserveTicketUserNotification(ticket.Id) {
			return
		}
		subject := fmt.Sprintf("[%s] Ticket Update - %s", common.SystemName, ticket.DisplayNo())
		content := buildTicketNotificationContent(ticket, actorName, latestContent, baseURL)
		if err := common.SendEmail(subject, receiver, content); err != nil {
			logger.LogWarn(context.Background(), fmt.Sprintf("send ticket notification failed, ticket=%d user=%d err=%v", ticket.Id, user.Id, err))
		}
	}()
}

func GetSelfTicketSummary(c *gin.Context) {
	count, err := model.CountUnreadUserTickets(c.GetInt("id"))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{
		"unread_count": count,
		"has_unread":   count > 0,
	})
}

func MarkSelfTicketRead(c *gin.Context) {
	ticket, err := resolveSelfTicket(c)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if err := model.MarkTicketReadByUser(ticket.Id, c.GetInt("id")); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"id": ticket.Id, "ticket_no": ticket.DisplayNo()})
}

func GetAdminTicketSummary(c *gin.Context) {
	count, err := model.CountUnreadAdminTickets()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{
		"unread_count": count,
		"has_unread":   count > 0,
	})
}

func sanitizeTicketImages(images []string) []string {
	out := make([]string, 0, maxTicketImages)
	seen := make(map[string]struct{}, maxTicketImages)
	for _, image := range images {
		image = strings.TrimSpace(image)
		if image == "" {
			continue
		}
		lower := strings.ToLower(image)
		if !strings.HasPrefix(lower, "http://") && !strings.HasPrefix(lower, "https://") {
			continue
		}
		if _, ok := seen[image]; ok {
			continue
		}
		seen[image] = struct{}{}
		out = append(out, image)
		if len(out) >= maxTicketImages {
			break
		}
	}
	return out
}

func marshalTicketImages(images []string) string {
	images = sanitizeTicketImages(images)
	if len(images) == 0 {
		return "[]"
	}
	payload, err := common.Marshal(images)
	if err != nil {
		return "[]"
	}
	return string(payload)
}

func validateTicketText(title string, content string, requireTitle bool, strictContent bool) error {
	title = strings.TrimSpace(title)
	content = strings.TrimSpace(content)
	if requireTitle {
		if title == "" {
			return errors.New("工单标题不能为空")
		}
		titleLen := utf8.RuneCountInString(title)
		if titleLen > maxTicketTitleLength {
			return fmt.Errorf("工单标题不能超过 %d 个字符", maxTicketTitleLength)
		}
	}
	if content == "" {
		return errors.New("工单内容不能为空")
	}
	if strictContent && !isMeaningfulTicketContent(content) {
		return errors.New("工单内容至少 15 个有效字符，请描述清楚问题，不能使用纯数字、重复字符或占位内容")
	}
	if utf8.RuneCountInString(content) > maxTicketContentLength {
		return fmt.Errorf("工单内容不能超过 %d 个字符", maxTicketContentLength)
	}
	return nil
}

func isMeaningfulTicketContent(content string) bool {
	normalized := strings.Join(strings.Fields(strings.TrimSpace(content)), "")
	total := utf8.RuneCountInString(normalized)
	if total < minTicketContentLength {
		return false
	}

	counts := make(map[rune]int)
	lettersOrHan := 0
	digits := 0
	punctOrSymbol := 0
	meaningful := 0
	maxRepeat := 0

	for _, r := range normalized {
		counts[r]++
		if counts[r] > maxRepeat {
			maxRepeat = counts[r]
		}
		switch {
		case unicode.IsLetter(r) || unicode.Is(unicode.Han, r):
			lettersOrHan++
			meaningful++
		case unicode.IsDigit(r):
			digits++
		case unicode.IsPunct(r) || unicode.IsSymbol(r):
			punctOrSymbol++
		default:
			if !unicode.IsSpace(r) {
				meaningful++
			}
		}
	}

	if lettersOrHan == 0 && digits+punctOrSymbol >= total-1 {
		return false
	}
	if len(counts) <= 3 {
		return false
	}
	if float64(maxRepeat)/float64(total) > 0.65 {
		return false
	}
	if meaningful < 6 {
		return false
	}
	return true
}

func currentTicketSender(c *gin.Context) (int, string, string) {
	userId := c.GetInt("id")
	username := strings.TrimSpace(c.GetString("username"))
	if username == "" {
		if user, err := model.GetUserById(userId, false); err == nil && user != nil {
			username = strings.TrimSpace(user.DisplayName)
			if username == "" {
				username = user.Username
			}
		}
	}
	if username == "" {
		username = fmt.Sprintf("user-%d", userId)
	}
	senderRole := "user"
	if c.GetInt("role") >= common.RoleAdminUser {
		senderRole = "admin"
	}
	return userId, username, senderRole
}

func buildTicketDetail(ticket *model.Ticket) (gin.H, error) {
	messages, err := model.GetTicketMessages(ticket.Id)
	if err != nil {
		return nil, err
	}
	userGroup := ""
	userQuota := 0
	if ticket.UserId > 0 {
		var user model.User
		if err := model.DB.Select([]string{"group", "quota"}).Where("id = ?", ticket.UserId).First(&user).Error; err == nil {
			userGroup = user.Group
			userQuota = user.Quota
		} else {
			userGroup, _ = model.GetUserGroup(ticket.UserId, true)
		}
	}
	return gin.H{
		"ticket":     ticket,
		"messages":   messages,
		"user_group": userGroup,
		"user_quota": userQuota,
	}, nil
}

func resolveTicketRef(c *gin.Context) (string, error) {
	ref := strings.TrimSpace(c.Param("id"))
	if ref == "" {
		return "", errors.New("invalid ticket id")
	}
	return ref, nil
}

func resolveSelfTicket(c *gin.Context) (*model.Ticket, error) {
	ref, err := resolveTicketRef(c)
	if err != nil {
		return nil, err
	}
	ticket, err := model.GetTicketByRef(ref)
	if err != nil {
		return nil, err
	}
	if ticket.UserId != c.GetInt("id") {
		return nil, errors.New("无权访问该工单")
	}
	return ticket, nil
}

func resolveAdminTicket(c *gin.Context) (*model.Ticket, error) {
	ref, err := resolveTicketRef(c)
	if err != nil {
		return nil, err
	}
	return model.GetTicketByRef(ref)
}

func ListSelfTickets(c *gin.Context) {
	pageInfo := common.GetPageQuery(c)
	tickets, total, err := model.ListUserTickets(c.GetInt("id"), pageInfo, c.Query("status"), c.Query("keyword"))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	pageInfo.SetTotal(int(total))
	pageInfo.SetItems(tickets)
	common.ApiSuccess(c, pageInfo)
}

func CreateSelfTicket(c *gin.Context) {
	req := ticketCreateRequest{}
	if err := c.ShouldBindJSON(&req); err != nil {
		common.ApiError(c, err)
		return
	}
	req.Title = strings.TrimSpace(req.Title)
	req.Content = strings.TrimSpace(req.Content)
	if err := validateTicketText(req.Title, req.Content, true, true); err != nil {
		common.ApiError(c, err)
		return
	}

	userId, username, senderRole := currentTicketSender(c)
	now := time.Now().Unix()
	ticket := &model.Ticket{
		UserId:      userId,
		Username:    username,
		Title:       req.Title,
		Category:    model.NormalizeTicketCategory(req.Category),
		Priority:    model.NormalizeTicketPriority(req.Priority),
		Status:      model.TicketStatusOpen,
		LastReplyAt: now,
		CreatedAt:   now,
		UpdatedAt:   now,
	}
	message := &model.TicketMessage{
		SenderId:   userId,
		SenderName: username,
		SenderRole: senderRole,
		Content:    req.Content,
		Images:     marshalTicketImages(req.Images),
		CreatedAt:  now,
	}
	systemMessage := &model.TicketMessage{
		SenderId:   0,
		SenderName: "系统",
		SenderRole: "system",
		Content:    ticketCreatedSystemMessage,
		Images:     "[]",
		CreatedAt:  now + 1,
	}
	if err := model.CreateTicket(ticket, message, systemMessage); err != nil {
		common.ApiError(c, err)
		return
	}
	common.NotifyTicketChange(ticket.UserId)
	detail, err := buildTicketDetail(ticket)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, detail)
}

func CreateAdminTicket(c *gin.Context) {
	req := ticketCreateRequest{}
	if err := c.ShouldBindJSON(&req); err != nil || req.UserId <= 0 {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	target, err := model.GetUserById(req.UserId, false)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if !canManageTargetRole(c.GetInt("role"), target.Role) {
		common.ApiErrorT(c, "No permission to access users of same or higher level")
		return
	}
	req.Title = strings.TrimSpace(req.Title)
	req.Content = strings.TrimSpace(req.Content)
	if err := validateTicketText(req.Title, req.Content, true, true); err != nil {
		common.ApiError(c, err)
		return
	}
	senderId, senderName, senderRole := currentTicketSender(c)
	ownerName := strings.TrimSpace(target.Username)
	now := time.Now().Unix()
	ticket := &model.Ticket{
		UserId: req.UserId, Username: ownerName, Title: req.Title,
		Category: model.NormalizeTicketCategory(req.Category),
		Priority: model.NormalizeTicketPriority(req.Priority),
		Status:   model.TicketStatusOpen, UserUnread: true,
		LastReplyAt: now, CreatedAt: now, UpdatedAt: now,
	}
	message := &model.TicketMessage{
		SenderId: senderId, SenderName: senderName, SenderRole: senderRole,
		Content: req.Content, Images: marshalTicketImages(req.Images), CreatedAt: now,
	}
	if err := model.CreateTicket(ticket, message); err != nil {
		common.ApiError(c, err)
		return
	}
	common.NotifyTicketChange(ticket.UserId)
	detail, err := buildTicketDetail(ticket)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, detail)
}

func GetSelfTicket(c *gin.Context) {
	ticket, err := resolveSelfTicket(c)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	detail, err := buildTicketDetail(ticket)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, detail)
}

func ReplySelfTicket(c *gin.Context) {
	ticket, err := resolveSelfTicket(c)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if ticket.Status == model.TicketStatusClosed {
		common.ApiError(c, errors.New("工单已关闭，不能继续回复"))
		return
	}

	req := ticketReplyRequest{}
	if err := c.ShouldBindJSON(&req); err != nil {
		common.ApiError(c, err)
		return
	}
	req.Content = strings.TrimSpace(req.Content)
	if err := validateTicketText("", req.Content, false, false); err != nil {
		common.ApiError(c, err)
		return
	}

	userId, username, senderRole := currentTicketSender(c)
	message := &model.TicketMessage{
		SenderId:   userId,
		SenderName: username,
		SenderRole: senderRole,
		Content:    req.Content,
		Images:     marshalTicketImages(req.Images),
	}
	if err := model.AddTicketMessage(ticket.Id, message, model.TicketStatusPending); err != nil {
		common.ApiError(c, err)
		return
	}
	common.NotifyTicketChange(ticket.UserId)
	markTicketUserRepliedForNotification(ticket.Id)
	ticket, _ = model.GetTicketById(ticket.Id)
	detail, err := buildTicketDetail(ticket)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, detail)
}

func CloseSelfTicket(c *gin.Context) {
	ticket, err := resolveSelfTicket(c)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if err := model.CloseTicketWithSystemMessageForActor(ticket.Id, ticketClosedSystemMessage, "user"); err != nil {
		common.ApiError(c, err)
		return
	}
	common.NotifyTicketChange(ticket.UserId)
	common.ApiSuccess(c, gin.H{"id": ticket.Id, "status": model.TicketStatusClosed, "ticket_no": ticket.DisplayNo()})
}

func UploadTicketImage(c *gin.Context) {
	req := ticketUploadRequest{}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiError(c, err)
		return
	}
	result, err := service.UploadDrawingImageToConfiguredCDN(c.Request.Context(), req.Image, req.Filename)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{
		"url":        result.URL,
		"provider":   result.Provider,
		"elapsed_ms": result.Elapsed,
	})
}

func UploadLogoImage(c *gin.Context) {
	UploadSiteImage(c, "logo", "logo.png")
}

func UploadFaviconImage(c *gin.Context) {
	UploadSiteImage(c, "favicon", "favicon.png")
}

func UploadContactImage(c *gin.Context) {
	UploadSiteImage(c, "contact", "contact.png")
}

func UploadSiteImage(c *gin.Context, assetName, filename string) {
	var data []byte
	var err error

	if file, _, fileErr := c.Request.FormFile("file"); fileErr == nil {
		defer file.Close()
		data, err = io.ReadAll(file)
		if err != nil {
			common.ApiError(c, err)
			return
		}
	} else {
		req := ticketUploadRequest{}
		if err := common.DecodeJson(c.Request.Body, &req); err != nil {
			common.ApiError(c, err)
			return
		}
		image := strings.TrimSpace(req.Image)
		if image == "" {
			common.ApiError(c, errors.New("empty image"))
			return
		}
		if strings.HasPrefix(strings.ToLower(image), "data:") {
			comma := strings.Index(image, ",")
			if comma < 0 {
				common.ApiError(c, errors.New("invalid data url"))
				return
			}
			payload := strings.Map(func(r rune) rune {
				switch r {
				case '\r', '\n', '\t', ' ':
					return -1
				default:
					return r
				}
			}, image[comma+1:])
			data, err = base64.StdEncoding.DecodeString(payload)
			if err != nil {
				common.ApiError(c, err)
				return
			}
		} else {
			common.ApiError(c, errors.New("unsupported image format"))
			return
		}
	}
	dir := filepath.Join("uploads", assetName)
	if err := os.MkdirAll(dir, 0755); err != nil {
		common.ApiError(c, err)
		return
	}
	file, err := os.CreateTemp(dir, strings.TrimSuffix(filename, filepath.Ext(filename))+"-*"+filepath.Ext(filename))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	_, writeErr := file.Write(data)
	closeErr := file.Close()
	if writeErr != nil || closeErr != nil {
		_ = os.Remove(file.Name())
		common.ApiError(c, errors.Join(writeErr, closeErr))
		return
	}
	common.ApiSuccess(c, gin.H{"url": "/uploads/" + assetName + "/" + filepath.Base(file.Name()) + "?v=" + strconv.FormatInt(time.Now().UnixMilli(), 10)})
}

func ListAdminTickets(c *gin.Context) {
	pageInfo := common.GetPageQuery(c)
	tickets, total, err := model.ListAllTickets(pageInfo, c.Query("status"), c.Query("keyword"))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	pageInfo.SetTotal(int(total))
	pageInfo.SetItems(tickets)
	common.ApiSuccess(c, pageInfo)
}

func GetAdminTicket(c *gin.Context) {
	ticket, err := resolveAdminTicket(c)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	detail, err := buildTicketDetail(ticket)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, detail)
}

func ReplyAdminTicket(c *gin.Context) {
	ticket, err := resolveAdminTicket(c)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if ticket.Status == model.TicketStatusClosed {
		common.ApiError(c, errors.New("工单已关闭，不能继续回复"))
		return
	}

	req := ticketReplyRequest{}
	if err := c.ShouldBindJSON(&req); err != nil {
		common.ApiError(c, err)
		return
	}
	req.Content = strings.TrimSpace(req.Content)
	if err := validateTicketText("", req.Content, false, false); err != nil {
		common.ApiError(c, err)
		return
	}

	userId := c.GetInt("id")
	message := &model.TicketMessage{
		SenderId:   userId,
		SenderName: "客服",
		SenderRole: "admin",
		Content:    req.Content,
		Images:     marshalTicketImages(req.Images),
	}
	if err := model.AddTicketMessage(ticket.Id, message, model.TicketStatusReplied); err != nil {
		common.ApiError(c, err)
		return
	}
	common.NotifyTicketChange(ticket.UserId)
	sendTicketUserNotificationAsync(ticket.Id, "Support Team", req.Content, requestEmailOrigin(c))
	ticket, _ = model.GetTicketById(ticket.Id)
	detail, err := buildTicketDetail(ticket)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, detail)
}

func UpdateAdminTicketStatus(c *gin.Context) {
	ticket, err := resolveAdminTicket(c)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	req := ticketStatusRequest{}
	if err := c.ShouldBindJSON(&req); err != nil {
		common.ApiError(c, err)
		return
	}
	status := strings.TrimSpace(strings.ToLower(req.Status))
	if !model.IsValidTicketStatus(status) {
		common.ApiError(c, errors.New("invalid ticket status"))
		return
	}
	if status == model.TicketStatusClosed {
		err = model.CloseTicketWithSystemMessageForActor(ticket.Id, ticketClosedSystemMessage, "admin")
	} else {
		err = model.UpdateTicketStatusWithUnread(ticket.Id, status, true)
	}
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.NotifyTicketChange(ticket.UserId)
	sendTicketUserNotificationAsync(ticket.Id, "Support Team", ticketStatusSummary(status), requestEmailOrigin(c))
	common.ApiSuccess(c, gin.H{"id": ticket.Id, "status": status, "ticket_no": ticket.DisplayNo()})
}

func StartTicketCleanupTask() {
	ticketCleanupTaskOnce.Do(func() {
		if !common.IsMasterNode {
			return
		}
		go func() {
			logger.LogInfo(context.Background(), fmt.Sprintf("ticket cleanup task started: interval=%s keep=%s", ticketCleanupInterval, ticketCleanupKeepDuration))
			runTicketCleanupOnce()
			ticker := time.NewTicker(ticketCleanupInterval)
			defer ticker.Stop()
			for range ticker.C {
				runTicketCleanupOnce()
			}
		}()
	})
}

func runTicketCleanupOnce() {
	deadline := time.Now().Add(-ticketCleanupKeepDuration).Unix()
	deleted, err := model.DeleteClosedTicketsBefore(deadline)
	if err != nil {
		logger.LogWarn(context.Background(), fmt.Sprintf("ticket cleanup failed: %v", err))
		return
	}
	if deleted > 0 {
		logger.LogInfo(context.Background(), fmt.Sprintf("ticket cleanup deleted %d closed tickets", deleted))
	}
}
