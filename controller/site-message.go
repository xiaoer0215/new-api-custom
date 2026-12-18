package controller

import (
	"html"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

var siteMessageBreakRegexp = regexp.MustCompile(`(?i)<br\s*/?>`)
var siteMessageTagRegexp = regexp.MustCompile(`<[^>]+>`)
var siteMessageBoldRegexp = regexp.MustCompile(`(?i)<strong\b|<b\b`)

func plainSiteMessageLines(content string) []string {
	content = strings.ReplaceAll(content, "\r\n", "\n")
	content = strings.ReplaceAll(content, "\r", "\n")
	content = siteMessageBreakRegexp.ReplaceAllString(content, "\n")
	parts := strings.Split(content, "\n")
	lines := make([]string, 0, len(parts))
	for _, part := range parts {
		line := strings.TrimSpace(html.UnescapeString(siteMessageTagRegexp.ReplaceAllString(part, "")))
		if line != "" {
			lines = append(lines, line)
		}
	}
	return lines
}

func emphasizeChangedSiteMessageContent(oldContent, newContent string) string {
	oldSet := make(map[string]bool)
	oldBold := make(map[string]bool)
	for _, line := range plainSiteMessageLines(oldContent) {
		oldSet[line] = true
	}
	for _, raw := range strings.Split(siteMessageBreakRegexp.ReplaceAllString(oldContent, "\n"), "\n") {
		plainLine := strings.TrimSpace(html.UnescapeString(siteMessageTagRegexp.ReplaceAllString(raw, "")))
		if plainLine != "" && siteMessageBoldRegexp.MatchString(raw) {
			oldBold[plainLine] = true
		}
	}

	newLines := plainSiteMessageLines(newContent)
	if len(newLines) == 0 {
		return ""
	}
	out := make([]string, 0, len(newLines))
	for _, line := range newLines {
		escaped := html.EscapeString(line)
		if !oldSet[line] || oldBold[line] {
			escaped = "<strong>" + escaped + "</strong>"
		}
		out = append(out, escaped)
	}
	return strings.Join(out, "<br>")
}

func ListSiteMessages(c *gin.Context) {
	userId := c.GetInt("id")
	page, _ := strconv.Atoi(c.DefaultQuery("p", "1"))
	pageSize, _ := strconv.Atoi(c.DefaultQuery("page_size", "10"))
	messages, total, err := model.GetUserSiteMessages(userId, page, pageSize)
	if err != nil {
		common.ApiErrorMsg(c, err.Error())
		return
	}
	unread, err := model.CountUnreadSiteMessages(userId)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{
		"items":     messages,
		"total":     total,
		"unread":    unread,
		"p":         page,
		"page_size": pageSize,
	})
}

func GetSiteMessage(c *gin.Context) {
	userId := c.GetInt("id")
	publicId := strings.TrimSpace(c.Param("id"))
	if publicId == "" {
		common.ApiErrorMsg(c, "invalid message id")
		return
	}
	message, err := model.GetUserSiteMessage(userId, publicId)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, message)
}

func SiteMessageSummary(c *gin.Context) {
	userId := c.GetInt("id")
	unread, err := model.CountUnreadSiteMessages(userId)
	if err != nil {
		common.ApiErrorMsg(c, err.Error())
		return
	}
	common.ApiSuccess(c, gin.H{"unread": unread})
}

func MarkSiteMessageRead(c *gin.Context) {
	userId := c.GetInt("id")
	publicId := strings.TrimSpace(c.Param("id"))
	if publicId == "" {
		common.ApiErrorMsg(c, "invalid message id")
		return
	}
	query := model.DB.Model(&model.SiteMessage{}).
		Where("public_id = ? AND user_id = ?", publicId, userId)
	if numericID, parseErr := strconv.Atoi(publicId); parseErr == nil {
		query = query.Or("id = ? AND user_id = ?", numericID, userId)
	}
	result := model.DB.Model(&model.SiteMessage{}).Where(query).Where("is_read = ?", false).
		Updates(map[string]interface{}{"is_read": true, "read_at": time.Now().Unix()})
	if result.Error != nil {
		common.ApiErrorMsg(c, result.Error.Error())
		return
	}
	if result.RowsAffected > 0 {
		common.NotifyConsoleUser(userId, common.ConsoleMessages)
	}
	common.ApiSuccess(c, nil)
}

func MarkAllSiteMessagesRead(c *gin.Context) {
	userId := c.GetInt("id")
	result := model.DB.Model(&model.SiteMessage{}).
		Where("user_id = ? AND is_read = ?", userId, false).
		Updates(map[string]interface{}{"is_read": true, "read_at": time.Now().Unix()})
	if result.Error != nil {
		common.ApiErrorMsg(c, result.Error.Error())
		return
	}
	if result.RowsAffected > 0 {
		common.NotifyConsoleUser(userId, common.ConsoleMessages)
	}
	common.ApiSuccess(c, nil)
}

func getSiteMessageByPublicIDOrID(identifier string) (*model.SiteMessage, error) {
	var message model.SiteMessage
	if strings.TrimSpace(identifier) == "" {
		return nil, gorm.ErrRecordNotFound
	}
	query := model.DB
	if numericID, err := strconv.Atoi(identifier); err == nil {
		query = query.Where("public_id = ? OR id = ?", identifier, numericID)
	} else {
		query = query.Where("public_id = ?", identifier)
	}
	if err := query.First(&message).Error; err != nil {
		return nil, err
	}
	return &message, nil
}

func AdminGetSiteMessage(c *gin.Context) {
	message, err := getSiteMessageByPublicIDOrID(c.Param("id"))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, message)
}

func AdminUpdateSiteMessage(c *gin.Context) {
	message, err := getSiteMessageByPublicIDOrID(c.Param("id"))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if message.Source != "" && message.Source != "mail_broadcast" {
		common.ApiErrorMsg(c, "System notifications cannot be edited")
		return
	}
	var req struct {
		Category  string `json:"category"`
		TitleZh   string `json:"title_zh"`
		ContentZh string `json:"content_zh"`
		TitleEn   string `json:"title_en"`
		ContentEn string `json:"content_en"`
	}
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiErrorMsg(c, "invalid parameters")
		return
	}

	if req.Category != "" && !model.ValidSiteMessageCategory(req.Category) {
		common.ApiErrorMsg(c, "invalid site message category")
		return
	}
	newTitleZh := strings.TrimSpace(req.TitleZh)
	newTitleEn := strings.TrimSpace(req.TitleEn)
	newContentZh := emphasizeChangedSiteMessageContent(message.ContentZh, strings.TrimSpace(req.ContentZh))
	newContentEn := emphasizeChangedSiteMessageContent(message.ContentEn, strings.TrimSpace(req.ContentEn))

	updateHistory := make([]int64, 0)
	if strings.TrimSpace(message.UpdateHistory) != "" {
		_ = common.UnmarshalJsonStr(message.UpdateHistory, &updateHistory)
	}
	now := time.Now().Unix()
	updateHistory = append(updateHistory, now)
	historyData, err := common.Marshal(updateHistory)
	if err != nil {
		common.ApiError(c, err)
		return
	}

	updates := map[string]interface{}{
		"title_zh":       newTitleZh,
		"content_zh":     newContentZh,
		"title_en":       newTitleEn,
		"content_en":     newContentEn,
		"updated_at":     now,
		"update_history": string(historyData),
		"is_read":        false,
		"read_at":        0,
	}

	if req.Category != "" {
		updates["category"] = req.Category
		message.Category = req.Category
	}
	updateQuery := model.DB.Model(&model.SiteMessage{})
	if strings.TrimSpace(message.BatchId) != "" {
		updateQuery = updateQuery.Where("batch_id = ?", message.BatchId)
	} else {
		updateQuery = updateQuery.Where("id = ?", message.Id)
	}
	if err := updateQuery.Updates(updates).Error; err != nil {
		common.ApiError(c, err)
		return
	}

	if message.BatchId == "" {
		common.NotifyConsoleUser(message.UserId, common.ConsoleMessages)
	} else {
		var recipients []int
		if err := model.DB.Model(&model.SiteMessage{}).Where("batch_id = ?", message.BatchId).Distinct("user_id").Pluck("user_id", &recipients).Error; err != nil {
			common.SysError("site message change recipients: " + err.Error())
		}
		for _, userID := range recipients {
			common.NotifyConsoleUser(userID, common.ConsoleMessages)
		}
	}
	message.TitleZh = newTitleZh
	message.ContentZh = newContentZh
	message.TitleEn = newTitleEn
	message.ContentEn = newContentEn
	message.UpdatedAt = now
	message.UpdateHistory = string(historyData)
	message.IsRead = false
	message.ReadAt = 0
	common.ApiSuccess(c, message)
}
